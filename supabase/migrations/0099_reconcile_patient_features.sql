-- Reconcile feature tables and cycle baseline storage when older deployment
-- databases did not apply the original dashboard migration or cycle schema.
CREATE TABLE IF NOT EXISTS public.doctor_favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (patient_id, doctor_id)
);
CREATE INDEX IF NOT EXISTS doctor_favorites_patient_idx
  ON public.doctor_favorites (patient_id);
ALTER TABLE public.doctor_favorites ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY doctor_favorites_patient_full ON public.doctor_favorites
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doctor_favorites TO authenticated;

CREATE TABLE IF NOT EXISTS public.appointment_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  preferred_window text NOT NULL,
  status text NOT NULL DEFAULT 'Waiting'
    CHECK (status IN ('Waiting', 'Notified', 'Cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointment_waitlist_doctor_idx
  ON public.appointment_waitlist (doctor_id, status, created_at);
CREATE INDEX IF NOT EXISTS appointment_waitlist_patient_idx
  ON public.appointment_waitlist (patient_id);
ALTER TABLE public.appointment_waitlist ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY appointment_waitlist_patient_full ON public.appointment_waitlist
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY appointment_waitlist_doctor_read ON public.appointment_waitlist
    FOR SELECT USING (doctor_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.appointment_waitlist TO authenticated;

CREATE TABLE IF NOT EXISTS public.cycle_prediction_baselines (
  patient_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_period_start date NOT NULL,
  cycle_length_days smallint NOT NULL CHECK (cycle_length_days BETWEEN 15 AND 90),
  period_duration_days smallint NOT NULL CHECK (period_duration_days BETWEEN 1 AND 15),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cycle_prediction_baselines ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY cycle_prediction_baselines_patient_full
    ON public.cycle_prediction_baselines
    FOR ALL USING (patient_id = auth.uid()) WITH CHECK (patient_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cycle_prediction_baselines TO authenticated;
