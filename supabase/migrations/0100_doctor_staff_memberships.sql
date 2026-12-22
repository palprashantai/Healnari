-- Doctor-owned clinic staff memberships. Existing staff_members remain the
-- doctor's clinic roster and are not converted into login accounts.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('doctor', 'patient', 'admin', 'staff'));

ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS email text;
CREATE UNIQUE INDEX IF NOT EXISTS staff_members_doctor_email_uq
  ON public.staff_members (doctor_id, lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.doctor_staff_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  staff_email text NOT NULL,
  designation text NOT NULL,
  role_key text NOT NULL CHECK (role_key IN ('receptionist', 'clinic_assistant', 'nurse', 'billing')),
  permissions text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'revoked')),
  joined_on date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doctor_staff_memberships_doctor_user_uq UNIQUE (doctor_id, staff_user_id),
  CONSTRAINT doctor_staff_memberships_no_self CHECK (doctor_id <> staff_user_id)
);

CREATE INDEX IF NOT EXISTS doctor_staff_memberships_doctor_status_idx
  ON public.doctor_staff_memberships (doctor_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS doctor_staff_memberships_user_status_idx
  ON public.doctor_staff_memberships (staff_user_id, status);

CREATE TABLE IF NOT EXISTS public.doctor_staff_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  phone text,
  designation text NOT NULL,
  role_key text NOT NULL CHECK (role_key IN ('receptionist', 'clinic_assistant', 'nurse', 'billing')),
  permissions text[] NOT NULL DEFAULT '{}',
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at timestamptz NOT NULL,
  invited_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  accepted_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS doctor_staff_one_pending_invite_per_email_idx
  ON public.doctor_staff_invitations (doctor_id, lower(email)) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS doctor_staff_invitations_doctor_status_idx
  ON public.doctor_staff_invitations (doctor_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.doctor_staff_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  membership_id uuid REFERENCES public.doctor_staff_memberships(id) ON DELETE SET NULL,
  invitation_id uuid REFERENCES public.doctor_staff_invitations(id) ON DELETE SET NULL,
  action text NOT NULL,
  safe_details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS doctor_staff_activity_doctor_created_idx
  ON public.doctor_staff_activity (doctor_id, created_at DESC);

ALTER TABLE public.doctor_staff_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_staff_activity ENABLE ROW LEVEL SECURITY;

CREATE POLICY doctor_staff_memberships_service_only ON public.doctor_staff_memberships
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY doctor_staff_invitations_service_only ON public.doctor_staff_invitations
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY doctor_staff_activity_service_only ON public.doctor_staff_activity
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.accept_doctor_staff_invitation(
  p_token_hash text,
  p_staff_user_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_invitation public.doctor_staff_invitations%ROWTYPE;
  v_membership_id uuid;
  v_email text;
  v_role text;
BEGIN
  SELECT email, role INTO v_email, v_role FROM public.profiles WHERE id = p_staff_user_id;
  IF v_role <> 'staff' OR v_email IS NULL THEN
    RAISE EXCEPTION 'staff account is not valid';
  END IF;

  SELECT * INTO v_invitation
  FROM public.doctor_staff_invitations
  WHERE token_hash = p_token_hash AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation is invalid or no longer available'; END IF;
  IF v_invitation.expires_at <= now() THEN
    UPDATE public.doctor_staff_invitations SET status = 'expired' WHERE id = v_invitation.id;
    RAISE EXCEPTION 'invitation has expired';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles doctor
    WHERE doctor.id = v_invitation.doctor_id
      AND doctor.role = 'doctor'
      AND doctor.kyc_verified = true
      AND coalesce(doctor.status, 'Active') = 'Active'
  ) THEN
    RAISE EXCEPTION 'clinic owner is not currently eligible';
  END IF;
  IF lower(v_invitation.email) <> lower(v_email) THEN
    RAISE EXCEPTION 'signed-in email does not match invitation';
  END IF;

  INSERT INTO public.doctor_staff_memberships (
    doctor_id, staff_user_id, staff_email, designation, role_key, permissions
  ) VALUES (
    v_invitation.doctor_id, p_staff_user_id, lower(v_invitation.email),
    v_invitation.designation, v_invitation.role_key, v_invitation.permissions
  )
  ON CONFLICT (doctor_id, staff_user_id) DO UPDATE SET
    status = 'active', staff_email = EXCLUDED.staff_email,
    designation = EXCLUDED.designation, role_key = EXCLUDED.role_key,
    permissions = EXCLUDED.permissions, updated_at = now()
  RETURNING id INTO v_membership_id;

  INSERT INTO public.staff_members (doctor_id, name, email, role, shift, phone, status)
  VALUES (
    v_invitation.doctor_id, v_invitation.full_name, lower(v_invitation.email),
    v_invitation.designation, 'Not assigned', v_invitation.phone, 'On Duty'
  )
  ON CONFLICT (doctor_id, (lower(email))) WHERE email IS NOT NULL DO UPDATE SET
    name = EXCLUDED.name, role = EXCLUDED.role, phone = EXCLUDED.phone,
    status = 'On Duty', updated_at = now();

  UPDATE public.doctor_staff_invitations
  SET status = 'accepted', accepted_user_id = p_staff_user_id, accepted_at = now()
  WHERE id = v_invitation.id;

  INSERT INTO public.doctor_staff_activity (doctor_id, actor_user_id, membership_id, invitation_id, action)
  VALUES (v_invitation.doctor_id, p_staff_user_id, v_membership_id, v_invitation.id, 'invitation_accepted');
  RETURN v_membership_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.deactivate_doctor_staff_roster_entry(
  p_doctor_id uuid,
  p_roster_staff_id uuid,
  p_actor_user_id uuid
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_staff public.staff_members%ROWTYPE;
  v_membership_id uuid;
  v_revoked integer := 0;
BEGIN
  SELECT * INTO v_staff
  FROM public.staff_members
  WHERE id = p_roster_staff_id AND doctor_id = p_doctor_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'staff roster entry not found'; END IF;

  UPDATE public.staff_members SET status = 'Off Duty' WHERE id = v_staff.id;
  IF v_staff.email IS NOT NULL THEN
    FOR v_membership_id IN
      UPDATE public.doctor_staff_memberships
      SET status = 'revoked', updated_at = now()
      WHERE doctor_id = p_doctor_id
        AND lower(staff_email) = lower(v_staff.email)
        AND status = 'active'
      RETURNING id
    LOOP
      v_revoked := v_revoked + 1;
      INSERT INTO public.doctor_staff_activity (doctor_id, actor_user_id, membership_id, action)
      VALUES (p_doctor_id, p_actor_user_id, v_membership_id, 'membership_revoked');
    END LOOP;
  END IF;
  INSERT INTO public.doctor_staff_activity (doctor_id, actor_user_id, action, safe_details)
  VALUES (p_doctor_id, p_actor_user_id, 'roster_member_deactivated', jsonb_build_object('staffId', v_staff.id));
  RETURN v_revoked;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_doctor_staff_invitation(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_doctor_staff_invitation(text, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.deactivate_doctor_staff_roster_entry(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_doctor_staff_roster_entry(uuid, uuid, uuid) TO service_role;

-- Rollback notes: drop the two functions and three new tables, the email column and
-- its index, then restore profiles role constraint to ('doctor','patient','admin').
-- No existing rows are deleted or rewritten by this migration.
