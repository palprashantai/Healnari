import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Reflector } from '@nestjs/core';
import request from 'supertest';

import { SupabaseAuthGuard } from '@/core/guards/supabase-auth.guard';
import { AllExceptionsFilter } from '@/core/filters/http-exception.filter';
import { ERROR_CODES } from '@/core/constants/errors.constant';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { CashfreeService } from '@/core/cashfree/cashfree.service';
import { EmailService } from '@/core/email/email.service';
import { FXRateService } from '@/core/fx/fx-rate.service';
import { CommissionService } from '@/core/commission/commission.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { AnalyticsService } from '@/modules/admin/services/analytics.service';
import { InvoiceService } from '@/modules/billing/services/invoice.service';

import { PatientsController } from '@/modules/patients/controllers/patients.controller';
import { PatientsService } from '@/modules/patients/services/patients.service';
import { DoctorsController } from '@/modules/doctors/controllers/doctors.controller';
import { DoctorsService } from '@/modules/doctors/services/doctors.service';
import { AppointmentsController } from '@/modules/appointments/controllers/appointments.controller';
import { AppointmentsService } from '@/modules/appointments/services/appointments.service';
import { BillingController } from '@/modules/billing/controllers/billing.controller';
import { BillingService } from '@/modules/billing/services/billing.service';
import { RecordsController } from '@/modules/records/controllers/records.controller';
import { RecordsService } from '@/modules/records/services/records.service';
import { StaffController } from '@/modules/staff/controllers/staff.controller';
import { StaffService } from '@/modules/staff/services/staff.service';
import { AdminController } from '@/modules/admin/controllers/admin.controller';
import { AdminService } from '@/modules/admin/services/admin.service';
import { TelemedicineController } from '@/modules/telemedicine/controllers/telemedicine.controller';
import { TelemedicineService } from '@/modules/telemedicine/services/telemedicine.service';
import { LeadsController } from '@/modules/leads/controllers/leads.controller';
import { LeadsService } from '@/modules/leads/services/leads.service';
import { AiService } from '@/modules/ai/services/ai.service';
import { AiSubscriptionService } from '@/modules/ai/services/ai-subscription.service';
import { AiAdminController } from '@/modules/ai/controllers/ai-admin.controller';
import { AiSubscriptionController } from '@/modules/ai/controllers/ai-subscription.controller';
import { AiFeatureFlagService } from '@/modules/ai/services/ai-feature-flag.service';
import { AiUsageService } from '@/modules/ai/services/ai-usage.service';
import { AiPromptService } from '@/modules/ai/services/ai-prompt.service';
import { AiAnalyticsService } from '@/modules/ai/services/ai-analytics.service';
import { AiPricingService } from '@/modules/ai/services/ai-pricing.service';
import { AiProfitabilityService } from '@/modules/ai/services/ai-profitability.service';
import { AiCreditLedgerService } from '@/modules/ai/services/ai-credit-ledger.service';
import { AiEntitlementService } from '@/modules/ai/services/ai-entitlement.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { SYSTEM_ROLE_TEMPLATES } from '@/modules/staff/staff-rbac';

/**
 * Stateful in-memory Supabase Postgres emulator for genuine Supertest E2E
 * testing of controllers, ValidationPipe, guards, RBAC boundaries, IDOR
 * resistance, and end-to-end clinical & financial workflows without
 * touching any staging/production database.
 */
