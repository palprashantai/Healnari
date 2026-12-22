-- Complete Clinic HRMS for doctors: staff compensation, working schedules,
-- daily attendance & hours tracking, monthly payroll/salary slips, and
-- staff self-service leave & attendance linked to doctor-owned clinics.

-- 1. Extend staff_members with login link, HRMS profile, schedule & salary structure
ALTER TABLE public.staff_members
  ADD COLUMN IF NOT EXISTS staff_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS role_key text NOT NULL DEFAULT 'clinic_assistant'
    CHECK (role_key IN ('receptionist', 'clinic_assistant', 'nurse', 'billing')),
  ADD COLUMN IF NOT EXISTS employee_code text,
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'Clinical Support',
  ADD COLUMN IF NOT EXISTS employment_type text NOT NULL DEFAULT 'Full-Time'
    CHECK (employment_type IN ('Full-Time', 'Part-Time', 'Contract', 'Intern')),
  ADD COLUMN IF NOT EXISTS working_days text[] NOT NULL DEFAULT ARRAY['Mon','Tue','Wed','Thu','Fri','Sat'],
  ADD COLUMN IF NOT EXISTS work_start_time text NOT NULL DEFAULT '09:00',
  ADD COLUMN IF NOT EXISTS work_end_time text NOT NULL DEFAULT '17:00',
  ADD COLUMN IF NOT EXISTS weekly_hours numeric(5, 2) NOT NULL DEFAULT 48,
  ADD COLUMN IF NOT EXISTS salary_type text NOT NULL DEFAULT 'Monthly'
    CHECK (salary_type IN ('Monthly', 'Hourly', 'Per-Shift')),
  ADD COLUMN IF NOT EXISTS base_salary numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allowances numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS default_deductions numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS salary_currency text NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS pay_day integer NOT NULL DEFAULT 1
    CHECK (pay_day >= 1 AND pay_day <= 31),
  ADD COLUMN IF NOT EXISTS bank_account_holder text,
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_account_last4 text,
  ADD COLUMN IF NOT EXISTS bank_ifsc text,
  ADD COLUMN IF NOT EXISTS upi_id text,
  ADD COLUMN IF NOT EXISTS annual_leave_quota integer NOT NULL DEFAULT 18
    CHECK (annual_leave_quota >= 0 AND annual_leave_quota <= 365),
  ADD COLUMN IF NOT EXISTS notes text;

CREATE INDEX IF NOT EXISTS staff_members_staff_user_idx
  ON public.staff_members (staff_user_id)
  WHERE staff_user_id IS NOT NULL;

-- Backfill staff_user_id for any already-accepted memberships
UPDATE public.staff_members sm
SET staff_user_id = dsm.staff_user_id,
    role_key = dsm.role_key
FROM public.doctor_staff_memberships dsm
WHERE sm.doctor_id = dsm.doctor_id
  AND sm.email IS NOT NULL
  AND lower(sm.email) = lower(dsm.staff_email)
  AND sm.staff_user_id IS NULL;

-- 2. Extend leave_requests with reason, day counts & audit metadata
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS days_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewer_note text,
  ADD COLUMN IF NOT EXISTS applied_by_staff boolean NOT NULL DEFAULT false;

-- 3. Daily staff attendance & working hours tracking
CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  status text NOT NULL DEFAULT 'Present'
    CHECK (status IN ('Present', 'Half Day', 'Absent', 'On Leave', 'Week Off', 'Holiday')),
  check_in_time text,
  check_out_time text,
  hours_worked numeric(5, 2) NOT NULL DEFAULT 0,
  overtime_hours numeric(5, 2) NOT NULL DEFAULT 0,
  marked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_attendance_staff_date_uq UNIQUE (staff_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS staff_attendance_doctor_date_idx
  ON public.staff_attendance (doctor_id, attendance_date DESC);

CREATE TRIGGER staff_attendance_set_updated_at
  BEFORE UPDATE ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Monthly staff payroll & salary slips
CREATE TABLE IF NOT EXISTS public.staff_payroll (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  pay_period text NOT NULL CHECK (pay_period ~ '^\d{4}-\d{2}$'),
  salary_currency text NOT NULL DEFAULT 'INR',
  base_salary numeric(12, 2) NOT NULL DEFAULT 0,
  allowances numeric(12, 2) NOT NULL DEFAULT 0,
  bonus numeric(12, 2) NOT NULL DEFAULT 0,
  overtime_pay numeric(12, 2) NOT NULL DEFAULT 0,
  deductions numeric(12, 2) NOT NULL DEFAULT 0,
  loss_of_pay_deduction numeric(12, 2) NOT NULL DEFAULT 0,
  net_salary numeric(12, 2) NOT NULL DEFAULT 0,
  working_days_in_month integer NOT NULL DEFAULT 26,
  present_days numeric(5, 2) NOT NULL DEFAULT 0,
  half_days integer NOT NULL DEFAULT 0,
  leave_days integer NOT NULL DEFAULT 0,
  absent_days integer NOT NULL DEFAULT 0,
  overtime_hours numeric(6, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Processed', 'Paid')),
  payment_method text
    CHECK (payment_method IN ('Bank Transfer', 'UPI', 'Cash', 'Cheque')),
  payment_reference text,
  paid_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_payroll_staff_period_uq UNIQUE (staff_id, pay_period)
);

CREATE INDEX IF NOT EXISTS staff_payroll_doctor_period_idx
  ON public.staff_payroll (doctor_id, pay_period DESC);

CREATE TRIGGER staff_payroll_set_updated_at
  BEFORE UPDATE ON public.staff_payroll
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Strict service-only RLS matching 0100_doctor_staff_memberships.sql
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_payroll ENABLE ROW LEVEL SECURITY;

CREATE POLICY staff_attendance_service_only ON public.staff_attendance
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY staff_payroll_service_only ON public.staff_payroll
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
