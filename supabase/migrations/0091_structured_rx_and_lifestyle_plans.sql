-- =====================================================================
-- 0091_structured_rx_and_lifestyle_plans.sql
-- Backward-compatible normalization for Prescription Management &
-- Independent Personalized Lifestyle / Wellness Plans.
-- =====================================================================

-- 1. Extend existing `public.prescriptions` with optional structured fields
--    (keeps `group_id` and all existing columns intact for backward compat).
ALTER TABLE public.prescriptions
  ADD COLUMN IF NOT EXISTS generic_name TEXT,
  ADD COLUMN IF NOT EXISTS brand_name TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE,
  ADD COLUMN IF NOT EXISTS line_status TEXT NOT NULL DEFAULT 'active'
    CHECK (line_status IN ('active', 'stopped', 'completed')),
  ADD COLUMN IF NOT EXISTS warning_signs TEXT,
  ADD COLUMN IF NOT EXISTS follow_up_date DATE,
  ADD COLUMN IF NOT EXISTS follow_up_reason TEXT;

-- 2. Structured Clinical Assessments (linked to consultation/appointment)
CREATE TABLE IF NOT EXISTS public.clinical_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  chief_complaints TEXT,
  symptoms TEXT[],
  symptom_duration TEXT,
  relevant_history TEXT,
  examination_findings TEXT,
  clinical_assessment TEXT,
  diagnoses JSONB NOT NULL DEFAULT '[]'::jsonb,
  additional_observations TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinical_assessments_patient
  ON public.clinical_assessments (patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_clinical_assessments_appt
  ON public.clinical_assessments (appointment_id);

-- 3. Structured Investigations / Lab Orders linked to a prescription group
CREATE TABLE IF NOT EXISTS public.prescription_investigations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prescription_group_id UUID NOT NULL,
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  test_name TEXT NOT NULL,
  investigation_type TEXT NOT NULL DEFAULT 'lab'
    CHECK (investigation_type IN ('lab', 'diagnostic', 'imaging', 'other')),
  reason TEXT,
  priority TEXT NOT NULL DEFAULT 'routine'
    CHECK (priority IN ('routine', 'urgent', 'stat')),
  instructions TEXT,
  status TEXT NOT NULL DEFAULT 'ordered'
    CHECK (status IN ('ordered', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rx_investigations_group
  ON public.prescription_investigations (prescription_group_id);
CREATE INDEX IF NOT EXISTS idx_rx_investigations_patient
  ON public.prescription_investigations (patient_id, created_at DESC);

-- 4. Independent Lifestyle & Wellness Plans (decoupled from Rx JSON blob)
CREATE TABLE IF NOT EXISTS public.lifestyle_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  prescription_group_id UUID,
  title TEXT NOT NULL,
  condition_template TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'superseded', 'completed', 'cancelled')),
  diet_type TEXT,
  nutrition_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  activity_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  sleep_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  stress_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
  monitoring_requirements TEXT,
  follow_up_date DATE,
  follow_up_notes TEXT,
  doctor_notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  signed_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lifestyle_plans_patient
  ON public.lifestyle_plans (patient_id, status, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_lifestyle_plans_doctor
  ON public.lifestyle_plans (doctor_id, created_at DESC)
  WHERE deleted_at IS NULL;

-- 5. Assignable Daily / Weekly Patient Wellness Goals
CREATE TABLE IF NOT EXISTS public.wellness_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lifestyle_plan_id UUID NOT NULL REFERENCES public.lifestyle_plans(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'habit'
    CHECK (category IN ('nutrition', 'activity', 'sleep', 'stress', 'investigation', 'cycle', 'habit')),
  frequency TEXT NOT NULL DEFAULT 'daily'
    CHECK (frequency IN ('daily', 'weekly', 'once')),
  target_value TEXT,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wellness_goals_patient
  ON public.wellness_goals (patient_id, is_active);

CREATE TABLE IF NOT EXISTS public.wellness_goal_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.wellness_goals(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  completed BOOLEAN NOT NULL DEFAULT false,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (goal_id, log_date)
);

-- 6. Row-Level Security (RLS)
ALTER TABLE public.clinical_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescription_investigations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lifestyle_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wellness_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wellness_goal_logs ENABLE ROW LEVEL SECURITY;

-- Patients read their own records; doctors access their authored records (backend service role enforces care relationship).
CREATE POLICY "patients_read_own_assessments" ON public.clinical_assessments
  FOR SELECT USING (auth.uid() = patient_id OR auth.uid() = doctor_id);
CREATE POLICY "doctors_write_own_assessments" ON public.clinical_assessments
  FOR ALL USING (auth.uid() = doctor_id) WITH CHECK (auth.uid() = doctor_id);

CREATE POLICY "patients_read_own_investigations" ON public.prescription_investigations
  FOR SELECT USING (auth.uid() = patient_id OR auth.uid() = doctor_id);
CREATE POLICY "doctors_write_own_investigations" ON public.prescription_investigations
  FOR ALL USING (auth.uid() = doctor_id) WITH CHECK (auth.uid() = doctor_id);

CREATE POLICY "patients_read_own_lifestyle_plans" ON public.lifestyle_plans
  FOR SELECT USING (auth.uid() = patient_id OR auth.uid() = doctor_id);
CREATE POLICY "doctors_write_own_lifestyle_plans" ON public.lifestyle_plans
  FOR ALL USING (auth.uid() = doctor_id) WITH CHECK (auth.uid() = doctor_id);

CREATE POLICY "patients_read_own_wellness_goals" ON public.wellness_goals
  FOR SELECT USING (auth.uid() = patient_id);
CREATE POLICY "patients_manage_own_goal_logs" ON public.wellness_goal_logs
  FOR ALL USING (auth.uid() = patient_id) WITH CHECK (auth.uid() = patient_id);
