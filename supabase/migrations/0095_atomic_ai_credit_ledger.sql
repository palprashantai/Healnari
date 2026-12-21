-- Serialize balance changes and write the immutable ledger entry in the same transaction.
CREATE OR REPLACE FUNCTION public.apply_ai_credit_delta(
  p_user_id UUID,
  p_amount INTEGER,
  p_entry_type TEXT,
  p_feature TEXT DEFAULT NULL,
  p_reference_id TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT '',
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account public.ai_credit_accounts%ROWTYPE;
  v_balance INTEGER;
BEGIN
  IF p_amount = 0 OR p_entry_type NOT IN ('GRANT', 'CONSUME', 'REFUND', 'BONUS', 'ADJUSTMENT', 'EXPIRATION') THEN
    RAISE EXCEPTION 'Invalid AI credit delta';
  END IF;

  INSERT INTO public.ai_credit_accounts (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.ai_credit_accounts
  SET balance = balance + p_amount,
      lifetime_granted = lifetime_granted + CASE WHEN p_amount > 0 THEN p_amount ELSE 0 END,
      lifetime_consumed = lifetime_consumed + CASE WHEN p_amount < 0 THEN -p_amount ELSE 0 END,
      updated_at = now()
  WHERE user_id = p_user_id
    AND balance + p_amount >= 0
  RETURNING * INTO v_account;

  IF NOT FOUND THEN
    SELECT balance INTO v_balance
    FROM public.ai_credit_accounts
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', false, 'balance', COALESCE(v_balance, 0));
  END IF;

  INSERT INTO public.ai_credit_ledger (
    user_id, entry_type, amount, balance_after, feature, reference_id, reason, metadata
  ) VALUES (
    p_user_id, p_entry_type, p_amount, v_account.balance, p_feature,
    p_reference_id, p_reason, COALESCE(p_metadata, '{}'::JSONB)
  );

  RETURN jsonb_build_object('success', true, 'balance', v_account.balance);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_ai_credit_delta(UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_ai_credit_delta(UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, JSONB) TO service_role;
