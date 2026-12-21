-- Restore the soft-delete predicate dropped by the later duplicate index.
-- Keep both historical index names valid so every deployment path converges.
DROP INDEX IF EXISTS public.appointments_no_double_booking_idx;
CREATE UNIQUE INDEX appointments_no_double_booking_idx
  ON public.appointments (doctor_id, scheduled_date, scheduled_time)
  WHERE status NOT IN ('Cancelled', 'No Show') AND deleted_at IS NULL;
