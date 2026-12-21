import React from 'react';

/**
 * Standardized Empty / Error State component for BI Dashboards & Tables
 */
export function DashboardEmptyState({
  icon = 'fa-chart-pie',
  title = 'No Data Available',
  description = 'There are no records matching your current filter selection.',
  actionLabel,
  onAction,
  isError = false,
  className = '',
}) {
  return (
    <div className={`flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-2xl border border-dashed ${
      isError ? 'border-[#ECCACA] bg-[#FBF0F0]/60' : 'border-[#E5E9E3] bg-[#FCFBF8]'
    } ${className}`}>
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-lg mb-3 ${
        isError ? 'bg-[#F6E0E0] text-[#9E3A38]' : 'bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]'
      }`}>
        <i className={`fas ${icon}`}></i>
      </div>

      <h3 className={`text-base font-bold mb-1 ${isError ? 'text-[#7D2C2B]' : 'text-[#26352F]'}`}>
        {title}
      </h3>

      <p className="text-xs text-[#58685F] max-w-sm leading-relaxed mb-4">
        {description}
      </p>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={`font-extrabold px-4 py-2 rounded-xl text-xs transition-all shadow-sm active:scale-95 flex items-center gap-2 ${
            isError
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-700'
          }`}
        >
          <i className="fas fa-rotate-left text-[10px]"></i>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export default DashboardEmptyState;
