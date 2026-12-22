import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam } from '@nestjs/swagger';
import { StaffService } from '@/modules/staff/services/staff.service';
import {
  AcceptExistingStaffInvitationDto,
  AcceptStaffInvitationDto,
  BulkAttendanceDto,
  CreateLeaveDto,
  CreateStaffDto,
  CreateStaffRoleDto,
  CreateStaffTaskDto,
  GenerateStaffPayrollDto,
  InviteStaffDto,
  MarkAttendanceDto,
  RequestAttendanceCorrectionDto,
  ReviewAttendanceCorrectionDto,
  StaffApplyLeaveDto,
  StaffCheckInDto,
  StaffClockDto,
  StaffCollectBillingDto,
  StaffCreateAppointmentDto,
  StaffInitiateRefundDto,
  StaffRecordTriageDto,
  StaffRegisterPatientDto,
  StaffUpdateAppointmentDto,
  StaffUpdatePatientDto,
  StaffWalkInDto,
  UpdateLeaveDto,
  UpdateMembershipDto,
  UpdateStaffDto,
  UpdateStaffPayrollDto,
  UpdateStaffTaskDto,
} from '@/modules/staff/staff.dto';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { Public } from '@/core/decorators/public.decorator';

@ApiTags('Doctor & Clinic Staff HRMS')
@Controller('api/staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  // ── Doctor Overview & Directory ─────────────────────────────

  @ApiOperation({ summary: "List the caller doctor's clinic HRMS directory" })
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.list(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('summary')
  async summary(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.summary(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  // ── Roles & 14x8 RBAC Matrix ────────────────────────────────

  @Get('roles')
  async listRoles(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.listRoles(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('roles')
  async createRole(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateStaffRoleDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.createCustomRole(user, body),
      'Custom role created.',
    );
  }

  @Put('roles/:id')
  @ApiParam({ name: 'id' })
  async updateRole(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: Partial<CreateStaffRoleDto>,
  ) {
    return ResponseHelper.success(
      await this.staffService.updateCustomRole(user, id, body),
      'Custom role updated.',
    );
  }

  @Delete('roles/:id')
  @ApiParam({ name: 'id' })
  async deleteRole(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.deleteCustomRole(user, id),
      'Custom role removed.',
    );
  }

  // ── Invitations & Team Memberships ──────────────────────────

  @Get('invitations')
  async listInvitations(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.listInvitations(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('memberships')
  async teamMemberships(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.teamMemberships(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Put('memberships/:id')
  @ApiParam({ name: 'id' })
  async updateMembership(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateMembershipDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updateMembership(user, id, body),
      SUCCESS_MESSAGES.STAFF_UPDATED,
    );
  }

  @Post('invitations')
  async invite(@CurrentUser() user: AuthUser, @Body() body: InviteStaffDto) {
    return ResponseHelper.success(
      await this.staffService.invite(user, body),
      'Invitation sent.',
    );
  }

  @Get('invitations/verify')
  @Public()
  async verifyInvitation(@Query('token') token: string) {
    return ResponseHelper.success(
      await this.staffService.verifyInvitationToken(token),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('invitations/accept')
  @Public()
  async acceptInvitation(@Body() body: AcceptStaffInvitationDto) {
    return ResponseHelper.success(
      await this.staffService.acceptInvitation(body.token, body.password),
      'Staff account created. You can now sign in.',
    );
  }

  @Post('invitations/accept-existing')
  async acceptExistingInvitation(
    @CurrentUser() user: AuthUser,
    @Body() body: AcceptExistingStaffInvitationDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.acceptInvitationForExistingStaff(
        user,
        body.token,
      ),
      'Clinic membership activated.',
    );
  }

  @Delete('invitations/:id')
  @ApiParam({ name: 'id' })
  async revokeInvitation(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.revokeInvitation(user, id),
      'Invitation revoked.',
    );
  }

  @Post('invitations/:id/resend')
  @ApiParam({ name: 'id' })
  async resendInvitation(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.resendInvitation(user, id),
      'Invitation email resent.',
    );
  }

  // ── Staff Self-Service & Team-Scoped Portal Endpoints ───────

  @Get('me/memberships')
  async memberships(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.memberships(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/hrms')
  async myHrmsProfile(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.staffSelfHrms(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('me/attendance/clock')
  async staffClock(@CurrentUser() user: AuthUser, @Body() body: StaffClockDto) {
    return ResponseHelper.success(
      await this.staffService.staffSelfClock(user, body.doctorId, body.action),
      SUCCESS_MESSAGES.DATA_UPDATED,
    );
  }

  @Post('me/attendance/correction')
  async staffRequestCorrection(
    @CurrentUser() user: AuthUser,
    @Body() body: RequestAttendanceCorrectionDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.requestAttendanceCorrection(user, body),
      'Attendance correction submitted for approval.',
    );
  }

  @Post('me/leaves')
  async staffApplyLeave(
    @CurrentUser() user: AuthUser,
    @Body() body: StaffApplyLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffApplyLeave(user, body),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Put('me/tasks/:taskId')
  @ApiParam({ name: 'taskId' })
  async staffUpdateTask(
    @CurrentUser() user: AuthUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() body: UpdateStaffTaskDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffUpdateOwnTask(user, taskId, body),
      'Task updated.',
    );
  }

  @Get('me/teams/:doctorId/overview')
  @ApiParam({ name: 'doctorId' })
  async staffTeamOverview(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffTeamOverview(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/teams/:doctorId/queue')
  @ApiParam({ name: 'doctorId' })
  async staffDoctorQueue(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Query('date') date?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffDoctorQueue(user, doctorId, date),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('me/teams/:doctorId/walk-in')
  @ApiParam({ name: 'doctorId' })
  async staffWalkIn(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Body() body: StaffWalkInDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffWalkInAppointment(user, doctorId, body),
      'Walk-in patient added to live doctor queue.',
    );
  }

  @Post('me/teams/:doctorId/appointments/:appointmentId/check-in')
  async staffCheckInAppointment(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('appointmentId', new ParseUUIDPipe()) appointmentId: string,
    @Body() body?: StaffCheckInDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffCheckInAppointment(
        user,
        doctorId,
        appointmentId,
        body,
      ),
      'Patient checked in and queue token assigned.',
    );
  }

  @Get('me/teams/:doctorId/appointments')
  @ApiParam({ name: 'doctorId' })
  async staffAppointments(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffAppointments(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('me/teams/:doctorId/appointments')
  @ApiParam({ name: 'doctorId' })
  async staffCreateAppointment(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Body() body: StaffCreateAppointmentDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffCreateAppointment(user, doctorId, body),
      SUCCESS_MESSAGES.APPOINTMENT_BOOKED,
    );
  }

  @Put('me/teams/:doctorId/appointments/:appointmentId')
  async staffUpdateAppointment(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('appointmentId', new ParseUUIDPipe()) appointmentId: string,
    @Body() body: StaffUpdateAppointmentDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffUpdateAppointment(
        user,
        doctorId,
        appointmentId,
        body,
      ),
      SUCCESS_MESSAGES.APPOINTMENT_UPDATED,
    );
  }

  @Post('me/teams/:doctorId/appointments/:appointmentId/triage')
  async staffRecordTriage(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('appointmentId', new ParseUUIDPipe()) appointmentId: string,
    @Body() body: StaffRecordTriageDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffRecordTriagePrep(
        user,
        doctorId,
        appointmentId,
        body,
      ),
      'Pre-consultation vitals recorded.',
    );
  }

  @Get('me/teams/:doctorId/clinical')
  @ApiParam({ name: 'doctorId' })
  async staffClinicalSupport(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffClinicalSupport(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/teams/:doctorId/patients')
  @ApiParam({ name: 'doctorId' })
  async staffPatientsList(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Query('q') q?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffPatientsList(user, doctorId, q),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('me/teams/:doctorId/patients')
  @ApiParam({ name: 'doctorId' })
  async staffRegisterPatient(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Body() body: StaffRegisterPatientDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffRegisterPatient(user, doctorId, body),
      'Patient registered for clinic front desk.',
    );
  }

  @Put('me/teams/:doctorId/patients/:patientId')
  async staffUpdatePatientBasic(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Body() body: StaffUpdatePatientDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffUpdatePatientBasic(
        user,
        doctorId,
        patientId,
        body,
      ),
      'Patient contact information updated.',
    );
  }

  @Get('me/teams/:doctorId/patients/:patientId')
  async staffPatientBasic(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffPatientBasic(user, doctorId, patientId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/teams/:doctorId/patients/:patientId/history')
  async staffPatientHistory(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffPatientHistory(user, doctorId, patientId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/teams/:doctorId/billing')
  @ApiParam({ name: 'doctorId' })
  async staffBilling(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffBilling(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Put('me/teams/:doctorId/billing/:paymentId/collect')
  async staffCollectBilling(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Body() body: StaffCollectBillingDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffBillingCollect(
        user,
        doctorId,
        paymentId,
        body,
      ),
      'Payment recorded as Paid.',
    );
  }

  @Post('me/teams/:doctorId/billing/:paymentId/refund-request')
  async staffInitiateRefund(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Body() body: StaffInitiateRefundDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffInitiateRefund(
        user,
        doctorId,
        paymentId,
        body,
      ),
      'Refund request submitted for approval.',
    );
  }

  @Post('me/teams/:doctorId/tasks')
  @ApiParam({ name: 'doctorId' })
  async staffManagerCreateTask(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Body() body: CreateStaffTaskDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffManagerCreateTask(user, doctorId, body),
      'Task assigned.',
    );
  }

  @Get('me/teams/:doctorId/operations')
  @ApiParam({ name: 'doctorId' })
  async staffManagerOperations(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffManagerOperations(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Put('me/teams/:doctorId/leaves/:leaveId')
  async staffReviewLeave(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('leaveId', new ParseUUIDPipe()) leaveId: string,
    @Body() body: UpdateLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffReviewLeave(
        user,
        doctorId,
        leaveId,
        body.status,
        body.reviewerNote,
      ),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Put('me/teams/:doctorId/attendance/:attendanceId/correction')
  async staffReviewCorrection(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('attendanceId', new ParseUUIDPipe()) attendanceId: string,
    @Body() body: ReviewAttendanceCorrectionDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffReviewCorrection(
        user,
        doctorId,
        attendanceId,
        body.decision,
      ),
      `Attendance correction ${body.decision.toLowerCase()}.`,
    );
  }

  // ── Attendance & Corrections ────────────────────────────────

  @Get('attendance')
  async listAttendance(
    @CurrentUser() user: AuthUser,
    @Query('date') date?: string,
    @Query('month') month?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.listAttendance(user, { date, month }),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('attendance')
  async markAttendance(
    @CurrentUser() user: AuthUser,
    @Body() body: MarkAttendanceDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.markAttendance(user, body),
      'Attendance saved.',
    );
  }

  @Post('attendance/bulk')
  async bulkAttendance(
    @CurrentUser() user: AuthUser,
    @Body() body: BulkAttendanceDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.bulkAttendance(user, body),
      'Bulk attendance updated.',
    );
  }

  @Put('attendance/:id/correction')
  @ApiParam({ name: 'id' })
  async reviewCorrection(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ReviewAttendanceCorrectionDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.reviewAttendanceCorrection(
        user,
        id,
        body.decision,
      ),
      'Attendance correction reviewed.',
    );
  }

  // ── Staff Tasks ─────────────────────────────────────────────

  @Get('tasks')
  async listTasks(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.listTasks(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('tasks')
  async createTask(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateStaffTaskDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.createTask(user, body),
      'Task assigned.',
    );
  }

  @Put('tasks/:id')
  @ApiParam({ name: 'id' })
  async updateTask(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateStaffTaskDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updateTask(user, id, body),
      'Task updated.',
    );
  }

  @Delete('tasks/:id')
  @ApiParam({ name: 'id' })
  async deleteTask(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.deleteTask(user, id),
      'Task deleted.',
    );
  }

  // ── Leaves & Audit Activity ─────────────────────────────────

  @Get('leaves')
  async listLeaves(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.listLeaves(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('leaves')
  async createLeave(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.createLeave(user, body),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Put('leaves/:id')
  @ApiParam({ name: 'id' })
  async updateLeave(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updateLeave(
        user,
        id,
        body.status,
        body.reviewerNote,
      ),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Get('activity')
  async activity(
    @CurrentUser() user: AuthUser,
    @Query('limit') limit?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.activity(user, Number(limit) || 50),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  // ── Staff Directory Record Creation & Lifecycle Updates ─────

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateStaffDto) {
    return ResponseHelper.success(
      await this.staffService.create(user, body),
      SUCCESS_MESSAGES.STAFF_ADDED,
    );
  }

  @Get(':id/detail')
  @ApiParam({ name: 'id' })
  async detail(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('month') month?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.detail(user, id, month),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post(':id/payroll')
  @ApiParam({ name: 'id' })
  async generatePayroll(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: GenerateStaffPayrollDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.generatePayrollSlip(user, id, body),
      'Payslip generated.',
    );
  }

  @Put('payroll/:payrollId')
  @ApiParam({ name: 'payrollId' })
  async updatePayroll(
    @CurrentUser() user: AuthUser,
    @Param('payrollId', new ParseUUIDPipe()) payrollId: string,
    @Body() body: UpdateStaffPayrollDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updatePayrollSlip(user, payrollId, body),
      'Payslip updated.',
    );
  }

  @Post(':id/send-invitation')
  @ApiParam({ name: 'id' })
  async sendInvitationFromStaff(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.sendInvitationForRosterStaff(user, id),
      'Invitation sent.',
    );
  }

  @Put(':id')
  @ApiParam({ name: 'id' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateStaffDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.update(user, id, body),
      SUCCESS_MESSAGES.STAFF_UPDATED,
    );
  }

  @Delete(':id')
  @ApiParam({ name: 'id' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.remove(user, id),
      SUCCESS_MESSAGES.STAFF_UPDATED,
    );
  }
}
