-- ============================================================================
-- Migration 0105: HealNari Admin Panel RBAC, Support Desk, Verification & Governance
-- ============================================================================
-- Additive, idempotent migration preserving all existing data and workflows.
-- ============================================================================

-- 1. Admin Sub-Roles & Permission Assignments (7-role platform RBAC)
CREATE TABLE IF NOT EXISTS public.admin_role_assignments (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_key text NOT NULL DEFAULT 'super_admin'
    CHECK (role_key IN (
      'super_admin',
      'operations_admin',
      'verification_admin',
      'finance_admin',
      'support_admin',
      'content_admin',
      'technical_admin',
      'custom'
    )),
  role_name text,
  permissions_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER admin_role_assignments_set_updated_at
  BEFORE UPDATE ON public.admin_role_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.admin_role_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_role_assignments_service_only" ON public.admin_role_assignments;
CREATE POLICY "admin_role_assignments_service_only" ON public.admin_role_assignments
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- Seed existing admin accounts safely as super_admin if not yet assigned
INSERT INTO public.admin_role_assignments (user_id, role_key, role_name)
SELECT p.id, 'super_admin', 'Super Admin'
FROM public.profiles p
WHERE p.role = 'admin'
ON CONFLICT (user_id) DO NOTHING;

-- 2. Extend Doctor Verification Metadata & History
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS verification_status text DEFAULT 'Submitted',
  ADD COLUMN IF NOT EXISTS verification_notes text,
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

UPDATE public.profiles
SET verification_status = CASE
  WHEN kyc_verified = true AND COALESCE(status, 'Active') = 'Suspended' THEN 'Suspended'
  WHEN kyc_verified = true THEN 'Verified'
  ELSE COALESCE(NULLIF(verification_status, ''), 'Submitted')
END
WHERE role = 'doctor';

CREATE TABLE IF NOT EXISTS public.doctor_verification_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL,
  source text NOT NULL DEFAULT 'registered',
  previous_status text,
  new_status text NOT NULL,
  reason text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doc_verif_hist_doctor
  ON public.doctor_verification_history (doctor_id, created_at DESC);

ALTER TABLE public.doctor_verification_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "doc_verif_hist_service_only" ON public.doctor_verification_history;
CREATE POLICY "doc_verif_hist_service_only" ON public.doctor_verification_history
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 3. Support Tickets Enhancement
DO $$
BEGIN
  ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_status_check;
  ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_user_role_check;
  ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_priority_check;
EXCEPTION WHEN undefined_table THEN NULL;
END $$;

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS ticket_code text,
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS user_email text,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Other',
  ADD COLUMN IF NOT EXISTS assigned_admin_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS internal_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS replies jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS escalated_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz,
  ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_status_check
    CHECK (status IN ('Open', 'Investigating', 'In Progress', 'Waiting for User', 'Escalated', 'Resolved', 'Closed')),
  ADD CONSTRAINT support_tickets_user_role_check
    CHECK (user_role IN ('doctor', 'patient', 'staff', 'guest')),
  ADD CONSTRAINT support_tickets_priority_check
    CHECK (priority IN ('Low', 'Medium', 'High', 'Critical'));

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_priority
  ON public.support_tickets (status, priority, created_at DESC);

-- 4. Specialties Extensions
ALTER TABLE public.specialties
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS description text DEFAULT '',
  ADD COLUMN IF NOT EXISTS category text DEFAULT 'Women''s Healthcare',
  ADD COLUMN IF NOT EXISTS icon text DEFAULT 'Stethoscope',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text;

-- 5. CMS Clinical Editorial Review Workflow
ALTER TABLE public.cms_articles
  ADD COLUMN IF NOT EXISTS reviewer_name text,
  ADD COLUMN IF NOT EXISTS review_status text DEFAULT 'Approved',
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text,
  ADD COLUMN IF NOT EXISTS revision_history jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 6. Centralized Non-Secret Platform Policies on landing_settings singleton
ALTER TABLE public.landing_settings
  ADD COLUMN IF NOT EXISTS platform_policies jsonb NOT NULL DEFAULT '{
    "supportEmail": "support@healnari.app",
    "supportPhone": "",
    "defaultCurrency": "INR",
    "defaultTimezone": "Asia/Kolkata",
    "rescheduleCutoffHours": 8,
    "refundWindowHours": 24,
    "allowWalkInQueue": true,
    "maintenanceMode": false,
    "featureFlags": {
      "aiHubEnabled": true,
      "videoConsultationsEnabled": true,
      "staffPortalEnabled": true
    }
  }'::jsonb;

-- 7. Controlled Break-Glass Clinical Metadata Access Log & Audit Immutability
CREATE TABLE IF NOT EXISTS public.break_glass_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  admin_email text,
  target_patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  justification text NOT NULL,
  scope text NOT NULL DEFAULT 'clinical_summary_view',
  ticket_reference text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_break_glass_patient
  ON public.break_glass_access_logs (target_patient_id, created_at DESC);

ALTER TABLE public.break_glass_access_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "break_glass_service_only" ON public.break_glass_access_logs;
CREATE POLICY "break_glass_service_only" ON public.break_glass_access_logs
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- Protect admin_audit_logs from ordinary mutation/deletion
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are immutable and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_log_immutable_upd ON public.audit_log;
CREATE TRIGGER trg_audit_log_immutable_upd
  BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DO $$
BEGIN
  IF to_regclass('public.phi_audit_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_phi_audit_logs_immutable_upd ON public.phi_audit_logs;
    CREATE TRIGGER trg_phi_audit_logs_immutable_upd
      BEFORE UPDATE OR DELETE ON public.phi_audit_logs
      FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();
  END IF;
END $$;
