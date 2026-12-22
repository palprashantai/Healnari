import React from 'react';

export function HealNariLogoMark({ className = "w-9 h-9" }) {
  return (
    <img
      src="/brand/healnari-icon-v2.png"
      alt="HealNari Logo"
      className={`rounded-full object-contain shrink-0 transition-transform duration-300 group-hover:scale-105 ${className}`}
      onError={(e) => {
        e.target.src = "/brand/logo-icon.png";
      }}
    />
  );
}

export function HealNariLogo({ showTagline = false, size = "md", variant = "light", useFullLogoImage = false }) {
  const isDark = variant === "dark";
  const sizeClasses = {
    sm: { icon: "w-8 h-8", text: "text-xl", tagline: "text-[9px]", fullHeight: "h-8" },
    md: { icon: "w-9 h-9", text: "text-2xl", tagline: "text-[10px]", fullHeight: "h-9" },
    lg: { icon: "w-12 h-12", text: "text-3.5xl", tagline: "text-xs", fullHeight: "h-12" },
  }[size] || { icon: "w-9 h-9", text: "text-2xl", tagline: "text-[10px]", fullHeight: "h-9" };

  if (useFullLogoImage) {
    return (
      <div className="flex flex-col">
        <img
          src={isDark ? "/brand/logo-dark.svg" : "/brand/healnari-logo-v2.png"}
          alt="HealNari"
          className={`${sizeClasses.fullHeight} w-auto object-contain shrink-0`}
          onError={(e) => {
            e.target.src = "/brand/healnari-icon-v2.png";
          }}
        />
        {showTagline && (
          <span className={`font-semibold tracking-wider italic mt-0.5 ${sizeClasses.tagline} ${isDark ? 'text-aubergine-200' : 'text-aubergine-600'}`}>
            — AI Care, Every Woman, Every Stage —
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col shrink-0">
      <div className="flex items-center gap-2 group cursor-pointer select-none">
        <HealNariLogoMark className={sizeClasses.icon} />
        <div className="flex flex-col shrink-0">
          <span className={`font-extrabold tracking-tight font-display whitespace-nowrap inline-flex items-baseline ${sizeClasses.text} ${isDark ? 'text-white' : 'text-[#244C40]'}`}>
            Heal<span className={isDark ? 'text-[#9FBAA9]' : 'text-[#789985]'}>Nar<span className="relative inline-block whitespace-nowrap">ı<span className="absolute -top-[0.22em] left-1/2 -translate-x-1/2 text-[0.42em] leading-none text-[#D9A6A0] select-none pointer-events-none">♥</span></span></span>
          </span>
        </div>
      </div>
      {showTagline && (
        <span className={`font-medium tracking-wide mt-0.5 whitespace-nowrap ${sizeClasses.tagline} ${isDark ? 'text-[#C8D9CE]' : 'text-[#58685F]'}`}>
          — Clinical Care, Every Woman, Every Stage —
        </span>
      )}
    </div>
  );
}

export default HealNariLogo;

