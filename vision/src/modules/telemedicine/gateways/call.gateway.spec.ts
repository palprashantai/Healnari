import { CallGateway } from '@/modules/telemedicine/gateways/call.gateway';

describe('CallGateway authorization', () => {
  const client = () => ({
    data: {
      userId: 'patient-1',
      appointmentId: 'appointment-1',
      role: 'patient',
    },
    emit: jest.fn(),
    to: jest.fn(() => ({ emit: jest.fn() })),
    leave: jest.fn(),
    join: jest.fn(),
  });

  it('does not let the patient conclude a consultation', async () => {
    const from = jest.fn();
    const gateway = new CallGateway({ admin: { from } } as any);
    const socket = client();

    await gateway.handleEndCall(
      { appointmentId: 'appointment-1' },
      socket as any,
    );

    expect(socket.emit).toHaveBeenCalledWith('call:error', {
      message: 'Only the assigned doctor can conclude this consultation.',
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('does not create a room for an unpaid appointment', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({
      data: {
        id: 'appointment-1',
        patient_id: 'patient-1',
        doctor_id: 'doctor-1',
        type: 'video',
        status: 'Upcoming',
        payment_id: null,
      },
      error: null,
    });
    const query = {
      select: jest.fn(() => query),
      eq: jest.fn(() => query),
      is: jest.fn(() => query),
      maybeSingle,
    };
    const gateway = new CallGateway({
      admin: { from: jest.fn(() => query) },
    } as any);
    const socket = client();
    (gateway as any).server = { in: jest.fn() };

    await gateway.handleJoin({ appointmentId: 'appointment-1' }, socket as any);

    expect(socket.emit).toHaveBeenCalledWith('call:error', {
      message: 'This appointment is not eligible to join a consultation.',
    });
    expect(socket.join).not.toHaveBeenCalled();
  });

  it('does not announce completion before the appointment is completed', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({
      data: { id: 'appointment-1', status: 'In Progress' },
      error: null,
    });
    const query = {
      select: jest.fn(() => query),
      eq: jest.fn(() => query),
      is: jest.fn(() => query),
      maybeSingle,
    };
    const from = jest.fn(() => query);
    const gateway = new CallGateway({ admin: { from } } as any);
    const socket = client();
    socket.data.role = 'doctor';

    await gateway.handleEndCall(
      { appointmentId: 'appointment-1' },
      socket as any,
    );

    expect(socket.emit).toHaveBeenCalledWith('call:error', {
      message:
        'Complete the appointment record before ending the consultation.',
    });
    expect(from).toHaveBeenCalledTimes(1);
  });
});
