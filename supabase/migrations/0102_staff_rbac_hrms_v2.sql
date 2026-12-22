-- HealNari Clinic HRMS & RBAC v2
-- Builds cleanly on 0100_doctor_staff_memberships.sql and 0101_doctor_clinic_hrms.sql:
-- - Normalized 14-module x 8-action RBAC roles (system templates + doctor custom roles)
-- - 8-stage staff employment lifecycle & session revocation support
-- - Break duration, late/early detection, & attendance correction approvals
-- - Dedicated clinic staff operational tasks & comprehensive audit fields

-- 1. Staff Roles table (system presets with doctor_id IS NULL, or doctor-owned custom roles)
CREATE TABLE IF NOT EXISTS public.staff_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_system boolean NOT NULL DEFAULT false,
  permissions_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  data_scope text NOT NULL DEFAULT 'clinic_assigned',
  restrictions text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS staff_roles_scope_slug_uq
  ON public.staff_roles (
    COALESCE(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(slug)
  );

CREATE TRIGGER staff_roles_set_updated_at
  BEFORE UPDATE ON public.staff_roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_roles_service_only ON public.staff_roles
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- Seed system role templates idempotently
INSERT INTO public.staff_roles (doctor_id, slug, name, description, is_system, permissions_map, data_scope, restrictions)
VALUES
  (
    NULL,
    'receptionist',
    'Receptionist / Front Desk',
    'Manages clinic front desk, appointment scheduling, check-ins, and patient coordination.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "create", "edit", "manage"],
      "patients": ["view", "create", "edit"],
      "doctor_calendar": ["view"],
      "billing": ["view"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'scheduling_and_basic_intake',
    ARRAY[
      'No access to full medical records or private consultation notes',
      'No prescription creation or approval',
      'No doctor financial payouts or staff permission management'
    ]
  ),
  (
    NULL,
    'clinic_manager',
    'Clinic Manager / Practice Manager',
    'Oversees clinic operations, staff scheduling, attendance/leave approvals, and operational reporting.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "create", "edit", "manage"],
      "patients": ["view"],
      "doctor_calendar": ["view"],
      "billing": ["view", "export"],
      "reports": ["view", "export", "download"],
      "staff_management": ["view", "edit"],
      "attendance": ["view", "edit", "approve", "manage"],
      "leave_management": ["view", "create", "approve", "manage"],
      "notifications": ["view", "create"]
    }'::jsonb,
    'clinic_operations',
    ARRAY[
      'No clinical diagnosis, prescription approval, or consultation editing',
      'Adding staff, elevating permissions, or changing security settings requires explicit doctor approval'
    ]
  ),
  (
    NULL,
    'nurse',
    'Nurse / Clinical Assistant',
    'Supports consultation preparation, patient triage, authorized observations, and care coordination.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "edit"],
      "patients": ["view"],
      "consultations": ["view", "create"],
      "prescriptions": ["view"],
      "lifestyle_plans": ["view", "download"],
      "doctor_calendar": ["view"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'assigned_clinical_support',
    ARRAY[
      'No independent diagnosis or prescription creation/approval',
      'No unrestricted access to unassigned patient records',
      'No financial administration access'
    ]
  ),
  (
    NULL,
    'billing',
    'Billing Executive',
    'Handles patient payment status, invoice generation, and authorized billing operations.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view"],
      "patients": ["view"],
      "billing": ["view", "create", "edit", "download", "manage"],
      "reports": ["view", "export", "download"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'billing_records_only',
    ARRAY[
      'No access to private consultation notes, prescriptions, or full medical records',
      'No unauthorized refunds or doctor payout configuration'
    ]
  ),
  (
    NULL,
    'patient_coordinator',
    'Patient Coordinator',
    'Coordinates patient follow-ups, reminders, pre-visit prep, and communication tasks.',
    true,
    '{
      "dashboard": ["view"],
      "appointments": ["view", "create", "edit"],
      "patients": ["view"],
      "consultations": ["view"],
      "lifestyle_plans": ["view"],
      "doctor_calendar": ["view"],
      "attendance": ["view", "create"],
      "leave_management": ["view", "create"],
      "notifications": ["view"]
    }'::jsonb,
    'follow_up_coordination',
    ARRAY[
      'Limited to patient contact and scheduling coordination',
      'No access to full clinical notes, prescriptions, or financial settings'
    ]
  )
ON CONFLICT DO NOTHING;

-- 2. Expand role_key constraints across memberships, invitations, and staff_members
ALTER TABLE public.doctor_staff_memberships
  DROP CONSTRAINT IF EXISTS doctor_staff_memberships_role_key_check;
ALTER TABLE public.doctor_staff_memberships
  ADD CONSTRAINT doctor_staff_memberships_role_key_check
  CHECK (role_key IN ('receptionist', 'clinic_manager', 'clinic_assistant', 'nurse', 'billing', 'patient_coordinator', 'custom'));

ALTER TABLE public.doctor_staff_invitations
  DROP CONSTRAINT IF EXISTS doctor_staff_invitations_role_key_check;
ALTER TABLE public.doctor_staff_invitations
  ADD CONSTRAINT doctor_staff_invitations_role_key_check
  CHECK (role_key IN ('receptionist', 'clinic_manager', 'clinic_assistant', 'nurse', 'billing', 'patient_coordinator', 'custom'));

ALTER TABLE public.staff_members
  DROP CONSTRAINT IF EXISTS staff_members_role_key_check;
ALTER TABLE public.staff_members
  ADD CONSTRAINT staff_members_role_key_check
  CHECK (role_key IN ('receptionist', 'clinic_manager', 'clinic_assistant', 'nurse', 'billing', 'patient_coordinator', 'custom'));

-- 3. Granular permissions map & revocation metadata on memberships & invitations
ALTER TABLE public.doctor_staff_memberships
  ADD COLUMN IF NOT EXISTS role_id uuid REFERENCES public.staff_roles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS role_name text,
  ADD COLUMN IF NOT EXISTS permissions_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_reason text;

ALTER TABLE public.doctor_staff_invitations
  ADD COLUMN IF NOT EXISTS role_id uuid REFERENCES public.staff_roles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS role_name text,
  ADD COLUMN IF NOT EXISTS permissions_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS employment_meta jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 4. Full 8-state employment lifecycle & shift fields on staff_members
ALTER TABLE public.staff_members
  ADD COLUMN IF NOT EXISTS lifecycle_status text NOT NULL DEFAULT 'Active'
    CHECK (lifecycle_status IN ('Draft', 'Invited', 'Active', 'On Leave', 'Suspended', 'Resigned', 'Terminated', 'Deactivated')),
  ADD COLUMN IF NOT EXISTS reporting_manager text,
  ADD COLUMN IF NOT EXISTS avatar_url text,
  ADD COLUMN IF NOT EXISTS break_minutes integer NOT NULL DEFAULT 30
    CHECK (break_minutes >= 0 AND break_minutes <= 240),
  ADD COLUMN IF NOT EXISTS weekly_off_day text NOT NULL DEFAULT 'Sun',
  ADD COLUMN IF NOT EXISTS birthday date,
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz,
  ADD COLUMN IF NOT EXISTS deactivation_reason text;

UPDATE public.staff_members
SET lifecycle_status = CASE
  WHEN status = 'Off Duty' THEN 'Deactivated'
  ELSE 'Active'
END
WHERE lifecycle_status IS NULL OR lifecycle_status = 'Active';

-- 5. Attendance late/early flags & correction request workflow
ALTER TABLE public.staff_attendance
  ADD COLUMN IF NOT EXISTS is_late boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_early_departure boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS correction_status text NOT NULL DEFAULT 'None'
    CHECK (correction_status IN ('None', 'Pending', 'Approved', 'Rejected')),
  ADD COLUMN IF NOT EXISTS requested_check_in text,
  ADD COLUMN IF NOT EXISTS requested_check_out text,
  ADD COLUMN IF NOT EXISTS requested_status text,
  ADD COLUMN IF NOT EXISTS correction_reason text,
  ADD COLUMN IF NOT EXISTS correction_reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS correction_reviewed_at timestamptz;

-- 6. Staff Operational Tasks (distinct from clinical notes/diagnoses)
CREATE TABLE IF NOT EXISTS public.staff_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'Operations'
    CHECK (category IN ('Operations', 'Scheduling', 'Prep', 'Billing', 'Admin')),
  priority text NOT NULL DEFAULT 'Medium'
    CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  status text NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'In Progress', 'Completed', 'Cancelled')),
  due_date date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_tasks_doctor_status_idx
  ON public.staff_tasks (doctor_id, status, due_date);
