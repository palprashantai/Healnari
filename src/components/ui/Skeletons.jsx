import React from 'react';

/**
 * HealNari Reusable Skeleton Loader Suite
 * Matches actual layout dimensions on Warm Alabaster (#F6F4EC) & Linen (#E5E9E3)
 * with reduced-motion-safe shimmer animation.
 */

export function Bone({ className = 'h-4 w-full' }) {
  return <div aria-hidden="true" className={`hn-skeleton ${className}`} />;
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Loading dashboard" className="space-y-6 animate-fade-in">
      <span className="sr-only">Loading dashboard content...</span>
      {/* Hero Banner Skeleton */}
      <div className="rounded-2xl bg-white border border-[#E5E9E3] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Bone className="w-14 h-14 rounded-2xl shrink-0" />
          <div className="space-y-2">
            <Bone className="h-5 w-48" />
            <Bone className="h-3.5 w-64 max-w-[60vw]" />
          </div>
        </div>
        <Bone className="h-10 w-36 rounded-xl" />
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
            <div className="flex justify-between items-center">
              <Bone className="w-10 h-10 rounded-xl" />
              <Bone className="w-14 h-5 rounded-full" />
            </div>
            <Bone className="h-7 w-24" />
            <Bone className="h-3.5 w-32" />
          </div>
        ))}
      </div>

      {/* Two-Column Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
            <div className="flex justify-between items-center">
              <Bone className="h-4 w-40" />
              <Bone className="h-6 w-20 rounded-full" />
            </div>
            <Bone className="h-24 w-full rounded-xl" />
            <div className="space-y-2.5">
              <Bone className="h-12 w-full rounded-xl" />
              <Bone className="h-12 w-full rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Loading profile" className="space-y-5 max-w-4xl">
      <span className="sr-only">Loading profile...</span>
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <Bone className="w-20 h-20 rounded-2xl shrink-0" />
        <div className="space-y-2 flex-1 w-full">
          <Bone className="h-6 w-48" />
          <Bone className="h-4 w-64 max-w-[70vw]" />
          <div className="flex gap-2 pt-1">
            <Bone className="h-6 w-24 rounded-full" />
            <Bone className="h-6 w-20 rounded-full" />
          </div>
        </div>
      </div>
      <FormSkeleton fields={6} />
    </div>
  );
}

export function DoctorCardSkeleton({ count = 3 }) {
  return (
    <div role="status" aria-label="Loading doctors" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <span className="sr-only">Loading doctors...</span>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <Bone className="w-14 h-14 rounded-2xl shrink-0" />
            <div className="space-y-2 flex-1">
              <Bone className="h-4 w-3/4" />
              <Bone className="h-3.5 w-1/2" />
            </div>
          </div>
          <div className="flex gap-2">
            <Bone className="h-6 w-20 rounded-full" />
            <Bone className="h-6 w-16 rounded-full" />
          </div>
          <div className="pt-3 border-t border-[#F0EFE9] flex items-center justify-between">
            <Bone className="h-5 w-16" />
            <Bone className="h-9 w-28 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AppointmentSkeleton({ rows = 4 }) {
  return (
    <div role="status" aria-label="Loading appointments" className="space-y-3">
      <span className="sr-only">Loading appointments...</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <Bone className="w-11 h-11 rounded-xl shrink-0" />
            <div className="space-y-2">
              <Bone className="h-4 w-40" />
              <Bone className="h-3 w-52 max-w-[60vw]" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Bone className="h-6 w-20 rounded-full" />
            <Bone className="h-9 w-24 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div role="status" aria-label="Loading table" className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
      <span className="sr-only">Loading table data...</span>
      <div className="h-11 px-4 bg-[#F6F4EC]/70 border-b border-[#E5E9E3] flex items-center gap-4">
        {Array.from({ length: cols }).map((_, c) => (
          <Bone key={c} className="h-3 flex-1" />
        ))}
      </div>
      <div className="divide-y divide-[#F0EFE9]">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="h-14 px-4 flex items-center gap-4">
            {Array.from({ length: cols }).map((_, c) => (
              <Bone key={c} className={`h-3.5 flex-1 ${c === 0 ? 'max-w-[180px]' : ''}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PrescriptionSkeleton() {
  return (
    <div role="status" aria-label="Loading prescription" className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden space-y-5 p-6">
      <span className="sr-only">Loading prescription...</span>
      <div className="flex justify-between items-start pb-4 border-b border-[#E5E9E3]">
        <div className="space-y-2">
          <Bone className="h-5 w-44" />
          <Bone className="h-3.5 w-60 max-w-[60vw]" />
        </div>
        <Bone className="h-6 w-24 rounded-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Bone className="h-20 rounded-xl" />
        <Bone className="h-20 rounded-xl" />
      </div>
      <TableSkeleton rows={3} cols={4} />
    </div>
  );
}

export function LifestylePlanSkeleton() {
  return (
    <div role="status" aria-label="Loading lifestyle plan" className="space-y-4">
      <span className="sr-only">Loading lifestyle plan...</span>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
            <div className="flex items-center gap-3">
              <Bone className="w-9 h-9 rounded-xl shrink-0" />
              <Bone className="h-4 w-36" />
            </div>
            <Bone className="h-3.5 w-full" />
            <Bone className="h-3.5 w-5/6" />
            <Bone className="h-3.5 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div role="status" aria-label="Loading analytics" className="space-y-5">
      <span className="sr-only">Loading analytics...</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-2.5">
            <Bone className="h-3.5 w-24" />
            <Bone className="h-7 w-28" />
            <Bone className="h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
          <Bone className="h-4 w-44" />
          <Bone className="h-64 w-full rounded-xl" />
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
          <Bone className="h-4 w-32" />
          <Bone className="h-64 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function FormSkeleton({ fields = 4 }) {
  return (
    <div role="status" aria-label="Loading form" className="bg-white rounded-2xl border border-[#E5E9E3] p-6 space-y-4">
      <span className="sr-only">Loading form...</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {Array.from({ length: fields }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Bone className="h-3 w-24" />
            <Bone className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="flex justify-end pt-2">
        <Bone className="h-10 w-32 rounded-xl" />
      </div>
    </div>
  );
}

export function SidebarSkeleton() {
  return (
    <div aria-hidden="true" className="w-[248px] h-screen bg-white border-r border-[#E5E9E3] p-4 flex flex-col gap-5 shrink-0">
      <div className="flex items-center gap-2.5 pb-4 border-b border-[#E5E9E3]">
        <Bone className="w-8 h-8 rounded-full" />
        <Bone className="h-5 w-24" />
      </div>
      <div className="space-y-2.5 flex-1">
        {Array.from({ length: 8 }).map((_, i) => (
          <Bone key={i} className="h-9 w-full rounded-xl" />
        ))}
      </div>
      <Bone className="h-12 w-full rounded-xl" />
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading page" className="min-h-screen bg-[#F6F4EC] flex">
      <span className="sr-only">Loading HealNari...</span>
      <div className="hidden md:block">
        <SidebarSkeleton />
      </div>
      <div className="flex-1 flex flex-col min-w-0">
        <div className="h-16 bg-white border-b border-[#E5E9E3] px-6 flex items-center justify-between">
          <Bone className="h-4 w-36" />
          <div className="flex items-center gap-3">
            <Bone className="w-9 h-9 rounded-full" />
            <Bone className="w-9 h-9 rounded-full" />
          </div>
        </div>
        <div className="p-4 sm:p-6">
          <DashboardSkeleton />
        </div>
      </div>
    </div>
  );
}
