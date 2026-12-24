import React, { useEffect, useState, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import {
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  X,
  HelpCircle,
} from 'lucide-react';
import { HealNariLogoMark } from './HealNariLogo.jsx';

/**
 * Reusable Premium Clinical — Calm & Care Sidebar
 * Features:
 * - Light crisp surface (#FFFFFF) with soft linen right border (#E5E9E3)
 * - Expanded (248px) & Collapsed (68px) desktop modes with smooth width transition
 * - Precision-anchored floating tooltips on hover/focus in collapsed mode
 * - Grouped navigation sections with consistent Lucide icons
 * - Active state: soft forest wash (#EBF1EE), #244C40 icon/text, 3px left bar
 * - Mobile slide-in drawer with backdrop, Escape-to-close & body scroll lock
 * - Profile row & Logout action in footer
 */
export function AppSidebar({
  homePath = '/',
  roleLabel = 'Portal',
  categories = [],
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  user,
  userSubtitle = '',
  avatarUrl = null,
  onProfileClick,
  onLogout,
  helpPath = null,
  onHelpClick = null,
  footerExtras = null,
}) {
  // Precision tooltip state for collapsed desktop mode
  const [tooltip, setTooltip] = useState(null); // { label, top, left }
  // Smooth animated mount/unmount for mobile drawer
  const [drawerRendered, setDrawerRendered] = useState(mobileOpen);
  const [drawerClosing, setDrawerClosing] = useState(false);

  useEffect(() => {
    if (mobileOpen) {
      setDrawerRendered(true);
      setDrawerClosing(false);
    } else if (drawerRendered) {
      setDrawerClosing(true);
      const t = setTimeout(() => {
        setDrawerRendered(false);
        setDrawerClosing(false);
      }, 200);
      return () => clearTimeout(t);
    }
  }, [mobileOpen, drawerRendered]);

  const showTooltip = useCallback((e, label) => {
    if (!collapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  }, [collapsed]);

  const hideTooltip = useCallback(() => setTooltip(null), []);

  // Clear tooltip whenever sidebar expands/collapses
  useEffect(() => {
    setTooltip(null);
  }, [collapsed, mobileOpen]);

  // Escape-to-close + body scroll lock for mobile drawer
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [mobileOpen, onCloseMobile]);

  const initials = (user?.name || roleLabel || 'HN')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderContent = (isMobile = false) => {
    const isMini = !isMobile && collapsed;

    return (
      <div className="flex flex-col h-full bg-white text-[#26352F] select-none">
        {/* ── Top Brand Header ── */}
        <div
          className={`h-16 shrink-0 border-b border-[#E5E9E3] flex items-center ${
            isMini ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <NavLink
            to={homePath}
            onClick={() => isMobile && onCloseMobile?.()}
            onMouseEnter={(e) => isMini && showTooltip(e, `HealNari — ${roleLabel}`)}
            onMouseLeave={hideTooltip}
            onFocus={(e) => isMini && showTooltip(e, `HealNari — ${roleLabel}`)}
            onBlur={hideTooltip}
            className="flex items-center gap-2.5 min-w-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#244C40]/40 rounded-lg"
            aria-label={`HealNari ${roleLabel} Home`}
          >
            <HealNariLogoMark className="w-8 h-8 shrink-0" />
            {!isMini && (
              <div className="flex flex-col min-w-0 leading-none">
                <span className="font-display font-extrabold text-[19px] tracking-tight text-[#244C40] whitespace-nowrap">
                  Heal
                  <span className="text-[#789985]">
                    Nar
                    <span className="relative inline-block">
                      ı
                      <span className="absolute -top-[0.22em] left-1/2 -translate-x-1/2 text-[0.44em] leading-none text-[#D9A6A0] pointer-events-none">
                        ♥
                      </span>
                    </span>
                  </span>
                </span>
                {roleLabel && (
                  <span className="text-[10px] font-semibold text-[#58685F] tracking-wide uppercase mt-0.5 truncate">
                    {roleLabel}
                  </span>
                )}
              </div>
            )}
          </NavLink>

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-[#58685F] hover:text-[#26352F] hover:bg-[#F2F6F4] transition-colors focus-visible:ring-2 focus-visible:ring-[#244C40]/40"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          ) : (
            !isMini && onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#58685F] hover:text-[#244C40] hover:bg-[#F2F6F4] transition-colors focus-visible:ring-2 focus-visible:ring-[#244C40]/40"
              >
                <PanelLeftClose className="w-[17px] h-[17px]" strokeWidth={1.75} />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {isMini && onToggleCollapse && (
          <div className="px-2 pt-3 pb-1 flex justify-center shrink-0">
            <button
              type="button"
              onClick={onToggleCollapse}
              onMouseEnter={(e) => showTooltip(e, 'Expand sidebar')}
              onMouseLeave={hideTooltip}
              onFocus={(e) => showTooltip(e, 'Expand sidebar')}
              onBlur={hideTooltip}
              aria-label="Expand sidebar"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[#58685F] hover:text-[#244C40] hover:bg-[#F2F6F4] transition-colors focus-visible:ring-2 focus-visible:ring-[#244C40]/40"
            >
              <PanelLeftOpen className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {/* ── Scrollable Navigation Groups ── */}
        <nav
          aria-label={`${roleLabel} navigation`}
          onScroll={hideTooltip}
          className={`flex-1 overflow-y-auto overflow-x-hidden hide-scrollbar py-4 space-y-5 ${
            isMini ? 'px-2' : 'px-3'
          }`}
        >
          {categories.map((cat, idx) => (
            <div key={cat.title || idx} className="space-y-1">
              {cat.title && !isMini && (
                <p className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#58685F]">
                  {cat.title}
                </p>
              )}
              {cat.title && isMini && idx > 0 && (
                <div className="mx-3 my-2 h-px bg-[#E5E9E3]" />
              )}

              {cat.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={`${cat.title}-${item.name}-${item.path}`}
                    to={item.path}
                    end={item.end}
                    onClick={() => isMobile && onCloseMobile?.()}
                    onMouseEnter={(e) => isMini && showTooltip(e, item.badge ? `${item.name} (${item.badge})` : item.name)}
                    onMouseLeave={hideTooltip}
                    onFocus={(e) => isMini && showTooltip(e, item.badge ? `${item.name} (${item.badge})` : item.name)}
                    onBlur={hideTooltip}
                    aria-label={isMini ? item.name : undefined}
                    className={({ isActive }) =>
                      `group relative flex items-center rounded-xl transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#244C40]/35 ${
                        isMini
                          ? 'justify-center h-10 w-10 mx-auto'
                          : isMobile
                            ? 'min-h-11 gap-3 px-3 py-2.5 text-sm'
                            : 'gap-3 px-3 py-2 text-[13.5px]'
                      } ${
                        isActive
                          ? 'bg-[#EBF1EE] text-[#244C40] font-semibold'
                          : 'text-[#58685F] font-medium hover:bg-[#F2F6F4] hover:text-[#26352F]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && !isMini && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#244C40]"
                          />
                        )}
                        {Icon && (
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                              isActive
                                ? 'text-[#244C40]'
                                : 'text-[#58685F] group-hover:text-[#26352F]'
                            }`}
                            strokeWidth={isActive ? 2.1 : 1.75}
                          />
                        )}
                        {!isMini && (
                          <>
                            <span className="flex-1 truncate leading-tight">
                              {item.name}
                            </span>
                            {item.badge && (
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                  isActive
                                    ? 'bg-[#244C40]/10 text-[#244C40]'
                                    : item.badgeVariant === 'accent'
                                    ? 'bg-[#FBF2F1] text-[#824B45] border border-[#EED4D0]'
                                    : 'bg-[#F0F4F1] text-[#496655]'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* ── Bottom Utility, Profile & Logout Section ── */}
        <div
          className={`shrink-0 border-t border-[#E5E9E3] bg-[#FCFBF8] ${
            isMini ? 'p-2 space-y-2' : 'p-3 space-y-2'
          } ${isMobile ? 'safe-area-pb pb-6' : ''}`}
        >
          {!isMini && footerExtras}

          {(helpPath || onHelpClick) && (
            helpPath ? (
              <NavLink
                to={helpPath}
                onClick={() => isMobile && onCloseMobile?.()}
                onMouseEnter={(e) => isMini && showTooltip(e, 'Help & Support')}
                onMouseLeave={hideTooltip}
                onFocus={(e) => isMini && showTooltip(e, 'Help & Support')}
                onBlur={hideTooltip}
                aria-label="Help & Support"
                className={`flex items-center rounded-xl text-[13px] font-medium text-[#58685F] hover:bg-[#F2F6F4] hover:text-[#26352F] transition-colors focus-visible:ring-2 focus-visible:ring-[#244C40]/35 ${
                  isMini ? 'justify-center h-9 w-9 mx-auto' : isMobile ? 'min-h-11 gap-3 px-3 py-2.5' : 'gap-3 px-3 py-2'
                }`}
              >
                <HelpCircle className="w-[17px] h-[17px] shrink-0" strokeWidth={1.75} />
                {!isMini && <span className="truncate">Help &amp; Support</span>}
              </NavLink>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onHelpClick?.();
                  if (isMobile) onCloseMobile?.();
                }}
                onMouseEnter={(e) => isMini && showTooltip(e, 'Help & Support')}
                onMouseLeave={hideTooltip}
                aria-label="Help & Support"
                className={`w-full flex items-center rounded-xl text-[13px] font-medium text-[#58685F] hover:bg-[#F2F6F4] hover:text-[#26352F] transition-colors focus-visible:ring-2 focus-visible:ring-[#244C40]/35 ${
                  isMini ? 'justify-center h-9 w-9 mx-auto' : isMobile ? 'min-h-11 gap-3 px-3 py-2.5' : 'gap-3 px-3 py-2'
                }`}
              >
                <HelpCircle className="w-[17px] h-[17px] shrink-0" strokeWidth={1.75} />
                {!isMini && <span className="truncate">Help &amp; Support</span>}
              </button>
            )
          )}

          {/* User Profile Row */}
          <div
            role={onProfileClick ? 'button' : undefined}
            tabIndex={onProfileClick ? 0 : undefined}
            onClick={() => {
              onProfileClick?.();
              if (isMobile) onCloseMobile?.();
            }}
            onKeyDown={(e) => {
              if (onProfileClick && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onProfileClick();
                if (isMobile) onCloseMobile?.();
              }
            }}
            onMouseEnter={(e) => isMini && showTooltip(e, `${user?.name || roleLabel} (${userSubtitle || roleLabel})`)}
            onMouseLeave={hideTooltip}
            onFocus={(e) => isMini && showTooltip(e, `${user?.name || roleLabel} (${userSubtitle || roleLabel})`)}
            onBlur={hideTooltip}
            aria-label={isMini ? user?.name || roleLabel : undefined}
            className={`flex items-center rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-[#244C40]/35 ${
              isMini ? 'justify-center p-1' : isMobile ? 'min-h-11 gap-2.5 px-2.5 py-2' : 'gap-2.5 px-2.5 py-2'
            } ${onProfileClick ? 'cursor-pointer hover:bg-[#EBF1EE]/70' : ''}`}
          >
            <div className="w-9 h-9 rounded-full bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE] flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={user?.name || 'User'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            {!isMini && (
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[#26352F] truncate leading-tight">
                  {user?.name || 'Account'}
                </p>
                <p className="text-[11px] text-[#58685F] truncate leading-tight mt-0.5">
                  {userSubtitle || roleLabel}
                </p>
              </div>
            )}
          </div>

          {/* Logout Action */}
          <button
            type="button"
            onClick={() => {
              onLogout?.();
              if (isMobile) onCloseMobile?.();
            }}
            onMouseEnter={(e) => isMini && showTooltip(e, 'Sign Out')}
            onMouseLeave={hideTooltip}
            onFocus={(e) => isMini && showTooltip(e, 'Sign Out')}
            onBlur={hideTooltip}
            aria-label="Sign Out"
            className={`w-full flex items-center rounded-xl text-[13px] font-medium text-[#58685F] hover:bg-[#FBF0F0] hover:text-[#9E3A38] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B94A48]/30 ${
              isMini ? 'justify-center h-9 w-9 mx-auto' : isMobile ? 'min-h-11 gap-3 px-3 py-2.5' : 'gap-3 px-3 py-2'
            }`}
          >
            <LogOut className="w-[17px] h-[17px] shrink-0" strokeWidth={1.75} />
            {!isMini && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 border-r border-[#E5E9E3] bg-white transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Slide-In Drawer */}
      {drawerRendered && (
        <div
          className="fixed inset-0 z-[110] md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label={`${roleLabel} navigation drawer`}
        >
          <div
            className={`fixed inset-0 bg-[#162E27]/45 backdrop-blur-[2px] ${
              drawerClosing ? 'hn-backdrop-out' : 'hn-backdrop-in'
            }`}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className={`relative z-10 w-[272px] max-w-[82vw] h-full bg-white shadow-2xl border-r border-[#E5E9E3] flex flex-col ${
              drawerClosing ? 'hn-drawer-out' : 'hn-drawer-in'
            }`}
          >
            {renderContent(true)}
          </aside>
        </div>
      )}

      {/* Precision-positioned Collapsed Mode Tooltip */}
      {collapsed && tooltip && (
        <div
          role="tooltip"
          style={{ top: tooltip.top, left: tooltip.left }}
          className="pointer-events-none fixed z-[300] -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#162E27] px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
        >
          {tooltip.label}
        </div>
      )}
    </>
  );
}

export default AppSidebar;
