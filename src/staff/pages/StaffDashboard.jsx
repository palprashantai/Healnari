import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../context/AuthContext.jsx";
import { apiFetch } from "../../lib/apiClient.js";

const labels = {
  "appointments.view": "View appointments",
  "patients.basic.view": "View basic patient details",
  "billing.view": "View billing",
  "payments.status.view": "View payment status",
};

export default function StaffDashboard() {
  const { user, logout } = useAuth();
  const [active, setActive] = useState(null);
  const {
    data: teams = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["staff-memberships"],
    queryFn: () => apiFetch("/staff/me/memberships"),
  });
  const activeTeam = teams.find((team) => team.doctor_id === active?.doctorId);
  const appointmentsQuery = useQuery({
    queryKey: ["staff-team-appointments", active?.doctorId],
    queryFn: () => apiFetch(`/staff/me/teams/${active.doctorId}/appointments`),
    enabled: active?.view === "appointments",
  });
  const billingQuery = useQuery({
    queryKey: ["staff-team-billing", active?.doctorId],
    queryFn: () => apiFetch(`/staff/me/teams/${active.doctorId}/billing`),
    enabled: active?.view === "billing",
  });

  return (
    <main className="min-h-screen bg-[#F6F4EC] px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#789985]">
              HealNari Clinic Team
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-[#26352F]">
              Welcome, {user?.name || "team member"}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Your active clinic memberships and assigned responsibilities.
            </p>
          </div>
          <button
            onClick={logout}
            className="self-start rounded-xl border border-[#E5E9E3] bg-white px-4 py-2 text-sm font-bold text-[#244C40]"
          >
            Sign out
          </button>
        </header>
        {isLoading ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-slate-500">
            Loading your clinic access…
          </div>
        ) : isError ? (
          <div className="mt-8 rounded-2xl border border-rose-200 bg-white p-6">
            <p className="font-bold text-rose-700">
              Could not load your clinic access.
            </p>
            <button
              onClick={() => refetch()}
              className="mt-3 font-bold text-[#244C40]"
            >
              Retry
            </button>
          </div>
        ) : teams.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[#E5E9E3] bg-white p-8 text-center">
            <i className="fas fa-user-shield text-3xl text-[#789985]" />
            <h2 className="mt-3 font-bold text-[#26352F]">
              No active clinic access
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Ask your clinic owner to send or renew your invitation.
            </p>
          </div>
        ) : (
          <section className="mt-8 grid gap-4 md:grid-cols-2">
            {teams.map((team) => (
              <article
                key={team.id}
                className="rounded-2xl border border-[#E5E9E3] bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#26352F]">
                      {team.doctorName}
                    </h2>
                    <p className="text-sm text-slate-500">
                      {team.doctorSpecialty || "Clinic"} · {team.designation}
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold capitalize text-emerald-700">
                    {team.status}
                  </span>
                </div>
                <div className="mt-5 border-t border-[#E5E9E3] pt-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Assigned responsibilities
                  </p>
                  <ul className="mt-2 space-y-2">
                    {(team.permissions || []).map((permission) => (
                      <li
                        key={permission}
                        className="flex items-center gap-2 text-sm text-[#26352F]"
                      >
                        <i className="fas fa-circle-check text-xs text-[#789985]" />
                        {labels[permission] || permission}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 rounded-xl bg-[#F6F4EC] p-3 text-xs leading-relaxed text-slate-600">
                    Every staff endpoint verifies this clinic membership and
                    assigned role. Your role does not grant prescription
                    approval or access to full clinical records.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(team.permissions || []).includes("appointments.view") && (
                      <button onClick={() => setActive({ doctorId: team.doctor_id, view: "appointments" })} className="rounded-xl bg-[#244C40] px-3 py-2 text-sm font-bold text-white">View appointments</button>
                    )}
                    {(team.permissions || []).includes("billing.view") && (
                      <button onClick={() => setActive({ doctorId: team.doctor_id, view: "billing" })} className="rounded-xl border border-[#C8D9CE] bg-white px-3 py-2 text-sm font-bold text-[#244C40]">View billing</button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}
        {active && activeTeam && (
          <section className="mt-6 rounded-2xl border border-[#E5E9E3] bg-white p-4 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-[#789985]">{activeTeam.doctorName}</p><h2 className="mt-1 text-xl font-bold text-[#26352F]">{active.view === "appointments" ? "Clinic appointments" : "Clinic billing"}</h2></div><button onClick={() => setActive(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600">Close</button></div>
            {active.view === "appointments" && (appointmentsQuery.isLoading ? <p className="text-sm text-slate-500">Loading appointments…</p> : appointmentsQuery.isError ? <button onClick={() => appointmentsQuery.refetch()} className="text-sm font-bold text-rose-700">Could not load appointments. Retry</button> : appointmentsQuery.data.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No appointments found.</p> : <div className="divide-y divide-[#E5E9E3]">{appointmentsQuery.data.map(item => <article key={item.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold text-[#26352F]">{item.patientName}</p><span className="rounded-full bg-[#F6F4EC] px-2.5 py-1 text-xs font-bold text-[#244C40]">{item.status}</span></div><p className="mt-1 text-sm text-slate-600">{item.scheduled_date} · {item.scheduled_time} · {item.type}</p>{item.patientPhone && <a className="mt-1 inline-block text-sm font-semibold text-[#244C40]" href={`tel:${item.patientPhone}`}>{item.patientPhone}</a>}</article>)}</div>)}
            {active.view === "billing" && (billingQuery.isLoading ? <p className="text-sm text-slate-500">Loading billing…</p> : billingQuery.isError ? <button onClick={() => billingQuery.refetch()} className="text-sm font-bold text-rose-700">Could not load billing. Retry</button> : billingQuery.data.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No billing records found.</p> : <div className="divide-y divide-[#E5E9E3]">{billingQuery.data.map(item => <article key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-bold text-[#26352F]">{item.service || item.category || "Clinic service"}</p><p className="text-xs text-slate-500">{new Date(item.created_at).toLocaleDateString()}</p></div><div className="flex items-center gap-3"><span className="font-bold text-[#26352F]">{item.amount}</span><span className="rounded-full bg-[#F6F4EC] px-2.5 py-1 text-xs font-bold text-[#244C40]">{item.status}</span></div></article>)}</div>)}
          </section>
        )}
      </div>
    </main>
  );
}
