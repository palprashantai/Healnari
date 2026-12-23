import React, { useEffect, useState } from 'react';
import {
  X,
  CalendarCheck,
  FileText,
  Activity,
  Wallet,
  ArrowRight,
  Wifi,
  BatteryFull,
  Signal,
  Smartphone,
} from 'lucide-react';
import { HealNariLogoMark } from '../../components/HealNariLogo.jsx';

const STORAGE_KEY = 'healnari_app_promo_seen';
const OPEN_FLAG_KEY = 'healnari_promo_open';

function isPwaStandalone() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function notifyOverlayChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('healnari-overlay-changed'));
  }
}

function AppleIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.68-.82 1.14-1.97 1.01-3.12-.98.04-2.17.65-2.87 1.47-.63.72-1.18 1.89-1.03 3.01 1.1.08 2.21-.55 2.89-1.36Z" />
    </svg>
  );
}

function AndroidIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.523 15.341a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5m-11.046 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5m11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.136 8.95a11.47 11.47 0 0 0-10.272 0L4.841 5.446a.416.416 0 0 0-.568-.152.416.416 0 0 0-.152.567l1.997 3.46C2.688 11.186.343 14.658 0 18.761h24c-.343-4.103-2.688-7.575-6.118-9.44" />
    </svg>
  );
}

