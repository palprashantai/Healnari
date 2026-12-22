import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { apiFetch } from '../../lib/apiClient.js';

export default function StaffInvitation() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const { user, signIn, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [inviteInfo, setInviteInfo] = useState(null);
  const [verifying, setVerifying] = useState(Boolean(token));
  const [verifyError, setVerifyError] = useState('');

  useEffect(() => {
    if (!token) {
      setVerifying(false);
      return;
    }
    setVerifying(true);
    setVerifyError('');
    apiFetch(`/staff/invitations/verify?token=${encodeURIComponent(token)}`, {
      skipAuth: true,
    })
      .then((data) => setInviteInfo(data))
      .catch((err) =>
        setVerifyError(err?.message || 'This invitation link could not be verified.'),
      )
      .finally(() => setVerifying(false));
  }, [token]);

  const accept = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (user) {
        await apiFetch('/staff/invitations/accept-existing', {
          method: 'POST',
          body: { token },
        });
        navigate('/staff-dashboard', { replace: true });
        return;
      }
      if (password.length < 8) {
        throw new Error('Use a password with at least 8 characters.');
      }
      if (password !== confirmPassword) {
        throw new Error('The passwords do not match.');
      }
      const result = await apiFetch('/staff/invitations/accept', {
        method: 'POST',
        skipAuth: true,
        body: { token, password },
      });
      await signIn(result.email, password);
      navigate('/staff-dashboard', { replace: true });
    } catch (err) {
      setError(
        err.message ||
          'Unable to accept this invitation. Ask the doctor to send a new one.',
      );
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <main className="min-h-screen bg-[#F6F4EC] p-6 grid place-items-center">
        <section className="max-w-md w-full rounded-3xl border border-[#E5E9E3] bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#26352F] font-display">
            Invitation link is incomplete
          </h1>
          <p className="mt-2 text-sm text-[#58685F]">
            Ask your clinic doctor to resend your staff invitation email.
          </p>
          <Link to="/" className="btn-primary mt-5 inline-flex">
            Go to HealNari
          </Link>
        </section>
      </main>
    );
  }

  const isExpiredOrRevoked =
    inviteInfo && inviteInfo.status !== 'pending';

  return (
    <main className="min-h-screen bg-[#F6F4EC] px-4 py-10 grid place-items-center">
      <section className="w-full max-w-md rounded-3xl border border-[#E5E9E3] bg-white p-6 sm:p-8 shadow-sm">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#789985]">
          HealNari Clinic Team
        </p>
        <h1 className="mt-2 text-2xl font-extrabold text-[#26352F] font-display">
          Accept your clinic invitation
        </h1>

        {verifying ? (
          <p className="mt-4 text-sm text-[#58685F]">Verifying invitation security token…</p>
        ) : verifyError ? (
          <div className="mt-4 rounded-xl border border-[#ECCACA] bg-[#FBF0F0] p-4 text-sm text-[#9E3A38]">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" /> Invalid Invitation
            </p>
            <p className="mt-1 text-xs">{verifyError}</p>
            <Link to="/" className="btn-secondary mt-3 text-xs">Return to HealNari</Link>
          </div>
        ) : isExpiredOrRevoked ? (
          <div className="mt-4 rounded-xl border border-[#EAD5B0] bg-[#FBF5EA] p-4 text-sm text-[#8F601C]">
            <p className="font-bold flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> Invitation {inviteInfo.status}
            </p>
            <p className="mt-1 text-xs">
              This invitation for <strong>{inviteInfo.email}</strong> is {inviteInfo.status}. Ask {inviteInfo.doctorName} to resend a fresh link.
            </p>
          </div>
        ) : (
          <>
            {inviteInfo && (
              <div className="mt-4 rounded-2xl bg-[#F6F4EC] border border-[#E5E9E3] p-4 space-y-1.5 text-xs">
                <p className="text-[#58685F]">
                  Invited by <strong className="text-[#26352F]">{inviteInfo.doctorName}</strong>
                  {inviteInfo.doctorSpecialty ? ` (${inviteInfo.doctorSpecialty})` : ''}
                </p>
                <p className="text-[#58685F]">
                  Account Email: <strong className="text-[#244C40]">{inviteInfo.email}</strong>
                </p>
                <p className="text-[#58685F]">
                  Assigned Role: <strong className="text-[#26352F]">{inviteInfo.designation} ({inviteInfo.roleName})</strong>
                </p>
                <p className="text-[#2E7D5B] font-semibold flex items-center gap-1 pt-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Email verified via secure token • Expires {new Date(inviteInfo.expiresAt).toLocaleDateString('en-IN')}
                </p>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-[#ECCACA] bg-[#FBF0F0] p-3 text-sm text-[#9E3A38]"
              >
                {error}
              </div>
            )}

            <form onSubmit={accept} className="mt-5 space-y-4">
              {!user && (
                <>
                  <label className="block text-xs font-bold text-[#26352F]">
                    Create your personal password (min. 8 characters)
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="crm-input mt-1.5"
                    />
                  </label>
                  <label className="block text-xs font-bold text-[#26352F]">
                    Confirm password
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="crm-input mt-1.5"
                    />
                  </label>
                </>
              )}
              <button
                disabled={busy || (user && user.role !== 'staff')}
                className="btn-primary w-full h-11"
              >
                {busy
                  ? 'Activating your account…'
                  : user
                    ? 'Accept Invitation & Join Clinic'
                    : 'Create Account & Join Clinic'}
              </button>
            </form>

            {user && user.role !== 'staff' && (
              <div className="mt-4 rounded-xl bg-[#FBF5EA] border border-[#EAD5B0] p-3 text-xs text-[#8F601C] space-y-2">
                <p>You are signed in as <strong>{user.email}</strong> ({user.role}). Sign out to accept this staff invitation cleanly.</p>
                <button type="button" onClick={logout} className="btn-secondary text-xs h-8 px-3">Sign out</button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
