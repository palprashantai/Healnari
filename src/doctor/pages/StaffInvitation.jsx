import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { apiFetch } from "../../lib/apiClient.js";

export default function StaffInvitation() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const navigate = useNavigate();
  const { user, signIn } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const accept = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (user) {
        await apiFetch("/staff/invitations/accept-existing", {
          method: "POST",
          body: { token },
        });
        navigate("/staff-dashboard", { replace: true });
        return;
      }
      if (password.length < 8)
        throw new Error("Use a password with at least 8 characters.");
      if (password !== confirmPassword)
        throw new Error("The passwords do not match.");
      const result = await apiFetch("/staff/invitations/accept", {
        method: "POST",
        skipAuth: true,
        body: { token, password },
      });
      await signIn(result.email, password);
      navigate("/staff-dashboard", { replace: true });
    } catch (err) {
      setError(
        err.message ||
          "Unable to accept this invitation. Ask the doctor to send a new one.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!token)
    return (
      <main className="min-h-screen bg-[#F6F4EC] p-6 grid place-items-center">
        <section className="max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-[#26352F]">
            Invitation link is incomplete
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Ask the clinic to send you a new invitation.
          </p>
          <Link to="/" className="mt-5 inline-block font-bold text-[#244C40]">
            Go to HealNari
          </Link>
        </section>
      </main>
    );

  return (
    <main className="min-h-screen bg-[#F6F4EC] px-4 py-10 grid place-items-center">
      <section className="w-full max-w-md rounded-3xl border border-[#E5E9E3] bg-white p-6 sm:p-8 shadow-sm">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF1ED] text-[#244C40]">
          <i className="fas fa-user-nurse text-xl" />
        </div>
        <p className="text-xs font-bold uppercase tracking-[.15em] text-[#789985]">
          HealNari Clinic Team
        </p>
        <h1 className="mt-2 text-2xl font-extrabold text-[#26352F]">
          Accept your invitation
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Set up your staff account to join the clinic team. Invitations expire
          after 7 days.
        </p>
        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
          >
            {error}
          </div>
        )}
        <form onSubmit={accept} className="mt-6 space-y-4">
          {!user && (
            <>
              <label className="block text-sm font-semibold text-[#26352F]">
                Create password
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3"
                />
              </label>
              <label className="block text-sm font-semibold text-[#26352F]">
                Confirm password
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-3"
                />
              </label>
            </>
          )}
          <button
            disabled={busy}
            className="w-full rounded-xl bg-[#244C40] px-4 py-3 font-bold text-white disabled:opacity-60"
          >
            {busy
              ? "Setting up your account…"
              : user
                ? "Accept invitation"
                : "Create account and join"}
          </button>
        </form>
        {user && user.role !== "staff" && (
          <p className="mt-4 text-xs text-amber-700">
            You are signed in with another HealNari account. Sign out and use
            the invited staff email.
          </p>
        )}
      </section>
    </main>
  );
}
