import React, { useEffect, useState } from 'react';
import { Smartphone, CalendarCheck, Bell, ShieldCheck, FileText } from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';

function AppleIcon({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.32c.68-.82 1.14-1.97 1.01-3.12-.98.04-2.17.65-2.87 1.47-.63.72-1.18 1.89-1.03 3.01 1.1.08 2.21-.55 2.89-1.36Z" />
    </svg>
  );
}

function AndroidIcon({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M17.523 15.341a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5m-11.046 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5m11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.136 8.95a11.47 11.47 0 0 0-10.272 0L4.841 5.446a.416.416 0 0 0-.568-.152.416.416 0 0 0-.152.567l1.997 3.46C2.688 11.186.343 14.658 0 18.761h24c-.343-4.103-2.688-7.575-6.118-9.44" />
    </svg>
  );
}

export function MobileAppSection({ variant = 'patient' }) {
  const isDoctor = variant === 'doctor';
  const toast = useToast();
  const [deferredPrompt, setDeferredPrompt] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async (platform) => {
    if (deferredPrompt && platform === 'android') {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return;
    }
    if (platform === 'ios') {
      toast?.info('On iPhone or iPad: tap Share → Add to Home Screen to install HealNari. Native App Store app coming soon.');
    } else {
      toast?.info('On Android Chrome: tap Menu (⋮) → Add to Home screen to install HealNari. Native Play Store app coming soon.');
    }
  };

  const features = isDoctor
    ? [
        { icon: CalendarCheck, label: 'Manage appointments on the go' },
        { icon: Bell, label: 'Instant booking & call alerts' },
        { icon: FileText, label: 'Review records & prescriptions' },
        { icon: ShieldCheck, label: 'Authenticated clinician access' },
      ]
    : [
        { icon: CalendarCheck, label: 'Book & join video consults' },
        { icon: Bell, label: 'Cycle & appointment reminders' },
        { icon: FileText, label: 'Access prescriptions anytime' },
        { icon: ShieldCheck, label: 'Private & discreet mode' },
      ];

  return (
    <section
      id="mobile-app"
      className="scroll-mt-20 px-4 py-14 sm:px-6 md:py-20 lg:px-8"
    >
      <div className="relative isolate mx-auto max-w-7xl overflow-hidden rounded-[2rem] border border-[#DCE7DF] bg-[#F7F8F2] shadow-[0_24px_70px_-42px_rgba(24,54,43,0.35)]">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-36 h-96 w-96 rounded-full bg-[#DDEBE2]/70 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-44 left-[34%] h-80 w-80 rounded-full bg-[#F2E8DB]/70 blur-3xl" />
        <div className="relative grid grid-cols-1 items-center gap-10 px-6 py-10 sm:px-10 sm:py-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-4 lg:px-16 lg:py-14">
          {/* Left: Messaging & Store Buttons */}
          <div className="mx-auto w-full max-w-2xl space-y-5 text-center lg:mx-0 lg:text-left">
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C9DDD0] bg-white/80 px-3.5 py-2 text-xs font-bold text-[#244C40] shadow-sm">
                <Smartphone className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Android &amp; iOS Mobile App</span>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#E7C9C2] bg-[#FFF6F3] px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#8D514A]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C7796D]" />
                Native apps coming soon
              </span>
            </div>

            <h2 className="font-display max-w-xl text-4xl font-extrabold leading-[1.06] tracking-[-0.04em] text-[#1C342B] sm:text-5xl lg:text-[3.4rem]">
              {isDoctor
                ? 'Your practice, wherever you are.'
                : 'Your care, always close.'}
            </h2>

            <p className="mx-auto max-w-xl text-base leading-7 text-[#5A6C62] sm:text-lg sm:leading-8 lg:mx-0">
              {isDoctor
                ? 'Stay on top of your schedule, patient updates, and consultations from a phone-first HealNari experience.'
                : 'Book consultations, keep up with your cycle, and find your care plan whenever you need it.'}
            </p>

            {/* Key Mobile Highlights */}
            <div className="mx-auto grid max-w-xl grid-cols-1 gap-x-6 gap-y-4 pt-2 text-left sm:grid-cols-2 lg:mx-0">
              {features.map(({ icon: Icon, label }) => (
                <div
                  key={label}
                  className="flex items-center gap-3 text-sm font-semibold text-[#2C4036]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#DCE8DF] bg-white text-[#285B49] shadow-[0_4px_12px_rgba(36,76,64,0.06)]">
                    <Icon className="w-4 h-4" strokeWidth={1.8} />
                  </span>
                  <span>{label}</span>
                </div>
              ))}
            </div>

            {/* Web app installation actions */}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => handleInstall('android')}
                className="group flex min-h-[68px] flex-1 items-center gap-3.5 rounded-2xl bg-[#214D3F] px-5 py-3.5 text-left text-white shadow-[0_10px_22px_-12px_rgba(24,65,51,0.75)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#183D31] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#94B9A4]/50 active:translate-y-0"
              >
                <AndroidIcon className="w-5 h-5 shrink-0" />
                <span className="text-left leading-tight">
                  <span className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-[#BDD7C8] uppercase tracking-[0.16em]">
                      Android
                    </span>
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-[#D8E9DE]">
                      Available
                    </span>
                  </span>
                  <span className="block text-[15px] font-bold mt-1">Install web app</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleInstall('ios')}
                className="group flex min-h-[68px] flex-1 items-center gap-3.5 rounded-2xl border border-[#D4E0D7] bg-white/90 px-5 py-3.5 text-left text-[#233A30] shadow-[0_8px_20px_-14px_rgba(24,65,51,0.35)] transition duration-200 hover:-translate-y-0.5 hover:border-[#AFC8B8] hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#94B9A4]/40 active:translate-y-0"
              >
                <AppleIcon className="w-5 h-5 shrink-0" />
                <span className="text-left leading-tight">
                  <span className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-[#718379] uppercase tracking-[0.16em]">
                      iPhone &amp; iPad
                    </span>
                    <span className="rounded-full bg-[#F9EFEC] px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-[#92574F]">
                      Quick guide
                    </span>
                  </span>
                  <span className="block text-[15px] font-bold mt-1">Add to Home Screen</span>
                </span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#718077]">
              Native Android and iOS apps are on the way. Install the web app today for a home-screen shortcut.
            </p>
          </div>

          {/* Right: Minimal Mobile Frame Preview */}
          <div className="relative mx-auto flex w-full max-w-[440px] items-center justify-center py-2 lg:translate-x-2 lg:py-0">
            <div aria-hidden="true" className="absolute h-[330px] w-[330px] rounded-full border border-white/80 bg-[radial-gradient(circle_at_35%_30%,rgba(255,255,255,0.96),rgba(218,234,222,0.75)_55%,rgba(206,224,212,0.4))] shadow-[inset_0_0_70px_rgba(255,255,255,0.7)] sm:h-[380px] sm:w-[380px]" />
            <div aria-hidden="true" className="absolute right-3 top-14 h-14 w-14 rounded-2xl bg-white/80 shadow-lg shadow-[#244C40]/10 sm:right-4 sm:top-12">
              <Bell className="mx-auto mt-3.5 h-6 w-6 text-[#34745B]" strokeWidth={1.8} />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#C7796D] ring-2 ring-white" />
            </div>
            <div aria-hidden="true" className="absolute bottom-14 left-0 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/85 shadow-lg shadow-[#244C40]/10 sm:bottom-16 sm:left-1">
              <ShieldCheck className="h-6 w-6 text-[#34745B]" strokeWidth={1.8} />
            </div>
            <div className="relative z-10 w-[250px] rounded-[2.6rem] border-[7px] border-[#18392E] bg-[#18392E] p-[5px] shadow-[0_28px_55px_-24px_rgba(24,57,46,0.55)] sm:w-[270px]">
              <div className="space-y-3 rounded-[2.05rem] bg-[#F7F6EF] p-4">
                {/* Notch bar */}
                <div className="w-16 h-1.5 rounded-full bg-[#C8D9CE] mx-auto" />

                {/* App Header */}
                <div className="flex items-center justify-between pt-1">
                  <span className="font-display font-extrabold text-sm text-[#244C40]">
                    Heal<span className="text-[#789985]">Nari</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-[#EBF1EE] text-[#244C40] px-2 py-0.5 rounded-full">
                    <Smartphone className="w-3 h-3" strokeWidth={2} />
                    {isDoctor ? 'Doctor' : 'Patient'}
                  </span>
                </div>

                {/* Preview Card 1 */}
                <div className="rounded-2xl border border-[#E2E8E1] bg-white p-3.5 shadow-[0_5px_14px_rgba(37,62,49,0.04)]">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#819087]">
                      {isDoctor ? 'Your day' : 'Your care'}
                    </p>
                    <span className="rounded-full bg-[#EDF5EF] px-2 py-0.5 text-[8px] font-bold text-[#3D7659]">On track</span>
                  </div>
                  <p className="text-[13px] font-bold text-[#293E33]">
                    {isDoctor ? 'Upcoming consultations' : 'Video consultations'}
                  </p>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EDF1ED]">
                    <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-[#39765D] to-[#77AA87]" />
                  </div>
                  <p className="mt-2 text-right text-[8px] font-medium text-[#87938B]">Next appointment · 10:30</p>
                </div>

                {/* Preview Card 2 */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl border border-[#E3E9E2] bg-white p-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#EDF4EF] text-[#327153]"><CalendarCheck className="h-3.5 w-3.5" /></span>
                    <p className="mt-2 text-[9px] font-bold text-[#33443A]">Appointments</p>
                    <p className="mt-0.5 text-[8px] text-[#89958D]">All in one place</p>
                  </div>
                  <div className="rounded-2xl border border-[#E3E9E2] bg-white p-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#F7EEEA] text-[#A7655B]"><FileText className="h-3.5 w-3.5" /></span>
                    <p className="mt-2 text-[9px] font-bold text-[#33443A]">Care plans</p>
                    <p className="mt-0.5 text-[8px] text-[#89958D]">Ready when you are</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-[#EAF1EB] px-3 py-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#39765D]"><Bell className="h-3.5 w-3.5" /></span>
                  <span className="text-[9px] font-semibold leading-snug text-[#456252]">A gentle reminder when it matters.</span>
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#6FA27D]" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default MobileAppSection;
