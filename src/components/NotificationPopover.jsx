import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders the notification panel in a document.body portal so it is never
 * clipped or trapped behind header stacking contexts (e.g. backdrop-blur-md)
 * or mobile bottom navigation docks.
 *
 * - Mobile (< 640px): viewport-fixed sheet with safe margins and dim backdrop.
 * - Desktop (>= 640px): anchored directly beneath the notification bell button.
 */
export function NotificationPopover({
  isOpen,
  onClose,
  anchorRef,
  id,
  ariaLabel = 'Notifications',
  className = '',
  children,
}) {
  const panelRef = useRef(null);
  const [desktopPos, setDesktopPos] = useState({ top: 72, right: 16 });
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : false
  );

  useLayoutEffect(() => {
    if (!isOpen) return undefined;

    const updatePosition = () => {
      const desktop = window.innerWidth >= 640;
      setIsDesktop(desktop);
      if (desktop && anchorRef?.current) {
        const rect = anchorRef.current.getBoundingClientRect();
        setDesktopPos({
          top: Math.round(rect.bottom + 8),
          right: Math.max(12, Math.round(window.innerWidth - rect.right)),
        });
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, anchorRef]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event) => {
      if (
        panelRef.current?.contains(event.target) ||
        anchorRef?.current?.contains(event.target)
      ) {
        return;
      }
      onClose?.();
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, anchorRef]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-[80] bg-slate-900/25 backdrop-blur-[1px] sm:bg-transparent sm:backdrop-blur-none"
      />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-label={ariaLabel}
        style={isDesktop ? { top: `${desktopPos.top}px`, right: `${desktopPos.right}px` } : undefined}
        className={`fixed z-[90] flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_rgba(22,46,39,0.22)] inset-x-3 top-[calc(4.5rem+env(safe-area-inset-top,0px))] max-h-[calc(100dvh-6rem-env(safe-area-inset-top,0px))] sm:inset-x-auto sm:w-[21rem] sm:max-w-[calc(100vw-1.5rem)] sm:max-h-[min(32rem,calc(100dvh-6rem))] animate-fade-in ${className}`}
      >
        {children}
      </div>
    </>,
    document.body
  );
}
