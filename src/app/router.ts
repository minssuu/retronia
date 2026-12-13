import { useCallback, useEffect, useState } from 'react';
import { parseRecoveryFromHash } from '@/services/auth';

export const APP_ROUTES = [
  '/login',
  '/reset-password',
  '/prologue',
  '/home',
  '/story',
  '/battle',
  '/wardrobe',
] as const;

export type AppRoutePath = (typeof APP_ROUTES)[number];
export type DevRoutePath = '/dev/preview' | '/dev/battle-hud';
export type RoutePath = AppRoutePath | DevRoutePath;

export function normalizeRoute(rawHash: string, isDev = import.meta.env.DEV): RoutePath {
  if (parseRecoveryFromHash(rawHash)) {
    return '/reset-password';
  }

  const cleaned = rawHash.replace(/^#/, '').split('?')[0]?.trim() || '/login';
  const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;

  if (normalized === '/dev/preview' || normalized === '/dev/battle-hud') {
    return isDev ? normalized : '/login';
  }

  if ((APP_ROUTES as readonly string[]).includes(normalized)) {
    return normalized as AppRoutePath;
  }

  return '/login';
}

export function navigateTo(route: RoutePath): void {
  const targetHash = `#${route}`;
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  }
}

export function useHashRouter(isDev = import.meta.env.DEV) {
  const [route, setRoute] = useState<RoutePath>(() =>
    typeof window === 'undefined' ? '/login' : normalizeRoute(window.location.hash, isDev),
  );

  useEffect(() => {
    const sync = () => {
      const next = normalizeRoute(window.location.hash, isDev);
      setRoute(next);
      if (window.location.hash !== `#${next}`) {
        window.history.replaceState(null, '', `#${next}`);
      }
    };

    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [isDev]);

  const navigate = useCallback(
    (nextRoute: RoutePath) => {
      const resolved = normalizeRoute(`#${nextRoute}`, isDev);
      setRoute(resolved);
      navigateTo(resolved);
    },
    [isDev],
  );

  return { route, navigate };
}
