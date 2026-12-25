-- Non-destructive safety migration (P0-3): prevent duplicate refund_requests per payment.
-- Run manually after confirming no duplicate payment_id rows exist in production.
-- Check query:
--   SELECT payment_id, count(*) FROM public.refund_requests
--   WHERE payment_id IS NOT NULL GROUP BY payment_id HAVING count(*) > 1;

CREATE UNIQUE INDEX IF NOT EXISTS refund_requests_payment_id_uq
  ON public.refund_requests (payment_id)
  WHERE payment_id IS NOT NULL;