CREATE INDEX IF NOT EXISTS staff_tasks_staff_idx
  ON public.staff_tasks (staff_id, status);

CREATE TRIGGER staff_tasks_set_updated_at
  BEFORE UPDATE ON public.staff_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_tasks_service_only ON public.staff_tasks
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 7. Structured audit metadata on doctor_staff_activity
ALTER TABLE public.doctor_staff_activity
  ADD COLUMN IF NOT EXISTS target_type text,
  ADD COLUMN IF NOT EXISTS target_id text,
  ADD COLUMN IF NOT EXISTS result text NOT NULL DEFAULT 'success'
    CHECK (result IN ('success', 'denied', 'failed'));

-- 8. Upgrade accept_doctor_staff_invitation RPC to carry RBAC permissions_map & lifecycle metadata
CREATE OR REPLACE FUNCTION public.accept_doctor_staff_invitation(
  p_token_hash text,
  p_staff_user_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invitation public.doctor_staff_invitations%ROWTYPE;
  v_membership_id uuid;
  v_email text;
  v_role text;
  v_meta jsonb;
  v_days text[];
BEGIN
  SELECT email, role INTO v_email, v_role FROM public.profiles WHERE id = p_staff_user_id;
  IF v_role <> 'staff' OR v_email IS NULL THEN
    RAISE EXCEPTION 'staff account is not valid';
  END IF;

  SELECT * INTO v_invitation
  FROM public.doctor_staff_invitations
  WHERE token_hash = p_token_hash AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation is invalid or no longer available'; END IF;
  IF v_invitation.expires_at <= now() THEN
    UPDATE public.doctor_staff_invitations SET status = 'expired' WHERE id = v_invitation.id;
    RAISE EXCEPTION 'invitation has expired';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles doctor
    WHERE doctor.id = v_invitation.doctor_id
      AND doctor.role = 'doctor'
      AND doctor.kyc_verified = true
      AND coalesce(doctor.status, 'Active') = 'Active'
  ) THEN
    RAISE EXCEPTION 'clinic owner is not currently eligible';
  END IF;
  IF lower(v_invitation.email) <> lower(v_email) THEN
    RAISE EXCEPTION 'signed-in email does not match invitation';
  END IF;

  INSERT INTO public.doctor_staff_memberships (
    doctor_id, staff_user_id, staff_email, designation, role_key, role_id, role_name, permissions, permissions_map, status, revoked_at, revoked_reason
  ) VALUES (
    v_invitation.doctor_id, p_staff_user_id, lower(v_invitation.email),
    v_invitation.designation, v_invitation.role_key, v_invitation.role_id, v_invitation.role_name,
    v_invitation.permissions, coalesce(v_invitation.permissions_map, '{}'::jsonb), 'active', NULL, NULL
  )
  ON CONFLICT (doctor_id, staff_user_id) DO UPDATE SET
    status = 'active',
    staff_email = EXCLUDED.staff_email,
    designation = EXCLUDED.designation,
    role_key = EXCLUDED.role_key,
    role_id = EXCLUDED.role_id,
    role_name = EXCLUDED.role_name,
    permissions = EXCLUDED.permissions,
    permissions_map = EXCLUDED.permissions_map,
    revoked_at = NULL,
    revoked_reason = NULL,
    updated_at = now()
  RETURNING id INTO v_membership_id;

  v_meta := coalesce(v_invitation.employment_meta, '{}'::jsonb);
  IF v_meta ? 'workingDays' AND jsonb_typeof(v_meta->'workingDays') = 'array' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(v_meta->'workingDays')) INTO v_days;
  ELSE
    v_days := ARRAY['Mon','Tue','Wed','Thu','Fri','Sat'];
  END IF;

  INSERT INTO public.staff_members (
    doctor_id, staff_user_id, name, email, role, role_key, department, employment_type,
    employee_code, reporting_manager, shift, working_days, work_start_time, work_end_time,
    break_minutes, weekly_off_day, annual_leave_quota, phone, status, lifecycle_status
  )
  VALUES (
    v_invitation.doctor_id,
    p_staff_user_id,
    v_invitation.full_name,
    lower(v_invitation.email),
    v_invitation.designation,
    v_invitation.role_key,
    coalesce(nullif(v_meta->>'department', ''), 'Clinical Support'),
    coalesce(nullif(v_meta->>'employmentType', ''), 'Full-Time'),
    nullif(v_meta->>'employeeCode', ''),
    nullif(v_meta->>'reportingManager', ''),
    coalesce(nullif(v_meta->>'shift', ''), 'Morning (9AM–5PM)'),
    v_days,
    coalesce(nullif(v_meta->>'workStartTime', ''), '09:00'),
    coalesce(nullif(v_meta->>'workEndTime', ''), '17:00'),
    coalesce((v_meta->>'breakMinutes')::integer, 30),
    coalesce(nullif(v_meta->>'weeklyOffDay', ''), 'Sun'),
    coalesce((v_meta->>'annualLeaveQuota')::integer, 18),
    v_invitation.phone,
    'On Duty',
    'Active'
  )
  ON CONFLICT (doctor_id, (lower(email))) WHERE email IS NOT NULL DO UPDATE SET
    staff_user_id = p_staff_user_id,
    name = EXCLUDED.name,
    role = EXCLUDED.role,
    role_key = EXCLUDED.role_key,
    phone = coalesce(EXCLUDED.phone, public.staff_members.phone),
    status = 'On Duty',
    lifecycle_status = 'Active',
    deactivated_at = NULL,
    deactivation_reason = NULL,
    updated_at = now();

  UPDATE public.doctor_staff_invitations
  SET status = 'accepted', accepted_user_id = p_staff_user_id, accepted_at = now()
  WHERE id = v_invitation.id;

  INSERT INTO public.doctor_staff_activity (
    doctor_id, actor_user_id, membership_id, invitation_id, action, target_type, target_id, result
  )
  VALUES (
    v_invitation.doctor_id, p_staff_user_id, v_membership_id, v_invitation.id,
    'invitation_accepted', 'staff_membership', v_membership_id::text, 'success'
  );
  RETURN v_membership_id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_doctor_staff_invitation(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_doctor_staff_invitation(text, uuid) TO service_role;
