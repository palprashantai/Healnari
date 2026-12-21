-- Keep consultation notes attached to the visit that produced them.
-- Nullable for historical and general chart notes that predate this link.
ALTER TABLE public.clinical_notes
  ADD COLUMN IF NOT EXISTS appointment_id UUID
  REFERENCES public.appointments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS clinical_notes_appointment_created_idx
  ON public.clinical_notes (appointment_id, created_at DESC)
  WHERE appointment_id IS NOT NULL;
