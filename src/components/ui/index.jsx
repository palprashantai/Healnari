import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * HealNari Shared UI Primitives
 * Built strictly on the Premium Clinical — Calm & Care design system.
 */

const BUTTON_VARIANTS = {
  primary: 'bg-[#244C40] text-white hover:bg-[#1B3B31] border border-transparent shadow-sm',
  secondary: 'bg-white text-[#26352F] border border-[#E5E9E3] hover:bg-[#F6F4EC] hover:border-[#C8D9CE]',
  outline: 'bg-transparent text-[#244C40] border border-[#244C40] hover:bg-[#EBF1EE]',
  accent: 'bg-[#FBF2F1] text-[#824B45] border border-[#EED4D0] hover:bg-[#F6E4E1]',
  danger: 'bg-[#FBF0F0] text-[#9E3A38] border border-[#ECCACA] hover:bg-[#F6E0E0]',
  ghost: 'bg-transparent text-[#58685F] border border-transparent hover:bg-[#F0EFE9] hover:text-[#26352F]',
};

const BUTTON_SIZES = {
  sm: 'min-h-9 sm:min-h-0 sm:h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'min-h-11 sm:min-h-0 sm:h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-11 px-5 text-sm rounded-xl gap-2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#244C40]/35 cursor-pointer ${BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary} ${BUTTON_SIZES[size] || BUTTON_SIZES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

export function Card({ children, className = '', padding = 'p-5', hover = false, ...props }) {
  return (
    <div
      className={`bg-white rounded-2xl border border-[#E5E9E3] shadow-card ${
        hover ? 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover hover:border-[#C8D9CE]' : ''
      } ${padding} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

const BADGE_VARIANTS = {
  neutral: 'bg-[#F0EFE9] text-[#58685F] border-[#E5E9E3]',
  primary: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
  accent: 'bg-[#FBF2F1] text-[#824B45] border-[#EED4D0]',
  success: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  warning: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  danger: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
};

export function Badge({ children, variant = 'neutral', className = '', ...props }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 h-6 rounded-full border text-[11.5px] font-semibold tracking-wide whitespace-nowrap ${BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}

export function FormField({ label, error, hint, required = false, id, children, className = '' }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-[#26352F]">
          {label}
          {required && <span className="text-[#B94A48] ml-0.5">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p role="alert" className="text-xs font-medium text-[#9E3A38]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[#58685F]">{hint}</p>
      ) : null}
    </div>
  );
}

const fieldBase =
  'w-full bg-white border border-[#E5E9E3] rounded-xl text-base sm:text-sm text-[#26352F] placeholder:text-[#718078] transition-colors focus:outline-none focus:border-[#244C40] focus:ring-2 focus:ring-[#244C40]/15 disabled:opacity-55 disabled:bg-[#F6F4EC]';

export function Input({ className = '', error, ...props }) {
  return (
    <input
      className={`min-h-11 sm:min-h-0 sm:h-10 px-3.5 ${fieldBase} ${error ? 'border-[#B94A48] focus:border-[#B94A48] focus:ring-[#B94A48]/15' : ''} ${className}`}
      aria-invalid={error ? 'true' : undefined}
      {...props}
    />
  );
}

export function Textarea({ className = '', rows = 3, error, ...props }) {
  return (
    <textarea
      rows={rows}
      className={`px-3.5 py-2.5 resize-y ${fieldBase} ${error ? 'border-[#B94A48] focus:border-[#B94A48] focus:ring-[#B94A48]/15' : ''} ${className}`}
      aria-invalid={error ? 'true' : undefined}
      {...props}
    />
  );
}

export function Select({ className = '', children, error, ...props }) {
  return (
    <select
      className={`min-h-11 sm:min-h-0 sm:h-10 px-3.5 ${fieldBase} ${error ? 'border-[#B94A48] focus:border-[#B94A48] focus:ring-[#B94A48]/15' : ''} ${className}`}
      aria-invalid={error ? 'true' : undefined}
      {...props}
    >
      {children}
    </select>
  );
}

export function Skeleton({ className = 'h-4 w-full' }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-[#E5E9E3]/70 ${className}`}
    />
  );
}

export function SectionHeader({ title, subtitle, action, className = '' }) {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <h2 className="font-display text-lg font-bold text-[#26352F] tracking-tight truncate">
          {title}
        </h2>
        {subtitle && <p className="text-xs text-[#58685F] mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export {
  Bone,
  DashboardSkeleton,
  ProfileSkeleton,
  DoctorCardSkeleton,
  AppointmentSkeleton,
  TableSkeleton,
  PrescriptionSkeleton,
  LifestylePlanSkeleton,
  AnalyticsSkeleton,
  FormSkeleton,
  SidebarSkeleton,
  PageSkeleton,
} from './Skeletons.jsx';
export { MedicalLoader, MedicalInlineLoader, BodyPageSkeleton } from './MedicalLoader.jsx';