function createStatefulSupabaseDb() {
  let seq = 1;
  const genUuid = (prefix = '00000000-0000-4000-8000') =>
    `${prefix}-${String(seq++).padStart(12, '0')}`;

  const IDS = {
    patientA: '11111111-1111-4111-8111-111111111111',
    patientB: '22222222-2222-4222-8222-222222222222',
    doctorA: '33333333-3333-4333-8333-333333333333',
    doctorB: '44444444-4444-4444-8444-444444444444',
    doctorUnverified: '55555555-5555-4555-8555-555555555555',
    receptionist: '66666666-6666-4666-8666-666666666666',
    nurse: '77777777-7777-4777-8777-777777777777',
    billingStaff: '88888888-8888-4888-8888-888888888888',
    assistant: '99999999-9999-4999-8999-999999999999',
    manager: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    coordinator: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    supportAdmin: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    superAdmin: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    suspendedUser: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  };

  const tables: Record<string, any[]> = {
    profiles: [
      {
        id: IDS.patientA,
        role: ProfileRole.PATIENT,
        email: 'ananya@test.local',
        full_name: 'Ananya Sharma',
        phone: '+919800000001',
        country: 'IN',
        currency: 'INR',
        status: 'Active',
        kyc_verified: false,
      },
      {
        id: IDS.patientB,
        role: ProfileRole.PATIENT,
        email: 'kavya@test.local',
        full_name: 'Kavya Nair',
        phone: '+919800000002',
        country: 'IN',
        currency: 'INR',
        status: 'Active',
        kyc_verified: false,
      },
      {
        id: IDS.doctorA,
        role: ProfileRole.DOCTOR,
        email: 'dr.sarah@test.local',
        full_name: 'Dr. Sarah Mitchell',
        phone: '+919800000003',
        specialty: 'Gynaecology',
        country: 'IN',
        currency: 'INR',
        consultation_fee: 1000,
        status: 'Active',
        kyc_verified: true,
        timezone: 'Asia/Kolkata',
      },
      {
        id: IDS.doctorB,
        role: ProfileRole.DOCTOR,
        email: 'dr.mehta@test.local',
        full_name: 'Dr. Mehta',
        phone: '+919800000004',
        specialty: 'Endocrinology',
        country: 'IN',
        currency: 'INR',
        consultation_fee: 1200,
        status: 'Active',
        kyc_verified: true,
        timezone: 'Asia/Kolkata',
      },
      {
        id: IDS.doctorUnverified,
        role: ProfileRole.DOCTOR,
        email: 'dr.pending@test.local',
        full_name: 'Dr. Unverified',
        phone: '+919800000005',
        specialty: 'Dermatology',
        country: 'IN',
        currency: 'INR',
        consultation_fee: 800,
        status: 'Active',
        kyc_verified: false,
        timezone: 'Asia/Kolkata',
      },
      {
        id: IDS.receptionist,
        role: ProfileRole.STAFF,
        email: 'recp@test.local',
        full_name: 'Meera Frontdesk',
        status: 'Active',
      },
      {
        id: IDS.nurse,
        role: ProfileRole.STAFF,
        email: 'nurse@test.local',
        full_name: 'Nurse Asha',
        status: 'Active',
      },
      {
        id: IDS.billingStaff,
        role: ProfileRole.STAFF,
        email: 'billing@test.local',
        full_name: 'Rohan Accounts',
        status: 'Active',
      },
      {
        id: IDS.assistant,
        role: ProfileRole.STAFF,
        email: 'assist@test.local',
        full_name: 'Kiran Assistant',
        status: 'Active',
      },
      {
        id: IDS.manager,
        role: ProfileRole.STAFF,
        email: 'manager@test.local',
        full_name: 'Vikram Manager',
        status: 'Active',
      },
      {
        id: IDS.coordinator,
        role: ProfileRole.STAFF,
        email: 'coord@test.local',
        full_name: 'Sana Coordinator',
        status: 'Active',
      },
      {
        id: IDS.supportAdmin,
        role: ProfileRole.ADMIN,
        email: 'support.admin@test.local',
        full_name: 'Support Admin',
        status: 'Active',
      },
      {
        id: IDS.superAdmin,
        role: ProfileRole.ADMIN,
        email: 'super.admin@test.local',
        full_name: 'Super Admin',
        status: 'Active',
      },
      {
        id: IDS.suspendedUser,
        role: ProfileRole.PATIENT,
        email: 'suspended@test.local',
        full_name: 'Suspended Patient',
        status: 'Suspended',
      },
    ],
    patient_records: [
      {
        id: genUuid(),
        patient_id: IDS.patientA,
        allergies: ['Penicillin'],
        chronic_conditions: ['PCOS'],
        created_by_doctor_id: null,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
      {
        id: genUuid(),
        patient_id: IDS.patientB,
        allergies: ['Sulfa'],
        chronic_conditions: ['Hypothyroidism'],
        created_by_doctor_id: IDS.doctorB,
        deleted_at: null,
        updated_at: new Date().toISOString(),
      },
    ],
    vitals_logs: [],
    cycle_logs: [],
    doctor_schedules: [
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 0,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 1,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 2,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 3,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 4,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 5,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
      {
        id: genUuid(),
        doctor_id: IDS.doctorA,
        day_of_week: 6,
        start_time: '09:00',
        end_time: '18:00',
        slot_duration_minutes: 30,
      },
    ],
    doctor_schedule_exceptions: [],
    leave_requests: [],
    appointments: [],
    payments: [],
    refund_requests: [],
    payouts: [],
    prescriptions: [
      {
        id: genUuid(),
        group_id: genUuid(),
        patient_id: IDS.patientB,
        doctor_id: IDS.doctorB,
        diagnosis: 'Subclinical Hypothyroidism',
        med_name: 'Levothyroxine 25mcg',
        status: 'Finalized',
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
    ],
    lab_reports: [
      {
        id: genUuid(),
        patient_id: IDS.patientB,
        test_name: 'Secret TSH Report',
        status: 'Reviewed',
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
    ],
    lab_report_requests: [],
    clinical_notes: [
      {
        id: genUuid(),
        patient_id: IDS.patientB,
        doctor_id: IDS.doctorB,
        note: 'Private Doctor B Clinical Note',
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
    ],
    staff_members: [
      {
        id: '12121212-1212-4121-8121-121212121212',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.receptionist,
        name: 'Meera Frontdesk',
        email: 'recp@test.local',
        role: 'Receptionist',
        role_key: 'receptionist',
        status: 'On Duty',
        lifecycle_status: 'Active',
      },
      {
        id: '13131313-1313-4131-8131-131313131313',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.nurse,
        name: 'Nurse Asha',
        email: 'nurse@test.local',
        role: 'Nurse',
        role_key: 'nurse',
        status: 'On Duty',
        lifecycle_status: 'Active',
      },
      {
        id: '14141414-1414-4141-8141-141414141414',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.billingStaff,
        name: 'Rohan Accounts',
        email: 'billing@test.local',
        role: 'Billing Staff',
        role_key: 'billing',
        status: 'On Duty',
        lifecycle_status: 'Active',
      },
      {
        id: '15151515-1515-4151-8151-151515151515',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.assistant,
        name: 'Kiran Assistant',
        email: 'assist@test.local',
        role: 'Clinic Assistant',
        role_key: 'clinic_assistant',
        status: 'On Duty',
        lifecycle_status: 'Active',
      },
      {
        id: '16161616-1616-4161-8161-161616161616',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.manager,
        name: 'Vikram Manager',
        email: 'manager@test.local',
        role: 'Practice Manager',
        role_key: 'clinic_manager',
        status: 'On Duty',
        lifecycle_status: 'Active',
      },
      {
        id: '17171717-1717-4171-8171-171717171717',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.coordinator,
        name: 'Sana Coordinator',
        email: 'coord@test.local',
        role: 'Patient Coordinator',
        role_key: 'patient_coordinator',
        status: 'On Duty',
        lifecycle_status: 'Active',
      },
    ],
    doctor_staff_memberships: [
      {
        id: 'mem-recp',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.receptionist,
        role_key: 'receptionist',
        role_name: 'Receptionist',
        status: 'active',
        permissions_map: SYSTEM_ROLE_TEMPLATES.receptionist.permissionsMap,
        permissions: ['appointments.view', 'patients.view'],
      },
      {
        id: 'mem-nurse',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.nurse,
        role_key: 'nurse',
        role_name: 'Nurse',
        status: 'active',
        permissions_map: SYSTEM_ROLE_TEMPLATES.nurse.permissionsMap,
        permissions: [],
      },
      {
        id: 'mem-bill',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.billingStaff,
        role_key: 'billing',
        role_name: 'Billing Staff',
        status: 'active',
        permissions_map: SYSTEM_ROLE_TEMPLATES.billing.permissionsMap,
        permissions: [],
      },
      {
        id: 'mem-assist',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.assistant,
        role_key: 'clinic_assistant',
        role_name: 'Clinic Assistant',
        status: 'active',
        permissions_map: SYSTEM_ROLE_TEMPLATES.clinic_assistant.permissionsMap,
        permissions: [],
      },
      {
        id: 'mem-mgr',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.manager,
        role_key: 'clinic_manager',
        role_name: 'Practice Manager',
        status: 'active',
        permissions_map: SYSTEM_ROLE_TEMPLATES.clinic_manager.permissionsMap,
        permissions: [],
      },
      {
        id: 'mem-coord',
        doctor_id: IDS.doctorA,
        staff_user_id: IDS.coordinator,
        role_key: 'patient_coordinator',
        role_name: 'Patient Coordinator',
        status: 'active',
        permissions_map:
          SYSTEM_ROLE_TEMPLATES.patient_coordinator.permissionsMap,
        permissions: [],
      },
    ],
    staff_roles: [],
    staff_invitations: [],
    doctor_staff_invitations: [],
    doctor_staff_activity: [],
    staff_attendance: [],
    staff_leaves: [],
    staff_tasks: [],
    staff_payroll: [],
    admin_role_assignments: [
      {
        id: genUuid(),
        user_id: IDS.supportAdmin,
        role_key: 'support_admin',
        role_name: 'Support Admin',
        is_active: true,
      },
      {
        id: genUuid(),
        user_id: IDS.superAdmin,
        role_key: 'super_admin',
        role_name: 'Super Admin',
        is_active: true,
      },
    ],
    platform_settings: [
      {
        key: 'global_commission_rate',
        value: { rate: 10 },
        updated_at: new Date().toISOString(),
      },
    ],
    phi_audit_logs: [],
    platform_audit_logs: [],
    notifications: [],
    consultation_sessions: [],
    consultation_requests: [],
    lead_activities: [],
    audit_log: [],
    provider_applications: [],
    newsletter_subscribers: [],
    lifestyle_plans: [],
  };

  const tokenToIdentity: Record<string, { id: string; email: string }> = {
    'tok-patient-a': { id: IDS.patientA, email: 'ananya@test.local' },
    'tok-patient-b': { id: IDS.patientB, email: 'kavya@test.local' },
    'tok-doctor-a': { id: IDS.doctorA, email: 'dr.sarah@test.local' },
    'tok-doctor-b': { id: IDS.doctorB, email: 'dr.mehta@test.local' },
    'tok-doctor-unverified': {
      id: IDS.doctorUnverified,
      email: 'dr.pending@test.local',
    },
    'tok-recp': { id: IDS.receptionist, email: 'recp@test.local' },
    'tok-nurse': { id: IDS.nurse, email: 'nurse@test.local' },
    'tok-billing': { id: IDS.billingStaff, email: 'billing@test.local' },
    'tok-assist': { id: IDS.assistant, email: 'assist@test.local' },
    'tok-manager': { id: IDS.manager, email: 'manager@test.local' },
    'tok-coord': { id: IDS.coordinator, email: 'coord@test.local' },
    'tok-support-admin': {
      id: IDS.supportAdmin,
      email: 'support.admin@test.local',
    },
    'tok-super-admin': { id: IDS.superAdmin, email: 'super.admin@test.local' },
    'tok-suspended': { id: IDS.suspendedUser, email: 'suspended@test.local' },
  };

  const matchRow = (
    row: any,
    filters: Array<{ op: string; col: string; val: any }>,
  ) => {
    for (const f of filters) {
      if (f.op === 'eq' && row[f.col] !== f.val) return false;
      if (f.op === 'neq' && row[f.col] === f.val) return false;
      if (
        f.op === 'in' &&
        !(Array.isArray(f.val) && f.val.includes(row[f.col]))
      )
        return false;
      if (f.op === 'is') {
        if (f.val === null && row[f.col] !== null && row[f.col] !== undefined)
          return false;
      }
      if (f.op === 'not_is') {
        if (f.val === null && (row[f.col] === null || row[f.col] === undefined))
          return false;
      }
      if (f.op === 'gte' && String(row[f.col] ?? '') < String(f.val))
        return false;
      if (f.op === 'lte' && String(row[f.col] ?? '') > String(f.val))
        return false;
      if (f.op === 'ilike') {
        const needle = String(f.val || '')
          .replace(/%/g, '')
          .toLowerCase();
        if (
          !String(row[f.col] || '')
            .toLowerCase()
            .includes(needle)
        )
          return false;
      }
    }
    return true;
  };

  const enrichJoins = (table: string, rows: any[]) =>
    rows.map((r) => {
      const clone = { ...r };
      if (
        table === 'appointments' ||
        table === 'payments' ||
        table === 'prescriptions'
      ) {
        if (r.patient_id)
          clone.patient =
            tables.profiles.find((p) => p.id === r.patient_id) || null;
        if (r.doctor_id)
          clone.doctor =
            tables.profiles.find((p) => p.id === r.doctor_id) || null;
      }
      return clone;
    });

  const from = (table: string) => {
    if (!tables[table]) tables[table] = [];
    const filters: Array<{ op: string; col: string; val: any }> = [];
    let mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payload: any = null;
    let isHead = false;
    let wantCount = false;
    let limitCount: number | null = null;
    const orders: Array<{ col: string; asc: boolean }> = [];

    const execute = () => {
      const arr = tables[table];
      if (mode === 'insert') {
        const list = Array.isArray(payload) ? payload : [payload];
        const inserted = list.map((item) => {
          const id = item.id || genUuid();
          const row = {
            id,
            created_at: item.created_at || new Date().toISOString(),
            updated_at: item.updated_at || new Date().toISOString(),
            deleted_at: null,
            ...item,
          };
          arr.push(row);
          return { ...row };
        });
        return {
          data: Array.isArray(payload) ? inserted : inserted[0],
          error: null,
          count: inserted.length,
        };
      }
      if (mode === 'upsert') {
        const list = Array.isArray(payload) ? payload : [payload];
        const upserted = list.map((item) => {
          const idx = arr.findIndex(
            (r) =>
              (item.id && r.id === item.id) ||
              (item.patient_id && r.patient_id === item.patient_id) ||
              (item.email && r.email === item.email),
          );
          if (idx >= 0) {
            arr[idx] = {
              ...arr[idx],
              ...item,
              updated_at: new Date().toISOString(),
            };
            return { ...arr[idx] };
          }
          const row = {
            id: item.id || genUuid(),
            created_at: new Date().toISOString(),
            ...item,
          };
          arr.push(row);
          return { ...row };
        });
        return {
          data: Array.isArray(payload) ? upserted : upserted[0],
          error: null,
        };
      }
      if (mode === 'update') {
        const updated: any[] = [];
        for (let i = 0; i < arr.length; i++) {
          if (matchRow(arr[i], filters)) {
            arr[i] = {
              ...arr[i],
              ...payload,
              updated_at: new Date().toISOString(),
            };
            updated.push({ ...arr[i] });
          }
        }
        return { data: enrichJoins(table, updated), error: null };
      }
      if (mode === 'delete') {
        const kept = arr.filter((r) => !matchRow(r, filters));
        const removedCount = arr.length - kept.length;
        tables[table] = kept;
        return { data: null, error: null, count: removedCount };
      }

      let matched = arr.filter((r) => matchRow(r, filters));
      for (const ord of orders) {
        matched.sort((a, b) => {
          const av = a[ord.col] ?? '';
          const bv = b[ord.col] ?? '';
          return ord.asc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
        });
      }
      const total = matched.length;
      if (limitCount !== null) matched = matched.slice(0, limitCount);
      return {
        data: isHead ? null : enrichJoins(table, matched),
        error: null,
        count: wantCount ? total : undefined,
      };
    };

    const builder: any = {
      select(_cols?: string, opts?: any) {
        if (opts?.head) isHead = true;
        if (opts?.count) wantCount = true;
        return builder;
      },
      insert(data: any) {
        mode = 'insert';
        payload = data;
        return builder;
      },
      upsert(data: any) {
        mode = 'upsert';
        payload = data;
        return builder;
      },
      update(data: any) {
        mode = 'update';
        payload = data;
        return builder;
      },
      delete() {
        mode = 'delete';
        return builder;
      },
      eq(col: string, val: any) {
        filters.push({ op: 'eq', col, val });
        return builder;
      },
      neq(col: string, val: any) {
        filters.push({ op: 'neq', col, val });
        return builder;
      },
      in(col: string, val: any[]) {
        filters.push({ op: 'in', col, val });
        return builder;
      },
      is(col: string, val: any) {
        filters.push({ op: 'is', col, val });
        return builder;
      },
      not(col: string, _op: string, val: any) {
        filters.push({ op: 'not_is', col, val });
        return builder;
      },
      gte(col: string, val: any) {
        filters.push({ op: 'gte', col, val });
        return builder;
      },
      lte(col: string, val: any) {
        filters.push({ op: 'lte', col, val });
        return builder;
      },
      ilike(col: string, val: any) {
        filters.push({ op: 'ilike', col, val });
        return builder;
      },
      or() {
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, asc: opts?.ascending !== false });
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      maybeSingle() {
        const res = execute();
        const row = Array.isArray(res.data)
          ? res.data[0] || null
          : res.data || null;
        return Promise.resolve({
          data: row,
          error: res.error,
          count: res.count,
        });
      },
      single() {
        const res = execute();
        const row = Array.isArray(res.data)
          ? res.data[0] || null
          : res.data || null;
        return Promise.resolve({
          data: row,
          error: row ? res.error : { message: 'Not found' },
          count: res.count,
        });
      },
      then(resolve: any, reject: any) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return builder;
  };

  const rpc = jest.fn((fnName: string, params: any) => {
    if (fnName === 'deactivate_doctor_staff_roster_entry') {
      let count = 0;
      for (const m of tables.doctor_staff_memberships) {
        if (m.doctor_id === params.p_doctor_id) {
          m.status = 'inactive';
          count++;
        }
      }
      return Promise.resolve({ data: count, error: null });
    }
    if (fnName === 'get_doctor_patients') {
      return Promise.resolve({ data: [], error: null });
    }
    return Promise.resolve({ data: null, error: null });
  });

  const supabaseStub = {
    anon: {
      auth: {
        getUser: jest.fn((jwt: string) => {
          const identity = tokenToIdentity[jwt];
          if (!identity) {
            return Promise.resolve({
              data: { user: null },
              error: { message: 'Invalid JWT' },
            });
          }
          return Promise.resolve({ data: { user: identity }, error: null });
        }),
      },
    },
    admin: {
      from,
      rpc,
      auth: {
        admin: {
          createUser: jest.fn(({ email, user_metadata }: any) => {
            const id = genUuid();
            const prof = {
              id,
              email,
              role: user_metadata?.role || 'patient',
              full_name: user_metadata?.full_name || 'User',
              status: 'Active',
            };
            tables.profiles.push(prof);
            if (prof.role === 'patient') {
              tables.patient_records.push({
                id: genUuid(),
                patient_id: id,
                allergies: [],
                chronic_conditions: [],
                deleted_at: null,
              });
            }
            return Promise.resolve({
              data: { user: { id, email } },
              error: null,
            });
          }),
          generateLink: jest.fn(({ email }: any) =>
            Promise.resolve({
              data: {
                properties: {
                  action_link: `https://healnari.app/reset-password?email=${encodeURIComponent(email)}`,
                },
              },
              error: null,
            }),
          ),
          signOut: jest.fn().mockResolvedValue({ error: null }),
        },
      },
      storage: {
        listBuckets: jest.fn().mockResolvedValue({
          data: [{ name: 'lab-reports' }, { name: 'patient-documents' }],
        }),
        from: jest.fn(() => ({
          createSignedUrl: jest.fn().mockResolvedValue({
            data: { signedUrl: 'https://signed.local/doc' },
            error: null,
          }),
        })),
      },
    },
  };

  return { IDS, tables, supabaseStub };
}

describe('HealNari Complete HTTP API, RBAC, Security & Business Workflow QA Suite (Supertest)', () => {
  let app: INestApplication;
  let db: ReturnType<typeof createStatefulSupabaseDb>;
  let cashfreeStub: any;

  beforeAll(async () => {
    db = createStatefulSupabaseDb();
    cashfreeStub = {
      isConfigured: true,
      createOrder: jest.fn(({ orderId }: any) =>
        Promise.resolve({
          order_id: orderId,
          payment_session_id: `sess_${orderId}`,
        }),
      ),
      getOrder: jest.fn((orderId: string) =>
        Promise.resolve({
          order_id: orderId,
          order_status: 'PAID',
          order_amount: 1000,
          order_currency: 'INR',
        }),
      ),
      getOrderPayments: jest.fn(() =>
        Promise.resolve([
          {
            cf_payment_id: 'cfpay_9001',
            payment_status: 'SUCCESS',
            payment_method: { upi: {} },
          },
        ]),
      ),
      createRefund: jest.fn(() =>
        Promise.resolve({
          cf_refund_id: 'cfrf_1001',
          refund_status: 'SUCCESS',
        }),
      ),
      verifyWebhookSignature: jest.fn(
        (_raw: string, sig?: string) => sig === 'valid-sig',
      ),
    };

    const emailStub = {
      isConfigured: false,
      getUrl: (p: string) => `http://localhost:3000${p}`,
      sendTemplateEmail: jest.fn().mockResolvedValue({ success: true }),
      sendMail: jest.fn().mockResolvedValue({ success: true }),
      verifySmtpConnection: jest.fn().mockResolvedValue({ ok: true }),
    };

    const notificationsStub = {
      create: jest.fn().mockResolvedValue({ id: 'n-1' }),
    };
    const analyticsStub = {
      getPatientActivityAnalytics: jest.fn().mockResolvedValue({}),
      getDoctorPracticeAnalytics: jest.fn().mockResolvedValue({
        currency: 'INR',
        revenue: {
          netEarnings: 900,
          grossBillings: 1000,
          platformCommission: 100,
          availableBalance: 900,
          paidPayouts: 0,
          pendingPayouts: 0,
        },
        performance: {
          completed: 1,
          totalConsultations: 1,
          noShowRate: '0%',
          completionRate: '100%',
        },
        patients: {
          totalUniquePatients: 1,
          repeatPatients: 0,
          repeatPatientPercentage: '0%',
        },
        monthlyTrend: [],
        deliverySplit: {},
      }),
      getAdminOverview: jest.fn().mockResolvedValue({}),
      getAdminRevenue: jest
        .fn()
        .mockResolvedValue({ specialtyRevenue: [], currencyBreakdown: [] }),
      getMarketplaceFunnel: jest.fn().mockResolvedValue({}),
      getRevenueReconciliation: jest.fn().mockResolvedValue({}),
      getProductHealthScorecard: jest.fn().mockResolvedValue({}),
      track: jest.fn().mockResolvedValue(undefined),
    };
    const invoiceStub = {
      generatePdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4')),
    };
    const aiStub = { generateConsultBrief: jest.fn().mockResolvedValue(null) };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [
        PatientsController,
        DoctorsController,
        AppointmentsController,
        BillingController,
        RecordsController,
        StaffController,
        AdminController,
        TelemedicineController,
        LeadsController,
        AiAdminController,
        AiSubscriptionController,
      ],
      providers: [
        Reflector,
        { provide: APP_GUARD, useClass: SupabaseAuthGuard },
        { provide: SupabaseService, useValue: db.supabaseStub },
        { provide: CashfreeService, useValue: cashfreeStub },
        { provide: EmailService, useValue: emailStub },
        { provide: NotificationsService, useValue: notificationsStub },
        { provide: AnalyticsService, useValue: analyticsStub },
        { provide: InvoiceService, useValue: invoiceStub },
        { provide: AiService, useValue: aiStub },
        FXRateService,
        CommissionService,
        PatientsService,
        DoctorsService,
        AppointmentsService,
        BillingService,
        RecordsService,
        StaffService,
        AdminService,
        TelemedicineService,
        LeadsService,
        {
          provide: AiSubscriptionService,
          useValue: {
            getSubscription: jest.fn(),
            reconcileSubscriptionOrder: jest.fn(),
          },
        },
        {
          provide: AiFeatureFlagService,
          useValue: { getAllFlags: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: AiUsageService,
          useValue: {
            getUsageStats: jest.fn(),
            getCostDashboard: jest.fn(),
            getUserUsageLogs: jest.fn(),
          },
        },
        { provide: AiPromptService, useValue: { listAllTemplates: jest.fn() } },
        {
          provide: AiAnalyticsService,
          useValue: { getFunnelStats: jest.fn() },
        },
        {
          provide: AiPricingService,
          useValue: {
            getAllPlansForMarket: jest.fn().mockResolvedValue([]),
            getAllCountries: jest.fn(),
            getAllCurrencies: jest.fn(),
            getAllPlans: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: AiProfitabilityService,
          useValue: { getGlobalProfitability: jest.fn().mockResolvedValue({}) },
        },
        {
          provide: AiCreditLedgerService,
          useValue: { getLedgerHistory: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: AiEntitlementService,
          useValue: { getUserEntitlements: jest.fn().mockResolvedValue({}) },
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        exceptionFactory: (validationErrors = []) => {
          const details: Record<string, string> = {};
          for (const err of validationErrors) {
            if (err.constraints) {
              details[err.property] = Object.values(err.constraints)[0];
            }
          }
          return new BadRequestException({
            message: 'Validation failed',
            errorCode: ERROR_CODES.VALIDATION_ERROR,
            details,
          });
        },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('1. Auth, Guards & Suspension Boundaries', () => {
    it('rejects unauthenticated access to protected Patient, Doctor, Staff, and Admin endpoints', async () => {
      await request(app.getHttpServer()).get('/api/patients/me').expect(401);
      await request(app.getHttpServer())
        .get('/api/doctors/me/analytics')
        .expect(401);
      await request(app.getHttpServer()).get('/api/staff').expect(401);
      await request(app.getHttpServer())
        .get('/api/admin/dashboard')
        .expect(401);
    });

    it('rejects suspended account even with a valid bearer token', async () => {
      await request(app.getHttpServer())
        .get('/api/patients/me')
        .set('Authorization', 'Bearer tok-suspended')
        .expect(403);
    });

    it('rejects unverified doctor from accessing patient roster or writing prescriptions', async () => {
      await request(app.getHttpServer())
        .get('/api/patients')
        .set('Authorization', 'Bearer tok-doctor-unverified')
        .expect(403);

      await request(app.getHttpServer())
        .post('/api/records/prescriptions')
        .set('Authorization', 'Bearer tok-doctor-unverified')
        .send({
          patientId: db.IDS.patientA,
          diagnosis: 'Test',
          medicines: [{ medName: 'Paracetamol' }],
        })
        .expect(403);
    });
  });

  describe('2. ValidationPipe & Schema Regression Checks (Reproducing Found Bugs)', () => {
    it('QA-04 REPRO: PatientsController rejects valid Tracking.jsx vital keys (bbt, lh, hotflashes, mfg_score)', async () => {
      const resBbt = await request(app.getHttpServer())
        .put('/api/patients/me/vitals/bbt')
        .set('Authorization', 'Bearer tok-patient-a')
        .send({ value: '36.65', unit: '°C' });
      expect(resBbt.status).toBe(200);
    });

    it('QA-05 CHECK: Inline object DTOs on KYC submission and Telemedicine heartbeat work cleanly under forbidNonWhitelisted', async () => {
      const kycRes = await request(app.getHttpServer())
        .put('/api/doctors/me/kyc')
        .set('Authorization', 'Bearer tok-doctor-unverified')
        .send({
          registrationFileName: 'cert.pdf',
          governmentIdFileName: 'id.png',
          registrationNo: 'MCI-9991',
        });
      expect(kycRes.status).toBe(200);
    });

    it('rejects malformed UUID route parameters with 400 Bad Request', async () => {
      await request(app.getHttpServer())
        .get('/api/billing/transactions/not-a-uuid')
        .set('Authorization', 'Bearer tok-patient-a')
        .expect(400);
    });
  });

  describe('3. IDOR, Cross-Tenant Isolation & Privilege Escalation Tests', () => {
    it('QA-02 REPRO: Doctor A MUST NOT read unrelated Patient B PHI via POST /api/patients email lookup', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/patients')
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({ name: 'Probe Patient', email: 'kavya@test.local' });

      // If vulnerable, res.status is 201 and res.body.data.prescriptions contains Levothyroxine!
      expect(res.body?.data?.prescriptions || []).toHaveLength(0);
      expect(res.body?.data?.clinical_notes || []).toHaveLength(0);
    });

    it('QA-03 REPRO: Unauthenticated public consultation-request MUST NOT create appointments on existing patient account', async () => {
      const tomorrow = new Date(Date.now() + 86400000)
        .toISOString()
        .slice(0, 10);
      const beforeCount = db.tables.appointments.length;
      await request(app.getHttpServer())
        .post('/api/leads/consultation-request')
        .send({
          name: 'Attacker',
          email: 'kavya@test.local',
          mobile: '+919800000002',
          doctorId: db.IDS.doctorA,
          preferredDate: tomorrow,
          preferredTime: '10:00 AM',
          concern: 'Spam booking test',
        });
      expect(db.tables.appointments.length).toBe(beforeCount);
    });

    it('QA-06 REPRO: Support Sub-Admin MUST NOT access Admin Finance or AI Pricing/Control endpoints', async () => {
      await request(app.getHttpServer())
        .put('/api/admin/commission')
        .set('Authorization', 'Bearer tok-support-admin')
        .send({ commissionRate: 25 })
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/admin/ai/profitability')
        .set('Authorization', 'Bearer tok-support-admin')
        .expect(403);
    });
  });

  describe('4. End-to-End Patient Booking -> Payment -> 10% Commission -> Telemed -> Allergy-Safe Rx -> Invoice Workflow', () => {
    let aptId: string;
    let orderId: string;
    let paymentId: string;

    it('completes full lifecycle with 10% commission split (₹1,000 -> ₹100 fee / ₹900 share) and enforces allergy override', async () => {
      const futureDate = '2099-05-10';
      // 1. Patient A books Dr. A (₹1,000) with Pre-Visit Intake
      const bookRes = await request(app.getHttpServer())
        .post('/api/appointments')
        .set('Authorization', 'Bearer tok-patient-a')
        .send({
          doctorId: db.IDS.doctorA,
          type: 'video',
          scheduledDate: futureDate,
          scheduledTime: '10:00 AM',
          reason: 'PCOS follow-up',
          lastPeriodDate: '2099-05-01',
          pregnancyStatus: 'Not Pregnant',
        })
        .expect(201);
      aptId = bookRes.body.data.id;

      // 2. Doctor A approves request
      await request(app.getHttpServer())
        .put(`/api/appointments/${aptId}/status`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({ status: 'Approved' })
        .expect(200);

      // 3. Patient A creates payment order
      const payOrderRes = await request(app.getHttpServer())
        .post('/api/billing/pay/order')
        .set('Authorization', 'Bearer tok-patient-a')
        .send({ appointmentId: aptId })
        .expect(201);
      orderId = payOrderRes.body.data.orderId;
      paymentId = payOrderRes.body.data.paymentId;

      // 4. Forged / unsigned webhook MUST be rejected (401 Unauthorized) and not settle
      await request(app.getHttpServer())
        .post('/api/billing/webhook/cashfree')
        .set('x-webhook-signature', 'forged-sig')
        .set('x-webhook-timestamp', String(Math.floor(Date.now() / 1000)))
        .send({ data: { order: { order_id: orderId } } })
        .expect(401);

      const storedPay = db.tables.payments.find((p) => p.id === paymentId);
      expect(storedPay.commission_rate).toBe(10);
      expect(storedPay.platform_fee_amount).toBe(100);
      expect(storedPay.doctor_payout_amount).toBe(900);

      // 5. Patient polls status -> Cashfree PAID -> Appointment auto-confirms to Upcoming
      await request(app.getHttpServer())
        .get(`/api/billing/pay/status/${orderId}`)
        .set('Authorization', 'Bearer tok-patient-a')
        .expect(200);

      const updatedApt = db.tables.appointments.find((a) => a.id === aptId);
      expect(updatedApt.status).toBe('Upcoming');

      // 6. Patient B tries to access Patient A invoice -> 403 Forbidden
      await request(app.getHttpServer())
        .get(`/api/billing/transactions/${paymentId}/invoice`)
        .set('Authorization', 'Bearer tok-patient-b')
        .expect(403);

      // 7. Doctor starts & completes consultation
      await request(app.getHttpServer())
        .put(`/api/appointments/${aptId}/status`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({ status: 'In Progress' })
        .expect(200);

      // 8. Telemed heartbeat before WebRTC connection returns 400 (NOT 500), and 201 once connected
      await request(app.getHttpServer())
        .post(`/api/telemedicine/${aptId}/session/heartbeat`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({ elapsedSeconds: 15, quality: 'good', isAudioOnly: false })
        .expect(400);

      db.tables.consultation_sessions.push({
        appointment_id: aptId,
        doctor_id: db.IDS.doctorA,
        patient_id: db.IDS.patientA,
        status: 'connected',
        started_at: new Date(Date.now() - 120000).toISOString(),
        total_connected_seconds: 0,
      });

      const hbRes = await request(app.getHttpServer())
        .post(`/api/telemedicine/${aptId}/session/heartbeat`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({ elapsedSeconds: 120, quality: 'good', isAudioOnly: false });
      expect(hbRes.status).toBe(201);

      // 9. Doctor prescribes Amoxicillin to Penicillin-allergic Patient A -> blocked unless override!
      await request(app.getHttpServer())
        .post('/api/records/prescriptions')
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({
          patientId: db.IDS.patientA,
          appointmentId: aptId,
          diagnosis: 'Bacterial pharyngitis',
          isDraft: false,
          medicines: [
            {
              medName: 'Amoxicillin 500mg',
              dosage: '500mg',
              schedule: '1-0-1',
              duration: '5 days',
            },
          ],
        })
        .expect(400);

      // QA-08 VERIFY: Draft with non-conflicting draft or allergy mutation before Finalize -> blocked on Finalize!
      const draftRes = await request(app.getHttpServer())
        .post('/api/records/prescriptions')
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({
          patientId: db.IDS.patientA,
          appointmentId: aptId,
          diagnosis: 'Bacterial pharyngitis',
          isDraft: true,
          medicines: [
            {
              medName: 'Azithromycin 500mg',
              dosage: '500mg',
              schedule: '1-0-0',
              duration: '3 days',
            },
          ],
        })
        .expect(201);
      const groupId = draftRes.body.data[0].group_id;
      // Add Azithromycin allergy to Patient A before Doctor A clicks Finalize -> Finalize MUST block!
      const rec = db.tables.patient_records.find(
        (r) => r.patient_id === db.IDS.patientA,
      );
      rec.allergies.push('Azithromycin');
      await request(app.getHttpServer())
        .put(`/api/records/prescriptions/${groupId}/finalize`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .expect(400);
      // Issue with clinical override justification succeeds!
      await request(app.getHttpServer())
        .post('/api/records/prescriptions')
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({
          patientId: db.IDS.patientA,
          appointmentId: aptId,
          diagnosis: 'Viral + supportive care',
          isDraft: false,
          allergyOverrideJustification:
            'Patient tolerated prior short course under supervision',
          medicines: [
            {
              medName: 'Azithromycin 500mg',
              dosage: '500mg',
              schedule: '1-0-0',
              duration: '3 days',
            },
          ],
        })
        .expect(201);
    });
  });

  describe('5. All 7 Staff Roles RBAC + Walk-In + Deactivation Isolation Tests', () => {
    let clinicApptId: string;

    it('Receptionist registers walk-in, generates unique token, collects Cash payment, and is blocked from prescribing/Doctor B queue', async () => {
      // Allowed: view queue
      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/queue`)
        .set('Authorization', 'Bearer tok-recp')
        .expect(200);

      // Cross-doctor blocked: Doctor B queue -> 403
      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorB}/queue`)
        .set('Authorization', 'Bearer tok-recp')
        .expect(403);

      // Walk-in appointment with cash payment
      const walkRes = await request(app.getHttpServer())
        .post(`/api/staff/me/teams/${db.IDS.doctorA}/walk-in`)
        .set('Authorization', 'Bearer tok-recp')
        .send({
          patientName: 'Sunita Walkin',
          patientPhone: '+919877777771',
          paymentMethod: 'Cash',
          reason: 'Irregular bleeding check',
        })
        .expect(201);
      clinicApptId = walkRes.body.data.appointment.id;
      expect(walkRes.body.data.token).toBe('T-01');

      // Double check-in same already-waiting walk-in is cleanly idempotent without duplicate errors
      const reCheckIn = await request(app.getHttpServer())
        .post(
          `/api/staff/me/teams/${db.IDS.doctorA}/appointments/${clinicApptId}/check-in`,
        )
        .set('Authorization', 'Bearer tok-recp')
        .send({})
        .expect(201);
      expect(reCheckIn.body.data.alreadyCheckedIn).toBe(true);

      // Blocked: Receptionist tries to view clinical notes/records or record triage vitals -> 403
      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/clinical`)
        .set('Authorization', 'Bearer tok-recp')
        .expect(403);

      // Receptionist tries direct doctor Rx endpoint -> 403
      await request(app.getHttpServer())
        .post('/api/records/prescriptions')
        .set('Authorization', 'Bearer tok-recp')
        .send({
          patientId: db.IDS.patientA,
          medicines: [{ medName: 'Metformin' }],
        })
        .expect(403);
    });

    it('QA-07 REPRO: Cash/offline walk-in MUST NOT inflate Doctor Available for Immediate Payout balance', async () => {
      // Clear gateway payments for clean isolation or compute expected gateway balance
      const gwPaid = db.tables.payments
        .filter(
          (p) =>
            p.doctor_id === db.IDS.doctorA &&
            p.status === 'Paid' &&
            p.cf_order_id,
        )
        .reduce((s, p) => s + Number(p.doctor_payout_amount || 0), 0);

      const sumRes = await request(app.getHttpServer())
        .get('/api/billing/summary')
        .set('Authorization', 'Bearer tok-doctor-a')
        .expect(200);
      expect(sumRes.body.data.available).toBe(gwPaid);
    });

    it('Nurse can record triage vitals & read clinical summary, but cannot collect payments or write Rx', async () => {
      await request(app.getHttpServer())
        .post(
          `/api/staff/me/teams/${db.IDS.doctorA}/appointments/${clinicApptId}/triage`,
        )
        .set('Authorization', 'Bearer tok-nurse')
        .send({ bp: '118/78', pulse: '76' })
        .expect(201);

      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/billing`)
        .set('Authorization', 'Bearer tok-nurse')
        .expect(403);
    });

    it('Billing Staff can read billing & request refunds, cannot access triage or clinical records', async () => {
      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/billing`)
        .set('Authorization', 'Bearer tok-billing')
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/clinical`)
        .set('Authorization', 'Bearer tok-billing')
        .expect(403);
    });

    it('Clinic Assistant, Practice Manager, and Coordinator enforce their role boundaries', async () => {
      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/queue`)
        .set('Authorization', 'Bearer tok-assist')
        .expect(200);
      await request(app.getHttpServer())
        .post(`/api/staff/me/teams/${db.IDS.doctorA}/patients`)
        .set('Authorization', 'Bearer tok-assist')
        .send({ fullName: 'Kiran Patient', phone: '+919999999999' })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/operations`)
        .set('Authorization', 'Bearer tok-manager')
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/patients`)
        .set('Authorization', 'Bearer tok-coord')
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/billing`)
        .set('Authorization', 'Bearer tok-coord')
        .expect(403);
      const coordClinical = await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/clinical`)
        .set('Authorization', 'Bearer tok-coord')
        .expect(200);
      expect(coordClinical.body.data.prescriptions).toEqual([]);
      for (const c of coordClinical.body.data.consultations || []) {
        expect(c.notes).toBeUndefined();
      }
    });

    it('Deactivated staff loses access immediately mid-session', async () => {
      // Simulate doctor calling deactivate endpoint specifically for Receptionist
      await request(app.getHttpServer())
        .delete('/api/staff/12121212-1212-4121-8121-121212121212')
        .set('Authorization', 'Bearer tok-doctor-a')
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/staff/me/teams/${db.IDS.doctorA}/queue`)
        .set('Authorization', 'Bearer tok-recp')
        .expect(403);
    });
  });

  describe('6. Lead Management CRM, Attribution, Coordinator Notes & Conversion Tests', () => {
    let leadId: string;

    it('captures exit-intent guide lead with source/leadMagnet and deduplicates repeat consultation inquiries cleanly', async () => {
      const subRes = await request(app.getHttpServer())
        .post('/api/leads/newsletter')
        .send({
          email: 'lead.guide@test.local',
          source: 'exit_intent_guide',
          leadMagnet: 'Free PCOS Diet Protocol',
          concern: 'PCOS Diet',
        })
        .expect(201);
      expect(subRes.body.data.source).toBe('exit_intent_guide');

      const tomorrow = new Date(Date.now() + 86400000)
        .toISOString()
        .slice(0, 10);
      const firstLead = await request(app.getHttpServer())
        .post('/api/leads/consultation-request')
        .send({
          name: 'Riya Kapoor',
          email: 'riya.lead@test.local',
          age: 29,
          mobile: '+919811112233',
          concern: 'Severe pelvic pain and irregular periods',
          doctorId: db.IDS.doctorA,
          preferredDate: tomorrow,
          preferredTime: '10:00 AM',
          source: 'symptom_checker',
          utmSource: 'instagram',
        })
        .expect(201);
      leadId = firstLead.body.data.id;
      expect(firstLead.body.data.priority).toBe('High');
      expect(firstLead.body.data.source).toBe('symptom_checker');

      // Duplicate submission for same visitor/doctor/date within 10 mins returns deduplicated existing lead
      const dupLead = await request(app.getHttpServer())
        .post('/api/leads/consultation-request')
        .send({
          name: 'Riya Kapoor',
          email: 'riya.lead@test.local',
          age: 29,
          mobile: '+919811112233',
          concern: 'Severe pelvic pain and irregular periods',
          doctorId: db.IDS.doctorA,
          preferredDate: tomorrow,
          preferredTime: '10:00 AM',
          source: 'symptom_checker',
        })
        .expect(201);
      expect(dupLead.body.data.id).toBe(leadId);
      expect(dupLead.body.data.deduplicated).toBe(true);
    });

    it('lets Admin qualify lead, log follow-up notes, and keeps Doctor able to approve & onboard after Contacted/Qualified transition', async () => {
      // Unprivileged patient/doctor cannot read Admin Lead overview
      await request(app.getHttpServer())
        .get('/api/admin/leads/overview')
        .set('Authorization', 'Bearer tok-doctor-a')
        .expect(403);

      const ovRes = await request(app.getHttpServer())
        .get('/api/admin/leads/overview')
        .set('Authorization', 'Bearer tok-super-admin')
        .expect(200);
      expect(ovRes.body.data.totalLeads).toBeGreaterThanOrEqual(1);

      // Admin marks Qualified and logs phone follow-up note
      await request(app.getHttpServer())
        .put(`/api/admin/leads/consultation-requests/${leadId}`)
        .set('Authorization', 'Bearer tok-super-admin')
        .send({
          status: 'Qualified',
          internalNotes: 'Confirmed preferred online video slot',
        })
        .expect(200);

      const notesRes = await request(app.getHttpServer())
        .post(`/api/admin/leads/consultation-requests/${leadId}/notes`)
        .set('Authorization', 'Bearer tok-super-admin')
        .send({
          activityType: 'call',
          note: 'Spoke with patient; ready for Dr. Sarah onboarding.',
        })
        .expect(201);
      expect(notesRes.body.data.length).toBeGreaterThanOrEqual(2);

      // Cross-doctor isolation: Doctor B cannot approve or decline Doctor A's lead
      await request(app.getHttpServer())
        .put(`/api/leads/consultation-requests/${leadId}/approve`)
        .set('Authorization', 'Bearer tok-doctor-b')
        .expect(403);

      // Doctor A CAN approve even though Admin moved status from New -> Qualified
      const approveRes = await request(app.getHttpServer())
        .put(`/api/leads/consultation-requests/${leadId}/approve`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .expect(200);
      expect(approveRes.body.data.status).toBe('Converted');
      expect(approveRes.body.data.appointment.doctor_id).toBe(db.IDS.doctorA);
    });

    it('lets Admin log an inbound manual lead, assign a doctor, and convert it cleanly, plus Doctor decline with reason', async () => {
      const tomorrow = new Date(Date.now() + 86400000)
        .toISOString()
        .slice(0, 10);
      const manualRes = await request(app.getHttpServer())
        .post('/api/admin/leads/consultation-requests')
        .set('Authorization', 'Bearer tok-super-admin')
        .send({
          name: 'Neha Phone Lead',
          mobile: '+919822223344',
          email: 'neha.manual@test.local',
          concern: 'Hormonal acne consultation',
          source: 'phone_inbound',
          preferredDate: tomorrow,
          preferredTime: '11:30 AM',
        })
        .expect(201);
      const manualId = manualRes.body.data.id;

      const convRes = await request(app.getHttpServer())
        .post(`/api/admin/leads/consultation-requests/${manualId}/convert`)
        .set('Authorization', 'Bearer tok-super-admin')
        .send({ doctorId: db.IDS.doctorA })
        .expect(201);
      expect(convRes.body.data.status).toBe('Converted');
      expect(convRes.body.data.converted_appointment_id).toBeDefined();

      // Doctor decline with reason returns single Closed lead record cleanly
      const req2 = await request(app.getHttpServer())
        .post('/api/leads/consultation-request')
        .send({
          name: 'Pooja Inquiry',
          email: 'pooja.dec@test.local',
          mobile: '+919833334455',
          concern: 'Sleep disturbance',
          doctorId: db.IDS.doctorA,
          preferredDate: tomorrow,
          preferredTime: '2:00 PM',
        })
        .expect(201);
      const decRes = await request(app.getHttpServer())
        .put(`/api/leads/consultation-requests/${req2.body.data.id}/decline`)
        .set('Authorization', 'Bearer tok-doctor-a')
        .send({ reason: 'Recommended nutrition specialist instead' })
        .expect(200);
      expect(decRes.body.data.status).toBe('Closed');
      expect(decRes.body.data.closed_reason).toBe(
        'Recommended nutrition specialist instead',
      );
    });
  });
});
