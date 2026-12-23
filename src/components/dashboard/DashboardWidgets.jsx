import React from 'react';
import { ArrowRight } from 'lucide-react';

const STATUS_BADGE_MAP = {
  Requested: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Approved: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
  Upcoming: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Waiting: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  'In Progress': 'bg-[#EBF1EE] text-[#244C40] border-[#789985]',
  Done: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Paid: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Pending: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Failed: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  Cancelled: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  Active: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
};

export function StatusBadge({ status }) {
  const cls = STATUS_BADGE_MAP[status] || 'bg-[#F6F4EC] text-[#58685F] border-[#E5E9E3]';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>
      {status || 'Unknown'}
    </span>
  );
}

export function WelcomeBanner({ badge, title, subtitle, meta, actions = [] }) {
  return (
    <section className="bg-white rounded-2xl border border-[#E5E9E3] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {badge && (
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]">
              {badge}
            </span>
          )}
          {meta && <span className="text-[11px] font-medium text-[#58685F]">{meta}</span>}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans'] truncate">
          {title}
        </h1>
        {subtitle && <p className="text-xs sm:text-sm text-[#58685F] max-w-2xl">{subtitle}</p>}
      </div>
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2 shrink-0">
          {actions.map((act) => (
            <button
              key={act.label}
              type="button"
              onClick={act.onClick}
              className={
                act.primary
                  ? 'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#244C40] hover:bg-[#1b3a30] text-white text-xs font-semibold transition-colors'
                  : 'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5E9E3] bg-[#F6F4EC]/70 hover:border-[#244C40] text-[#26352F] text-xs font-semibold transition-colors'
              }
            >
              {act.icon && <act.icon className="w-3.5 h-3.5" />}
              <span>{act.label}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function QuickActionGrid({ title = 'Quick Actions', actions = [] }) {
  if (!actions.length) return null;
  return (
    <section className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
      <h2 className="text-sm font-bold text-[#26352F]">{title}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              onClick={a.onClick}
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#E5E9E3] bg-[#F6F4EC]/50 hover:border-[#244C40] hover:bg-[#F6F4EC] text-left transition-colors group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {Icon && (
                  <span className="w-8 h-8 rounded-lg bg-white border border-[#E5E9E3] text-[#244C40] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#26352F] truncate">{a.label}</p>
                  {a.hint && <p className="text-[11px] text-[#58685F] truncate">{a.hint}</p>}
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-[#58685F] group-hover:text-[#244C40] shrink-0" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function TaskChecklistCard({ title = 'Assigned Tasks', tasks = [], emptyText = 'No pending tasks assigned.', onOpenAll }) {
  return (
    <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[#E5E9E3] flex items-center justify-between">
        <h2 className="text-sm font-bold text-[#26352F]">{title}</h2>
        {onOpenAll && (
          <button type="button" onClick={onOpenAll} className="text-xs font-semibold text-[#244C40] hover:underline">
            View All
          </button>
        )}
      </div>
      <div className="divide-y divide-[#E5E9E3]">
        {tasks.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#58685F]">{emptyText}</p>
        ) : (
          tasks.map((t) => (
            <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[#26352F] truncate">{t.title || t.task_title || 'Clinic Task'}</p>
                <p className="text-[11px] text-[#58685F]">
                  {t.due_date ? `Due ${t.due_date}` : 'No due date'} • Priority: {t.priority || 'Medium'}
                </p>
              </div>
              <StatusBadge status={t.status || 'Pending'} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
