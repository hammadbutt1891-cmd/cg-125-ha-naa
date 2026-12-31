import { useEffect, useState } from 'react';

export interface ViewportMetrics {
  width: number;
  height: number;
  /** True on Android/iOS landscape phones or short windows (height <= 540px) */
  isCompact: boolean;
  /** True on very short screens (height <= 370px) */
  isTiny: boolean;
  /** True when height > 540px (standard desktop/tablet) */
  isDesktop: boolean;
}

function readMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, isCompact: false, isTiny: false, isDesktop: true };
  }
  const vv = window.visualViewport;
  const width = Math.max(1, Math.round(vv?.width || window.innerWidth || document.documentElement.clientWidth || 1280));
  const height = Math.max(1, Math.round(vv?.height || window.innerHeight || document.documentElement.clientHeight || 720));

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--app-w', `${width}px`);
  rootStyle.setProperty('--app-h', `${height}px`);

  return {
    width,
    height,
    isCompact: height <= 540,
    isTiny: height <= 370,
    isDesktop: height > 540,
  };
}

/**
 * Tracks actual visible viewport dimensions using visualViewport (when supported)
 * so Android WebView status bars, navigation bars, and orientation changes are
 * always reflected accurately in layout calculations.
 */
export function useViewport(): ViewportMetrics {
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => readMetrics());

  useEffect(() => {
    let t1: number | null = null;
    let t2: number | null = null;

    const update = () => {
      const next = readMetrics();
      setMetrics((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next
      );
    };

    const scheduleDelayed = () => {
      update();
      if (t1 !== null) window.clearTimeout(t1);
      if (t2 !== null) window.clearTimeout(t2);
      t1 = window.setTimeout(update, 120);
      t2 = window.setTimeout(update, 350);
    };

    update();
    const raf = window.requestAnimationFrame(update);
    t1 = window.setTimeout(update, 180);
    t2 = window.setTimeout(update, 450);

    window.addEventListener('resize', scheduleDelayed);
    window.addEventListener('orientationchange', scheduleDelayed);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);

    return () => {
      window.cancelAnimationFrame(raf);
      if (t1 !== null) window.clearTimeout(t1);
      if (t2 !== null) window.clearTimeout(t2);
      window.removeEventListener('resize', scheduleDelayed);
      window.removeEventListener('orientationchange', scheduleDelayed);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);

  return metrics;
}
