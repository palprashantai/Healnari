-- Store patient-reported setup values separately from daily observed flow logs.
-- This prevents a prediction setup wizard from fabricating historical period days.
ALTER TABLE public.patient_records
  ADD COLUMN IF NOT EXISTS cycle_baseline_last_period_start date,
  ADD COLUMN IF NOT EXISTS cycle_baseline_length_days smallint,
  ADD COLUMN IF NOT EXISTS cycle_baseline_period_days smallint;

ALTER TABLE public.patient_records
  ADD CONSTRAINT patient_records_cycle_baseline_length_check
    CHECK (cycle_baseline_length_days IS NULL OR cycle_baseline_length_days BETWEEN 15 AND 90),
  ADD CONSTRAINT patient_records_cycle_baseline_period_check
    CHECK (cycle_baseline_period_days IS NULL OR cycle_baseline_period_days BETWEEN 1 AND 15);
