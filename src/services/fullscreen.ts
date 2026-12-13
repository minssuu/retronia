const FULLSCREEN_PREF_KEY = 'retronia_pref_fullscreen';

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent);
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  return !isIosDevice() && typeof document.documentElement.requestFullscreen === 'function';
}

export function getFullscreenPreference(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const saved = localStorage.getItem(FULLSCREEN_PREF_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export function setFullscreenPreference(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(FULLSCREEN_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export async function tryEnterFullscreen(): Promise<boolean> {
  if (!getFullscreenPreference() || !isFullscreenSupported()) {
    return false;
  }
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
    return true;
  } catch {
    return false;
  }
}

export async function exitFullscreenIfActive(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore errors
  }
}
