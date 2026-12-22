import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from '../../lib/apiClient.js';

export default function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const recoveryToken = useMemo(() => {
    const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(location.search);
    return (
      hashParams.get('access_token') ||
      searchParams.get('access_token') ||
      searchParams.get('token') ||
      ''
    );
  }, [location.hash, location.search]);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!recoveryToken) {
      setError('This reset link is missing a valid recovery token. Please request a new password reset email.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        skipAuth: true,
        body: {
          accessToken: recoveryToken,
          newPassword: password,
        },
      });
      setDone(true);
    } catch (err) {
      setError(err?.message || 'Could not reset your password. The link may have expired.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <img
            src="/brand/healnari-logo-v2.png"
            alt="HealNari"
            className="w-32 mx-auto rounded-xl border border-slate-100"
          />
          <h1 className="text-xl font-black text-slate-900">Reset your password</h1>
          <p className="text-xs text-slate-500">
            Choose a new password for your HealNari account.
          </p>
        </div>

        {done ? (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
              Your password has been updated. You can now sign in with your new password.
            </div>
            <button
              type="button"
              onClick={() => navigate('/?auth=login', { replace: true })}
              className="w-full py-2.5 px-4 rounded-xl bg-aubergine-700 hover:bg-aubergine-800 text-white font-bold text-sm transition-colors"
            >
              Go to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!recoveryToken && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                No recovery token was found in this URL. Please open the exact link sent to your email or request a new reset link.
              </div>
            )}
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {error}
              </div>
            )}
            <div>
              <label htmlFor="reset-password" className="block text-xs font-bold text-slate-700 mb-1">
                New Password
              </label>
              <input
                id="reset-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-aubergine-600 focus:outline-none text-sm"
              />
            </div>
            <div>
              <label htmlFor="reset-password-confirm" className="block text-xs font-bold text-slate-700 mb-1">
                Confirm New Password
              </label>
              <input
                id="reset-password-confirm"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-aubergine-600 focus:outline-none text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !recoveryToken}
              className="w-full py-2.5 px-4 rounded-xl bg-aubergine-700 hover:bg-aubergine-800 disabled:opacity-50 text-white font-bold text-sm transition-colors"
            >
              {submitting ? 'Updating Password...' : 'Update Password'}
            </button>
            <p className="text-center text-xs text-slate-500">
              <Link to="/?auth=login" className="font-semibold text-aubergine-700 hover:underline">
                Back to Sign In
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
