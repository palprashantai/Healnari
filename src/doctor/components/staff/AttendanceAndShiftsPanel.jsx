import React, { useState } from 'react';
import { CalendarCheck, CheckCircle2, Clock, XCircle, AlertTriangle } from 'lucide-react';

const ATTENDANCE_STATUSES = ['Present', 'Half Day', 'Absent', 'On Leave', 'Week Off', 'Holiday'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function calcHours(start, end, breakMins = 30) {
  if (!start || !end || !start.includes(':') || !end.includes(':')) return 7.5;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const mins = Math.max(0, eh * 60 + em - (sh * 60 + sm) - Number(breakMins || 0));
  return Math.round((mins / 60) * 100) / 100;
}

export function AttendanceAndShiftsPanel({
  mode = 'attendance', // 'attendance' | 'shifts'
  staff = [],
  attendanceDate,
  onDateChange,
  attendanceRows = [],
  monthAttendanceRows = [],
  rawLeaves = [],
  onSaveAttendance,
  onBulkPresent,
  onReviewCorrection,
  onUpdateShift,
}) {
  const [drafts, setDrafts] = useState({});
  const attendanceByStaff = new Map(attendanceRows.map((a) => [a.staff_id, a]));
  const pendingCorrections = monthAttendanceRows.filter((a) => a.correction_status === 'Pending');

  if (mode === 'shifts') {
    const today = attendanceDate;
    return (
      <div className="p-4 sm:p-6 space-y-4">
        <div className="bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4 text-xs text-[#26352F]">
          <strong>Staff Shifts &amp; Availability:</strong> Separate from your doctor consultation calendar. Configure working days, shift timings, break duration, weekly off, and view leave overlaps.
        </div>

        {staff.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#58685F]">Add clinic staff first to configure shifts.</p>
        ) : (
          <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white">
            {staff.map((m) => {
              const d = drafts[m.id] || {};
              const start = d.workStartTime ?? m.work_start_time ?? '09:00';
              const end = d.workEndTime ?? m.work_end_time ?? '17:00';
              const brk = d.breakMinutes ?? m.break_minutes ?? 30;
              const days = d.workingDays ?? m.working_days ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
              const off = d.weeklyOffDay ?? m.weekly_off_day ?? 'Sun';
              const conflict = rawLeaves.find(
                (l) => l.staff_id === m.id && l.status === 'Approved' && l.from_date <= today && l.to_date >= today,
              );

              return (
                <div key={m.id} className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[#26352F]">{m.name}</span>
                        <span className="text-xs text-[#58685F]">{m.role}</span>
                        {conflict && (
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FBF2F1] text-[#824B45] border border-[#EED4D0] flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Leave Conflict ({conflict.from_date}–{conflict.to_date})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#58685F]">{m.shift} • Weekly Off: {off} • {calcHours(start, end, brk) * days.length}h/wk</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateShift(m.id, {
                          workStartTime: start,
                          workEndTime: end,
                          breakMinutes: Number(brk),
                          workingDays: days,
                          weeklyOffDay: off,
                          shift: `${start}–${end}`,
                        })
                      }
                      className="btn-primary text-xs h-9 px-3.5"
                    >
                      Save Shift
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[#58685F]">In:</span>
                      <input type="time" value={start} onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], workStartTime: e.target.value } }))} className="border border-[#E5E9E3] rounded-lg px-2 py-1" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[#58685F]">Out:</span>
                      <input type="time" value={end} onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], workEndTime: e.target.value } }))} className="border border-[#E5E9E3] rounded-lg px-2 py-1" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[#58685F]">Break (m):</span>
                      <input type="number" min={0} max={240} value={brk} onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], breakMinutes: e.target.value } }))} className="w-16 border border-[#E5E9E3] rounded-lg px-2 py-1" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[#58685F]">Off:</span>
                      <select value={off} onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], weeklyOffDay: e.target.value } }))} className="border border-[#E5E9E3] rounded-lg px-2 py-1 bg-white">
                        {WEEKDAYS.map((wd) => <option key={wd} value={wd}>{wd}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAYS.map((wd) => {
                      const active = days.includes(wd);
                      return (
                        <button
                          key={wd}
                          type="button"
                          onClick={() => {
                            const next = active ? days.filter((x) => x !== wd) : [...days, wd];
                            if (next.length) setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], workingDays: next } }));
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            active ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-[#FCFBF8] text-[#58685F] border-[#E5E9E3]'
                          }`}
                        >
                          {wd}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-bold text-[#26352F] flex items-center gap-1.5">
            <CalendarCheck className="w-4 h-4 text-[#244C40]" /> Date:
          </label>
          <input type="date" value={attendanceDate} onChange={(e) => onDateChange(e.target.value)} className="crm-input w-auto bg-white" />
        </div>
        <button onClick={onBulkPresent} className="btn-primary text-xs">
          <CheckCircle2 className="w-4 h-4" /> Mark All On-Duty Present
        </button>
      </div>

      {/* Attendance Correction Approval Queue */}
      {pendingCorrections.length > 0 && (
        <div className="border border-[#EAD5B0] bg-[#FBF5EA] rounded-2xl p-4 space-y-3">
          <h4 className="font-bold text-xs uppercase tracking-wider text-[#8F601C] flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> Pending Attendance Corrections ({pendingCorrections.length})
          </h4>
          <div className="space-y-2">
            {pendingCorrections.map((c) => {
              const member = staff.find((s) => s.id === c.staff_id);
              return (
                <div key={c.id} className="bg-white rounded-xl border border-[#E5E9E3] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#26352F]">{member?.name || 'Staff'} • {c.attendance_date}</p>
                    <p className="text-[#58685F]">
                      Requested: <strong>{c.requested_status}</strong> ({c.requested_check_in || '—'}–{c.requested_check_out || '—'})
                    </p>
                    {c.correction_reason && <p className="italic text-[#26352F] mt-0.5">&ldquo;{c.correction_reason}&rdquo;</p>}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => onReviewCorrection(c.id, 'Rejected')} className="btn-danger text-xs h-8 px-3">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button onClick={() => onReviewCorrection(c.id, 'Approved')} className="btn-primary text-xs h-8 px-3">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Daily Attendance List */}
      {staff.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#58685F]">Add staff first to manage daily attendance.</p>
      ) : (
        <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white">
          {staff.map((m) => {
            const rec = attendanceByStaff.get(m.id);
            const draft = drafts[m.id] || {};
            const currentStatus = draft.status ?? rec?.status ?? '';
            const checkIn = draft.checkInTime ?? rec?.check_in_time ?? m.work_start_time ?? '09:00';
            const checkOut = draft.checkOutTime ?? rec?.check_out_time ?? m.work_end_time ?? '17:00';
            const liveHours = currentStatus === 'Present' ? calcHours(checkIn, checkOut, m.break_minutes ?? 30) : currentStatus === 'Half Day' ? 4 : Number(rec?.hours_worked || 0);

            return (
              <div key={m.id} className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#26352F]">{m.name}</span>
                    <span className="text-xs text-[#58685F]">({m.role})</span>
                    {rec && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">
                        {rec.status} • {rec.hours_worked}h
                      </span>
                    )}
                    {rec?.is_late && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FBF5EA] text-[#8F601C]">
                        Late {rec.late_minutes}m
                      </span>
                    )}
                    {rec?.is_early_departure && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FBF2F1] text-[#824B45]">
                        Early Out
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#58685F] mt-0.5">Scheduled: {m.work_start_time || '09:00'}–{m.work_end_time || '17:00'} (Break {m.break_minutes ?? 30}m)</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1">
                    {ATTENDANCE_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], status: st } }));
                          onSaveAttendance(m, st, checkIn, checkOut);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                          currentStatus === st ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-[#FCFBF8] text-[#58685F] border-[#E5E9E3]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input type="time" value={checkIn} onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], checkInTime: e.target.value } }))} className="border border-[#E5E9E3] rounded-lg px-2 py-1 text-xs" />
                    <span className="text-xs text-[#58685F]">–</span>
                    <input type="time" value={checkOut} onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], checkOutTime: e.target.value } }))} className="border border-[#E5E9E3] rounded-lg px-2 py-1 text-xs" />
                    <span className="text-xs font-bold text-[#244C40] min-w-[40px] text-right">{liveHours}h</span>
                    <button onClick={() => onSaveAttendance(m, currentStatus || 'Present', checkIn, checkOut)} className="btn-secondary text-xs h-8 px-2.5">Save</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
