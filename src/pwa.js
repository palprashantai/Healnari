import { registerSW } from 'virtual:pwa-register';

function showOfflineReadyNotice() {
  if (document.getElementById('pwa-offline-ready')) return;
  const notice = document.createElement('div');
  notice.id = 'pwa-offline-ready';
  notice.className = 'fixed top-[max(0.75rem,env(safe-area-inset-top,0.75rem))] inset-x-3 sm:inset-x-auto sm:right-4 sm:w-96 z-[9998] rounded-2xl border border-[#C8D9CE] bg-white p-4 shadow-xl';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');

  const text = document.createElement('p');
  text.className = 'pr-8 text-sm font-semibold text-[#26352F]';
  text.textContent = 'HealNari is ready to open offline. Appointments, records, payments and consultations need an internet connection.';

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'absolute right-2 top-2 min-h-11 min-w-11 rounded-xl text-[#58685F] hover:bg-[#F0F4F1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#244C40]';
  close.setAttribute('aria-label', 'Dismiss offline availability message');
  close.textContent = '×';
  close.addEventListener('click', () => notice.remove(), { once: true });

  notice.append(text, close);
  document.body.appendChild(notice);
}

export function setupPWA() {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Create a wrapper to guarantee perfect centering without transform conflicts
      const wrapper = document.createElement('div');
      wrapper.className = 'fixed inset-x-0 top-4 sm:top-auto sm:bottom-6 z-[9999] flex justify-center pointer-events-none px-4 safe-area-pt sm:safe-area-pt-0';
      wrapper.id = 'pwa-update-wrapper';

      const toast = document.createElement('div');
      toast.className = 'w-full max-w-md bg-white/95 backdrop-blur-xl rounded-3xl p-4 shadow-[0_20px_50px_rgba(22,46,39,0.18)] border border-[#E5E9E3] flex items-center gap-3.5 animate-slide-up pointer-events-auto';
      
      toast.innerHTML = `
        <div class="relative w-11 h-11 rounded-2xl bg-[#244C40] flex items-center justify-center flex-shrink-0 text-white shadow-sm">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>
          <span class="absolute -top-1 -right-1 flex h-3 w-3">
            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span class="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-white"></span>
          </span>
        </div>
        <div class="flex-grow min-w-0">
          <div class="flex items-center gap-2">
            <h4 class="text-xs font-black uppercase tracking-wider text-[#26352F]">HealNari Update</h4>
            <span class="bg-[#EBF1EE] text-[#244C40] text-[10px] font-bold px-2 py-0.5 rounded-full">vReady</span>
          </div>
          <p class="text-xs text-[#58685F] font-medium truncate mt-0.5">New features &amp; care protocols ready.</p>
        </div>
        <div class="flex items-center gap-1.5 flex-shrink-0">
          <button id="pwa-refresh-btn" class="bg-[#244C40] hover:bg-[#1B3B31] text-white text-xs font-bold min-h-[40px] px-4 py-2 rounded-xl transition-all shadow-sm active:scale-95">
            Update
          </button>
          <button id="pwa-dismiss-btn" aria-label="Dismiss update notification" class="w-10 h-10 rounded-xl text-[#58685F] hover:text-[#26352F] hover:bg-[#F2F6F4] flex items-center justify-center transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>
      `;
      
      wrapper.appendChild(toast);
      document.body.appendChild(wrapper);
      
      document.getElementById('pwa-refresh-btn').addEventListener('click', () => {
        updateSW(true);
      });
      
      document.getElementById('pwa-dismiss-btn').addEventListener('click', () => {
        wrapper.remove();
      });
    },
    onOfflineReady() {
      showOfflineReadyNotice();
    },
  });
}
