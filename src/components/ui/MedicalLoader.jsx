import React from 'react';
import { Stethoscope, Heart, HeartPulse } from 'lucide-react';

const MEDICAL_ICONS = [Stethoscope, Heart, HeartPulse];

/**
 * Medical-care themed page loader — shows a rotating caduceus / heartbeat /
 * stethoscope icon with a soft shimmer pulse. Designed to match HealNari's
 * calm clinical palette (#244C40 forest, #F6F4EC warm alabaster).
 * Use for full-page or section-level loading states.
 */
export function MedicalLoader({ className = '', message = 'Loading…', iconIndex = 0 }) {
  const Icon = MEDICAL_ICONS[iconIndex % MEDICAL_ICONS.length];
  return (
    <div
      role="status"
      aria-label={message}
      className={`flex flex-col items-center justify-center gap-3 text-[#244C40] ${className}`}
    >
      <div className="relative w-16 h-16 shrink-0 animate-pulse">
        <Icon className="w-full h-full text-[#244C40] animate-spin" strokeWidth={2} />
        <div className="absolute inset-0 border-2 border-[#244C40]/20 rounded-full animate-ping" />
      </div>
      <p className="text-sm font-medium text-[#58685F]">{message}</p>
      <style>{`
        @keyframes hn-ping-slow {
          75%, 100% { transform: scale(2); opacity: 0; }
        }
        .animate-ping-slow { animation: hn-ping-slow 2s cubic-bezier(0, 0, 0.2, 1) infinite; }
      `}</style>
    </div>
  );
}

/**
 * Compact inline medical loader for buttons, form actions, and list items.
 */
export function MedicalInlineLoader({ className = 'w-4 h-4', strokeWidth = 1.5 }) {
  const Icon = MEDICAL_ICONS[0]; // Caduceus
  return (
    <Icon
      className={`w-4 h-4 animate-spin shrink-0 text-[#244C40] ${className}`}
      strokeWidth={strokeWidth}
    />
  );
}

/**
 * Body-only page skeleton — no sidebar, so the sidebar stays visible and
 * stable across navigation while only the content area shimmers.
 */
export function BodyPageSkeleton({ className = '' }) {
  return (
    <div
      role="status"
      aria-label="Loading page content"
      className={`min-h-screen bg-[#F6F4EC] flex flex-col ${className}`}
    >
      <header className="h-16 bg-white border-b border-[#E5E9E3] px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#E5E9E3] animate-pulse" />
          <div className="w-20 h-5 bg-[#E5E9E3] rounded animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-full bg-[#E5E9E3] animate-pulse" />
          <div className="w-9 h-9 rounded-full bg-[#E5E9E3] animate-pulse" />
        </div>
      </header>
      <main className="flex-1 p-4 sm:p-6 overflow-y-auto min-w-0">
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-6 sm:p-7 animate-pulse">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#E5E9E3] shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-48 bg-[#E5E9E3] rounded animate-pulse" />
                <div className="h-3.5 w-64 max-w-[60vw] bg-[#E5E9E3] rounded animate-pulse" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3 animate-pulse">
                <div className="flex justify-between items-center">
                  <div className="w-10 h-10 rounded-xl bg-[#E5E9E3]" />
                  <div className="w-14 h-5 rounded-full bg-[#E5E9E3]" />
                </div>
                <div className="h-7 w-24 bg-[#E5E9E3] rounded animate-pulse" />
                <div className="h-3.5 w-32 bg-[#E5E9E3] rounded animate-pulse" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
