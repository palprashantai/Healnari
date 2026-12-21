-- Close the check-then-insert race in payout requests. The service still
-- performs a friendly pre-check, while this partial unique index is the
-- concurrency-safe invariant when two requests arrive together.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.payouts
    WHERE status = 'Processing'
    GROUP BY doctor_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce one active payout per doctor: duplicate Processing payouts already exist. Reconcile those payout records before applying migration 0094.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS payouts_one_processing_per_doctor_uq
  ON public.payouts (doctor_id)
  WHERE status = 'Processing';
