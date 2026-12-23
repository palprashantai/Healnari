import React, { useState, useEffect } from 'react';
import { Smartphone, Share, X } from 'lucide-react';

export function IosInstallPrompt() {
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const userAgent = window.navigator.userAgent;
    const isIosDevice = /iPhone|iPad|iPod/.test(userAgent) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const isSafari = /Safari/i.test(userAgent) &&
      !/(CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo)/i.test(userAgent);
    
    const isStandaloneMode = window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.navigator.standalone === true;

    setIsIos(isIosDevice && isSafari);
    setIsStandalone(isStandaloneMode);

    // Check if user previously dismissed this prompt
    if (localStorage.getItem('healnari_ios_prompt_dismissed')) {
      setDismissed(true);
    }
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem('healnari_ios_prompt_dismissed', 'true');
  };

  if (!isIos || isStandalone || dismissed) {
    return null;
  }

  return (
    <div 
      role="region"
      aria-label="Install HealNari App"
      className="fixed bottom-[calc(6.25rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-sm z-40 bg-white/95 backdrop-blur-xl border border-[#C8D9CE] rounded-2xl p-4 shadow-[0_12px_36px_rgba(22,46,39,0.16)] transform transition-all duration-300 ease-out animate-fade-in"
    >
      <div className="flex items-start gap-3.5 relative">
        <button 
          onClick={handleDismiss}
          className="absolute -top-2 -right-2 text-[#58685F] hover:text-[#26352F] w-10 h-10 rounded-full flex items-center justify-center hover:bg-[#F2F6F4] transition-colors"
          aria-label="Dismiss installation prompt"
        >
          <X className="w-4 h-4" />
        </button>
        
        <div className="w-11 h-11 rounded-2xl bg-[#244C40] text-white flex items-center justify-center shrink-0 shadow-sm">
          <Smartphone className="w-5 h-5" />
        </div>
        
        <div className="flex-1 min-w-0 pr-5">
          <h4 className="text-xs font-black text-[#26352F] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <span>Install HealNari App</span>
            <span className="bg-[#EBF1EE] text-[#244C40] text-[10px] font-extrabold px-1.5 py-0.2 rounded">iOS</span>
          </h4>
          <p className="text-xs text-[#58685F] leading-snug">
            In Safari, tap <Share className="inline w-3.5 h-3.5 text-[#244C40] mx-0.5 -mt-0.5" />, then choose <strong className="font-bold text-[#26352F]">&ldquo;Add to Home Screen&rdquo;</strong> for quicker app-like access. Appointments and records still need an internet connection.
          </p>
        </div>
      </div>
    </div>
  );
}