export function MobileAppPromoPopup({ variant = 'patient' }) {
  const isDoctor = variant === 'doctor';
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [appOpened, setAppOpened] = useState(false);

  useEffect(() => {
    try {
      if (isPwaStandalone()) {
        sessionStorage.setItem(STORAGE_KEY, 'true');
        sessionStorage.removeItem(OPEN_FLAG_KEY);
        notifyOverlayChange();
        return;
      }
      if (sessionStorage.getItem(STORAGE_KEY) === 'true') {
        sessionStorage.removeItem(OPEN_FLAG_KEY);
        return;
      }
      sessionStorage.setItem(OPEN_FLAG_KEY, '1');
      notifyOverlayChange();
    } catch {}

    const showTimer = setTimeout(() => setVisible(true), 300);
    const openTimer = setTimeout(() => setAppOpened(true), 1250);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(openTimer);
      try {
        sessionStorage.removeItem(OPEN_FLAG_KEY);
        notifyOverlayChange();
      } catch {}
    };
  }, []);

  const dismiss = () => {
    setClosing(true);
    try {
      sessionStorage.setItem(STORAGE_KEY, 'true');
      sessionStorage.removeItem(OPEN_FLAG_KEY);
      notifyOverlayChange();
    } catch {}
    setTimeout(() => {
      setVisible(false);
      setClosing(false);
    }, 260);
  };

  useEffect(() => {
    if (!visible) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') dismiss();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [visible]);

  const handleExplore = () => {
    dismiss();
    setTimeout(() => {
      const target = document.getElementById('mobile-app');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 220);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="HealNari Mobile App Coming Soon"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
      className={`fixed inset-0 z-[200] flex items-center justify-center p-4 bg-[#0D1E18]/60 backdrop-blur-md ${
        closing ? 'hn-backdrop-out' : 'hn-backdrop-in'
      }`}
      style={{ perspective: '1400px' }}
    >
      {/* STANDALONE LARGE REALISTIC SMARTPHONE (NO CARD WRAPPER) */}
      <div
        className={`relative flex items-center justify-center ${
          closing ? 'hn-popup-out' : 'hn-phone-rise'
        }`}
      >
        {/* Floating Close Button within safe bounds on all screens */}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close mobile preview"
          className="absolute top-3 right-3 sm:-top-3 sm:-right-14 z-40 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#26352F] shadow-xl border border-white/60 flex items-center justify-center transition-transform active:scale-95"
        >
          <X className="w-5 h-5" strokeWidth={2} />
        </button>

        {/* Physical Hardware Buttons — Left (Silent + Volume) */}
        <div
          aria-hidden="true"
          className="absolute -left-[3px] top-[18%] w-[3px] h-6 rounded-l-sm bg-[#3A4D46] shadow-inner"
        />
        <div
          aria-hidden="true"
          className="absolute -left-[3px] top-[28%] w-[3px] h-11 rounded-l-sm bg-[#3A4D46] shadow-inner"
        />
        <div
          aria-hidden="true"
          className="absolute -left-[3px] top-[38%] w-[3px] h-11 rounded-l-sm bg-[#3A4D46] shadow-inner"
        />

        {/* Physical Hardware Button — Right (Power) */}
        <div
          aria-hidden="true"
          className="absolute -right-[3px] top-[27%] w-[3px] h-16 rounded-r-sm bg-[#3A4D46] shadow-inner"
        />

        {/* Titanium Outer Frame — Height-capped so compact 320x568 / 375x667 screens never clip */}
        <div
          className="relative w-[min(82vw,310px,calc(80dvh*9/19.2))] sm:w-[min(320px,calc(84dvh*9/19.2))] aspect-[9/19.2] rounded-[2.6rem] sm:rounded-[3.1rem] p-[9px] sm:p-[11px] bg-gradient-to-br from-[#3B4C45] via-[#1B2A24] to-[#0E1814]"
          style={{
            boxShadow:
              '0 0 0 1px rgba(255,255,255,0.16) inset, 0 0 0 2px #0B1410, 0 38px 90px rgba(0,0,0,0.55), 0 14px 32px rgba(22,46,39,0.45)',
          }}
        >
          {/* Inner OLED Screen */}
          <div className="relative w-full h-full rounded-[2.45rem] overflow-hidden bg-[#F6F4EC] flex flex-col">
            {/* Subtle OLED Glass Diagonal Reflection */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 bg-gradient-to-tr from-transparent via-white/[0.04] to-white/[0.16]"
            />

            {/* Status Bar + Dynamic Island */}
            <div
              className={`relative z-20 px-6 pt-3 pb-2 flex items-center justify-between text-[11px] font-semibold transition-colors duration-300 ${
                appOpened ? 'text-[#26352F]' : 'text-white bg-[#244C40]'
              }`}
            >
              <span className="tracking-tight tabular-nums">9:41</span>

              {/* Realistic Dynamic Island */}
              <div className="absolute left-1/2 -translate-x-1/2 top-2.5 w-[92px] h-[25px] rounded-full bg-[#090F0C] flex items-center justify-end pr-2.5 shadow-inner">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1C2A3A] ring-1 ring-white/10" />
              </div>

              <div className="flex items-center gap-1">
                <Signal className="w-3.5 h-3.5" strokeWidth={2.2} />
                <Wifi className="w-3.5 h-3.5" strokeWidth={2.2} />
                <BatteryFull className="w-4 h-4" strokeWidth={2} />
              </div>
            </div>

            {/* Screen Body: Splash -> Opened HealNari App */}
            <div className="relative flex-1 overflow-hidden">
              {!appOpened ? (
                /* Splash Screen */
                <div className="absolute inset-0 bg-[#244C40] text-white flex flex-col items-center justify-center gap-3.5 px-6">
                  <div className="w-20 h-20 rounded-3xl bg-white/10 border border-white/15 flex items-center justify-center shadow-lg">
                    <HealNariLogoMark className="w-14 h-14 animate-pulse" />
                  </div>
                  <div className="text-center">
                    <p className="font-display font-extrabold text-2xl tracking-tight">
                      Heal<span className="text-[#9FBAA9]">Nari</span>
                    </p>
                    <p className="text-[11px] text-[#C8D9CE] mt-1 tracking-wide">
                      Healthcare, with care
                    </p>
                  </div>
                  <div className="w-24 h-1 rounded-full bg-white/20 overflow-hidden mt-4">
                    <div className="h-full w-2/3 rounded-full bg-[#D9A6A0] animate-pulse" />
                  </div>
                </div>
              ) : (
                /* Real-feel Opened HealNari App UI */
                <div className="absolute inset-0 bg-[#F6F4EC] px-4 pt-2 pb-4 flex flex-col gap-3 hn-app-open overflow-y-auto hide-scrollbar">
                  {/* App Header */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <HealNariLogoMark className="w-7 h-7" />
                      <span className="font-display font-extrabold text-base text-[#244C40] tracking-tight">
                        Heal<span className="text-[#789985]">Nari</span>
                      </span>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-[#FBF2F1] border border-[#EED4D0] text-[#824B45] px-2.5 py-0.5 rounded-full">
                      Coming Soon
                    </span>
                  </div>

                  {/* Hero Card inside App */}
                  <div className="hn-fade-up-1 rounded-2xl bg-[#244C40] text-white p-4 space-y-2 shadow-sm">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#C8D9CE]">
                      <Smartphone className="w-3 h-3" />
                      {isDoctor ? 'Doctor Mobile App' : 'Patient Mobile App'}
                    </span>
                    <p className="font-display text-[17px] font-bold leading-snug">
                      {isDoctor
                        ? 'Your Practice, Connected.'
                        : "Women's Health, At Your Fingertips."}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 text-[10px] font-semibold">
                        <AndroidIcon className="w-3 h-3" /> Android
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 text-[10px] font-semibold">
                        <AppleIcon className="w-3 h-3" /> iOS
                      </span>
                    </div>
                  </div>

                  {/* App Feature Tiles */}
                  <div className="hn-fade-up-2 space-y-2">
                    <div className="bg-white rounded-2xl border border-[#E5E9E3] p-3 flex items-center gap-3 shadow-xs">
                      <span className="w-9 h-9 rounded-xl bg-[#EBF1EE] text-[#244C40] flex items-center justify-center shrink-0">
                        <CalendarCheck className="w-4.5 h-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#26352F]">
                          {isDoctor ? 'Appointments & Queue' : 'Find Verified Doctors'}
                        </p>
                        <p className="text-[10.5px] text-[#58685F] truncate">
                          {isDoctor ? 'Manage slots & video calls' : 'Book online consultations'}
                        </p>
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-[#E5E9E3] p-3 flex items-center gap-3 shadow-xs">
                      <span className="w-9 h-9 rounded-xl bg-[#FBF2F1] text-[#824B45] flex items-center justify-center shrink-0">
                        {isDoctor ? (
                          <Wallet className="w-4.5 h-4.5" />
                        ) : (
                          <Activity className="w-4.5 h-4.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#26352F]">
                          {isDoctor ? 'Earnings & Payouts' : 'Cycle & Symptom Tracker'}
                        </p>
                        <p className="text-[10.5px] text-[#58685F] truncate">
                          {isDoctor ? 'Transparent 10% commission' : 'Personalized daily tracking'}
                        </p>
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl border border-[#E5E9E3] p-3 flex items-center gap-3 shadow-xs">
                      <span className="w-9 h-9 rounded-xl bg-[#F0F4F1] text-[#496655] flex items-center justify-center shrink-0">
                        <FileText className="w-4.5 h-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#26352F]">
                          {isDoctor ? 'Digital Prescriptions' : 'Rx & Lifestyle Plans'}
                        </p>
                        <p className="text-[10.5px] text-[#58685F] truncate">
                          {isDoctor ? 'Separate clinical PDFs' : 'Secure records anytime'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Primary Action inside Phone */}
                  <div className="hn-fade-up-3 mt-auto pt-1 space-y-2">
                    <button
                      type="button"
                      onClick={handleExplore}
                      className="w-full h-11 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                      <span>Explore Android &amp; iOS App</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <p className="text-[10px] text-center text-[#58685F]">
                      Launching soon on Google Play &amp; App Store
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Realistic iPhone Bottom Home Indicator */}
            <div
              className={`shrink-0 py-2 flex justify-center transition-colors duration-300 ${
                appOpened ? 'bg-[#F6F4EC]' : 'bg-[#244C40]'
              }`}
            >
              <div
                className={`w-28 h-1 rounded-full ${
                  appOpened ? 'bg-[#26352F]/25' : 'bg-white/40'
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MobileAppPromoPopup;
