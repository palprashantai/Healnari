import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { resolveSupabaseToken } from '@/core/auth/supabase-token.util';
import {
  AppointmentStatus,
  AppointmentType,
} from '@/shared/interfaces/appointment.interface';

const CALL_ALLOWED_ORIGINS = Array.from(
  new Set([
    ...(process.env.FRONTEND_URL || '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    'https://healnari.vercel.app',
    'http://localhost:5173',
    'http://localhost:3000',
  ]),
);

/** Relays WebRTC SDP offers/answers and ICE candidates between exactly the
 * two participants (doctor + patient) of one video appointment. Media never
 * touches this server — it's a pure signaling broker, mirroring
 * NotificationsGateway's auth-on-connect pattern but rooming by
 * `call:<appointmentId>` instead of `user:<id>`, since a call room needs
 * both sides present rather than fanning out to one recipient. */
@WebSocketGateway({
  cors: {
    origin: CALL_ALLOWED_ORIGINS,
    credentials: true,
  },
})
export class CallGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(CallGateway.name);

  constructor(private readonly supabase: SupabaseService) {}

  async handleConnection(client: Socket) {
    // Keep bearer credentials out of query strings, which may be captured by
    // reverse-proxy access logs and browser history tooling.
    const token = client.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      client.emit('call:error', { message: 'Authentication required' });
      client.disconnect(true);
      return;
    }

    const identity = await resolveSupabaseToken(this.supabase.anon, token);
    if (!identity) {
      client.emit('call:error', { message: 'Invalid or expired token' });
      client.disconnect(true);
      return;
    }
    const { data: profile, error } = await this.supabase.admin
      .from('profiles')
      .select('id, status')
      .eq('id', identity.id)
      .maybeSingle();
    if (error || !profile || profile.status === 'Suspended') {
      client.emit('call:error', {
        message: 'Your account is not authorized for consultations.',
      });
      client.disconnect(true);
      return;
    }
    client.data.userId = identity.id;
  }

  handleDisconnect(@ConnectedSocket() client: Socket) {
    const appointmentId = client.data.appointmentId as string | undefined;
    if (appointmentId) {
      this.logger.log(
        'Consultation signaling socket disconnected (transient).',
      );
      // Transient network disconnect — notify peer with grace period before fatal drop
      client.to(`call:${appointmentId}`).emit('call:peer-disconnected', {
        temporary: true,
        reconnectWindowSeconds: 120,
      });
    }
  }

  /** Joins the caller to the room for one appointment, after confirming they
   * are actually the patient or doctor on it and that it's a video consult. */
  @SubscribeMessage('call:join')
  async handleJoin(
    @MessageBody() body: { appointmentId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      client.emit('call:error', { message: 'Not authenticated' });
      return;
    }

    const appointmentId = body?.appointmentId;
    if (!appointmentId) {
      client.emit('call:error', { message: 'Missing appointmentId' });
      return;
    }

    const { data: appointment, error: appointmentError } =
      await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id, status, type, payment_id')
        .eq('id', appointmentId)
        .is('deleted_at', null)
        .maybeSingle();

    if (appointmentError) {
      this.logger.error(
        `Failed to authorize consultation room: ${appointmentError.message}`,
      );
      client.emit('call:error', {
        message: 'Unable to verify this appointment. Please retry.',
      });
      return;
    }

    if (
      !appointment ||
      (appointment.patient_id !== userId && appointment.doctor_id !== userId)
    ) {
      client.emit('call:error', {
        message: 'Not authorized for this appointment',
      });
      return;
    }
    if (appointment.type !== AppointmentType.VIDEO) {
      client.emit('call:error', {
        message: 'This appointment is not a video consultation',
      });
      return;
    }
    if (
      !appointment.payment_id ||
      ![
        AppointmentStatus.UPCOMING,
        AppointmentStatus.WAITING,
        AppointmentStatus.IN_PROGRESS,
      ].includes(appointment.status)
    ) {
      client.emit('call:error', {
        message: 'This appointment is not eligible to join a consultation.',
      });
      return;
    }

    const room = `call:${appointmentId}`;
    client.data.appointmentId = appointmentId;

    // Single active tab guarantee: if this user already has an active socket in room, kick older socket
    const existingSockets = await this.server.in(room).fetchSockets();
    for (const s of existingSockets) {
      if (s.id !== client.id && s.data?.userId === userId) {
        this.logger.warn(
          'Duplicate consultation tab detected; previous socket removed.',
        );
        s.emit('call:duplicate-session', {
          message:
            'You opened this consultation in another tab or device. This session has been paused.',
        });
        s.leave(room);
        s.data.appointmentId = undefined;
      }
    }

    void client.join(room);

    const roomSockets = await this.server.in(room).fetchSockets();
    const peerAlreadyPresent = roomSockets.some((s) => s.id !== client.id);
    const isDoctor = userId === appointment.doctor_id;
    client.data.role = isDoctor ? 'doctor' : 'patient';
    // Doctor is impolite peer; Patient is polite peer in Perfect Negotiation
    const isPolite = !isDoctor;

    this.logger.log(
      `Consultation participant joined; role=${isDoctor ? 'doctor' : 'patient'} ` +
        `roomSize=${roomSockets.length} peerPresent=${peerAlreadyPresent} polite=${isPolite}`,
    );

    // Update session record with join timestamp (graceful if table pending)
    const now = new Date().toISOString();
    const { error: sessionError } = await this.supabase.admin
      .from('consultation_sessions')
      .upsert(
        {
          appointment_id: appointmentId,
          doctor_id: appointment.doctor_id,
          patient_id: appointment.patient_id,
          [isDoctor ? 'doctor_joined_at' : 'patient_joined_at']: now,
          status: peerAlreadyPresent ? 'connecting' : 'waiting',
          updated_at: now,
        },
        { onConflict: 'appointment_id' },
      );
    if (sessionError) {
      void client.leave(room);
      client.data.appointmentId = undefined;
      this.logger.error(
        `Failed to persist consultation join: ${sessionError.message}`,
      );
      client.emit('call:error', {
        message: 'Unable to start this consultation. Please retry.',
      });
      return;
    }

    client.emit('call:room-info', {
      peerPresent: peerAlreadyPresent,
      isPolite,
      role: isDoctor ? 'doctor' : 'patient',
    });
    client
      .to(room)
      .emit('call:peer-joined', { role: isDoctor ? 'doctor' : 'patient' });
  }

  private isAuthorizedInRoom(
    client: Socket,
    appointmentId?: string,
  ): appointmentId is string {
    const userId = client.data.userId as string | undefined;
    const joinedAppointmentId = client.data.appointmentId as string | undefined;
    return Boolean(
      userId && appointmentId && joinedAppointmentId === appointmentId,
    );
  }

  @SubscribeMessage('call:offer')
  handleOffer(
    @MessageBody() body: { appointmentId: string; sdp: unknown },
    @ConnectedSocket() client: Socket,
  ) {
    if (!this.isAuthorizedInRoom(client, body?.appointmentId)) {
      client.emit('call:error', {
        message: 'Not authorized for this call room',
      });
      return;
    }
    this.logger.debug('WebRTC offer relayed.');
    client
      .to(`call:${body.appointmentId}`)
      .emit('call:offer', { sdp: body.sdp });
  }

  @SubscribeMessage('call:answer')
  handleAnswer(
    @MessageBody() body: { appointmentId: string; sdp: unknown },
    @ConnectedSocket() client: Socket,
  ) {
    if (!this.isAuthorizedInRoom(client, body?.appointmentId)) {
      client.emit('call:error', {
        message: 'Not authorized for this call room',
      });
      return;
    }
    this.logger.debug('WebRTC answer relayed.');
    client
      .to(`call:${body.appointmentId}`)
      .emit('call:answer', { sdp: body.sdp });
  }

  @SubscribeMessage('call:ice-candidate')
  handleIceCandidate(
    @MessageBody() body: { appointmentId: string; candidate: unknown },
    @ConnectedSocket() client: Socket,
  ) {
    if (!this.isAuthorizedInRoom(client, body?.appointmentId)) return;
    client
      .to(`call:${body.appointmentId}`)
      .emit('call:ice-candidate', { candidate: body.candidate });
  }

  /** Peer explicitly confirmed WebRTC media is connected */
  @SubscribeMessage('call:connected')
  async handleConnected(
    @MessageBody() body: { appointmentId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const appointmentId =
      body?.appointmentId || (client.data.appointmentId as string | undefined);
    if (!this.isAuthorizedInRoom(client, appointmentId)) {
      client.emit('call:error', {
        message: 'Not authorized for this call room',
      });
      return;
    }

    this.logger.log('WebRTC peer connection reported connected.');
    const now = new Date().toISOString();

    const { error: sessionError } = await this.supabase.admin
      .from('consultation_sessions')
      .update({
        status: 'connected',
        started_at: now,
        last_connected_at: now,
        updated_at: now,
      })
      .eq('appointment_id', appointmentId)
      .is('started_at', null);

    if (sessionError) {
      this.logger.error(
        `Failed to persist consultation connected state: ${sessionError.message}`,
      );
      client.emit('call:error', {
        message: 'Unable to update consultation status. Please retry.',
      });
      return;
    }

    const { error: appointmentError } = await this.supabase.admin
      .from('appointments')
      .update({ started_at: now })
      .eq('id', appointmentId)
      .is('started_at', null);
    if (appointmentError) {
      this.logger.error(
        `Failed to persist appointment start time: ${appointmentError.message}`,
      );
      client.emit('call:error', {
        message: 'Unable to update consultation status. Please retry.',
      });
      return;
    }

    client.to(`call:${appointmentId}`).emit('call:peer-connected');
  }

  /** Lets a peer announce it muted/unmuted or turned its camera on/off */
  @SubscribeMessage('call:media-state')
  handleMediaState(
    @MessageBody()
    body: { appointmentId: string; muted?: boolean; videoOff?: boolean },
    @ConnectedSocket() client: Socket,
  ) {
    if (!this.isAuthorizedInRoom(client, body?.appointmentId)) return;
    client.to(`call:${body.appointmentId}`).emit('call:peer-media-state', {
      muted: body.muted,
      videoOff: body.videoOff,
    });
  }

  /** Peer explicitly leaves the consultation room (intentional exit) */
  @SubscribeMessage('call:leave')
  handleLeave(
    @MessageBody() body: { appointmentId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const targetId =
      body?.appointmentId || (client.data.appointmentId as string | undefined);
    if (!this.isAuthorizedInRoom(client, targetId)) return;
    const room = `call:${targetId}`;
    this.logger.log('Consultation participant left the room.');
    client.to(room).emit('call:peer-left', { intentional: true });
    void client.leave(room);
    client.data.appointmentId = undefined;
  }

  /** Doctor completes/ends the consultation session */
  @SubscribeMessage('call:end')
  async handleEndCall(
    @MessageBody() body: { appointmentId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const targetId =
      body?.appointmentId || (client.data.appointmentId as string | undefined);
    if (!this.isAuthorizedInRoom(client, targetId)) {
      client.emit('call:error', { message: 'Not authorized to end this call' });
      return;
    }
    if (client.data.role !== 'doctor') {
      client.emit('call:error', {
        message: 'Only the assigned doctor can conclude this consultation.',
      });
      return;
    }
    const { data: appointment, error: appointmentError } =
      await this.supabase.admin
        .from('appointments')
        .select('id, status')
        .eq('id', targetId)
        .eq('doctor_id', client.data.userId)
        .is('deleted_at', null)
        .maybeSingle();
    if (appointmentError || appointment?.status !== AppointmentStatus.DONE) {
      this.logger.error(
        `Blocked consultation completion: ${appointmentError?.message || 'appointment is not complete'}`,
      );
      client.emit('call:error', {
        message:
          'Complete the appointment record before ending the consultation.',
      });
      return;
    }
    const { data: completedSession, error: sessionError } =
      await this.supabase.admin
        .from('consultation_sessions')
        .update({ status: 'completed', updated_at: new Date().toISOString() })
        .eq('appointment_id', targetId)
        .select('appointment_id')
        .maybeSingle();
    if (sessionError || !completedSession) {
      this.logger.error(
        `Failed to persist consultation completion: ${sessionError?.message || 'session row missing'}`,
      );
      client.emit('call:error', {
        message: 'Unable to save consultation completion. Please retry.',
      });
      return;
    }
    const room = `call:${targetId}`;
    this.logger.log('Doctor completed the consultation.');
    client.to(room).emit('call:doctor-ending');
    void client.leave(room);
    client.data.appointmentId = undefined;
  }
}
