import { useCallback, useEffect, useState } from 'react';
import { parseRecoveryFromHash } from '@/services/auth';

export const APP_ROUTES = [
  '/login',
  '/reset-password',
  '/prologue',
  '/home',
  '/world',
  '/field',
  '/battle',
  '/shop',
  '/upgrade',
] as const;

export type AppRoutePath = (typeof APP_ROUTES)[number];
export type DevRoutePath = '/dev/preview' | '/dev/battle-hud' | '/dev/zone4';
export type RoutePath = AppRoutePath | DevRoutePath;

export interface NavigateOptions {
  stageId?: string | null;
}

export function normalizeRoute(rawHash: string, isDev = import.meta.env.DEV): RoutePath {
  if (parseRecoveryFromHash(rawHash)) {
    return '/reset-password';
  }

  const cleaned = rawHash.replace(/^#/, '').split('?')[0]?.trim() || '/login';
  const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;

  if (normalized === '/wardrobe') {
    return '/shop';
  }

  if (normalized === '/story') {
    return '/world';
  }

  if (normalized === '/dev/preview' || normalized === '/dev/battle-hud' || normalized === '/dev/zone4') {
    return isDev ? normalized : '/login';
  }

  if ((APP_ROUTES as readonly string[]).includes(normalized)) {
    return normalized as AppRoutePath;
  }

  return '/login';
}

export function parseStageIdFromHash(rawHash: string): string | null {
  const withoutHash = rawHash.replace(/^#/, '');
  const queryIndex = withoutHash.indexOf('?');
  if (queryIndex < 0) return null;
  const params = new URLSearchParams(withoutHash.slice(queryIndex + 1));
  const stage = params.get('stage')?.trim();
  return stage ? stage : null;
}

export function buildRouteHash(route: RoutePath, options?: NavigateOptions): string {
  if (route === '/battle' && options?.stageId) {
    const params = new URLSearchParams({ stage: options.stageId });
    return `#${route}?${params.toString()}`;
  }
  return `#${route}`;
}

export function navigateTo(route: RoutePath, options?: NavigateOptions): void {
  const targetHash = buildRouteHash(route, options);
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  }
}

export function useHashRouter(isDev = import.meta.env.DEV) {
  const [route, setRoute] = useState<RoutePath>(() =>
    typeof window === 'undefined' ? '/login' : normalizeRoute(window.location.hash, isDev),
  );
  const [stageId, setStageId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const initialRoute = normalizeRoute(window.location.hash, isDev);
    return initialRoute === '/battle' ? parseStageIdFromHash(window.location.hash) : null;
  });

  useEffect(() => {
    const sync = () => {
      const next = normalizeRoute(window.location.hash, isDev);
      const nextStageId = next === '/battle' ? parseStageIdFromHash(window.location.hash) : null;
      setRoute(next);
      setStageId(nextStageId);

      const canonicalHash = buildRouteHash(next, nextStageId ? { stageId: nextStageId } : undefined);
      if (window.location.hash !== canonicalHash) {
        window.history.replaceState(null, '', canonicalHash);
      }
    };

    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [isDev]);

  const navigate = useCallback(
    (nextRoute: RoutePath, options?: NavigateOptions) => {
      const resolved = normalizeRoute(`#${nextRoute}`, isDev);
      const resolvedStageId = resolved === '/battle' ? (options?.stageId ?? null) : null;
      setRoute(resolved);
      setStageId(resolvedStageId);
      navigateTo(resolved, resolvedStageId ? { stageId: resolvedStageId } : undefined);
    },
    [isDev],
  );

  return { route, stageId, navigate };
}
