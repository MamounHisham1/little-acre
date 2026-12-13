/**
 * Keeps the browser game in horizontal landscape on phones. The Android app locks
 * orientation in AndroidManifest.xml; in a mobile browser, portrait shows #rotate.
 */
export function installLandscapeGuard(overlay: HTMLElement | null): () => void {
  const isPhonePortrait = (): boolean => {
    if (window.innerWidth >= window.innerHeight) return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    return coarse || window.innerWidth < 768;
  };

  const sync = (): void => {
    const blocked = isPhonePortrait();
    if (overlay) overlay.hidden = !blocked;
    document.body.classList.toggle('la-portrait-blocked', blocked);
  };

  sync();
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', sync);
  return () => {
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
  };
}

/** Tries to enter full-screen landscape; silently does nothing when a browser declines. */
export async function requestLandscapeFullscreen(): Promise<boolean> {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
    return true;
  } catch {
    return false;
  }
}
