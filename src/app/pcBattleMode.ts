import { useCallback, useEffect, useState } from 'react';

export const PC_BATTLE_PREF_KEY = 'retronia_pref_pc_battle';
export const PC_BATTLE_MIN_WIDTH = 1024;
const PC_POINTER_QUERY = '(pointer: fine)';
const PC_HOVER_QUERY = '(hover: hover)';

const prefListeners = new Set<(enabled: boolean) => void>();
let memoryPref: boolean | null = null;

function readStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function isPcBattleEnvironment(win: Window | undefined = typeof window !== 'undefined' ? window : undefined): boolean {
  if (!win || typeof win.matchMedia !== 'function') return false;
  if (win.innerWidth < PC_BATTLE_MIN_WIDTH) return false;
  try {
    return win.matchMedia(PC_POINTER_QUERY).matches && win.matchMedia(PC_HOVER_QUERY).matches;
  } catch {
    return false;
  }
}

export function getPcBattlePreference(): boolean {
  try {
    const storage = readStorage();
    if (storage) {
      const saved = storage.getItem(PC_BATTLE_PREF_KEY);
      if (saved !== null) return saved === 'true';
    }
  } catch {
    // Ignore storage errors
  }
  return memoryPref ?? true;
}

export function setPcBattlePreference(enabled: boolean): void {
  memoryPref = enabled;
  try {
    const storage = readStorage();
    storage?.setItem(PC_BATTLE_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
  for (const listener of prefListeners) {
    listener(enabled);
  }
}

export interface PcBattleModeState {
  /** 하드웨어·창 크기 기준 PC 판정 여부 */
  isPcEnv: boolean;
  /** 로컬 설정 "PC 큰 화면 전투" 켜짐 여부 (기본 true) */
  pcBattlePref: boolean;
  /** 실제 PC 전투 레이아웃 적용 여부 (isPcEnv && pcBattlePref) */
  isPcBattle: boolean;
  setPcBattlePref: (enabled: boolean) => void;
}

export function usePcBattleMode(): PcBattleModeState {
  const [isPcEnv, setIsPcEnv] = useState<boolean>(() => isPcBattleEnvironment());
  const [pcBattlePref, setPrefState] = useState<boolean>(() => getPcBattlePreference());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateEnv = () => setIsPcEnv(isPcBattleEnvironment(window));
    updateEnv();

    window.addEventListener('resize', updateEnv);

    const queries: MediaQueryList[] = [];
    if (typeof window.matchMedia === 'function') {
      for (const q of [PC_POINTER_QUERY, PC_HOVER_QUERY]) {
        try {
          const mql = window.matchMedia(q);
          if (typeof mql.addEventListener === 'function') {
            mql.addEventListener('change', updateEnv);
          } else if (typeof mql.addListener === 'function') {
            mql.addListener(updateEnv);
          }
          queries.push(mql);
        } catch {
          // Ignore matchMedia errors
        }
      }
    }

    const onPrefChange = (next: boolean) => setPrefState(next);
    prefListeners.add(onPrefChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === PC_BATTLE_PREF_KEY) {
        setPrefState(getPcBattlePreference());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('resize', updateEnv);
      window.removeEventListener('storage', onStorage);
      prefListeners.delete(onPrefChange);
      for (const mql of queries) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', updateEnv);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(updateEnv);
        }
      }
    };
  }, []);

  const setPcBattlePref = useCallback((enabled: boolean) => {
    setPcBattlePreference(enabled);
  }, []);

  return {
    isPcEnv,
    pcBattlePref,
    isPcBattle: isPcEnv && pcBattlePref,
    setPcBattlePref,
  };
}
