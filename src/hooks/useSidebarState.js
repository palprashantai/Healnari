import { useState, useCallback, useEffect } from 'react';

const isTabletWidth = () =>
  typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024;

/**
 * Shared responsive sidebar collapse hook.
 * Auto-collapses into the 68px rail on tablet viewports (768px-1023px)
 * unless the user has saved an explicit preference, reclaiming +180px of
 * main content space.
 */
export function useSidebarState(storageKey = 'healnari_sidebar_collapsed') {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved !== null) return saved === 'true';
    } catch {}
    return isTabletWidth();
  });

  useEffect(() => {
    const onResize = () => {
      try {
        if (localStorage.getItem(storageKey) !== null) return;
      } catch {}
      setCollapsed(isTabletWidth());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [storageKey]);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {}
      return next;
    });
  }, [storageKey]);

  return [collapsed, toggle];
}
