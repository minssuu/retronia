import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  buildRouteHash,
  navigateTo,
  normalizeRoute,
  parseStageIdFromHash,
  type NavigateOptions,
  type RoutePath,
} from '../router';
import { ScreenReadyContext, type ScreenReadyContextValue } from './TransitionContext';
import {
  createGridCells,
  easeInOutCubic,
  renderBootFrame,
  renderFadeFrame,
  renderGridFrame,
  renderScanFrame,
  seg,
  type GridCell,
} from './transitionCanvas';
import {
  BOOT_DURATION_MS,
  BOOT_FROM_BLACK_START_MS,
  FADE_DURATION_MS,
  FORCE_OPEN_MS,
  GRID_CLOSE_MS,
  GRID_OPEN_MS,
  GRID_READY_HOLD_TITLED_MS,
  GRID_READY_HOLD_UNTITLED_MS,
  SCAN_DURATION_MS,
  SLOW_LOADING_MS,
  getReducedMotionPreferred,
  resolveTransitionPlan,
  type NavigationSource,
  type RouteLocation,
  type TransitionPlan,
} from './transitionRules';

export interface TransitionNavigateOptions extends NavigateOptions {
  source?: NavigationSource;
}

export interface UseTransitionNavigationOptions {
  isDev: boolean;
  clearedStages: readonly string[];
  disableTransitions?: boolean;
}

interface PendingNavigation {
  to: RouteLocation;
  source: NavigationSource;
}

export type GridShutterPhase = 'closing' | 'holding' | 'ready' | 'opening';

interface ActiveTransition {
  id: number;
  from: RouteLocation;
  to: RouteLocation;
  plan: TransitionPlan;
  swapped: boolean;
  gridPhase: GridShutterPhase | null;
}

interface ActiveRuntime {
  id: number;
  plan: TransitionPlan;
  to: RouteLocation;
  startTime: number;
  startOffsetMs: number;
  swapped: boolean;
  ready: boolean;
  loadedAt: number | null;
  readyAt: number | null;
  openAt: number | null;
  openingNotified: boolean;
  explicitProgress: number | null;
  fadeReadyAt: number | null;
  cells: GridCell[];
  width: number;
  height: number;
  ctx: CanvasRenderingContext2D | null;
  ctxTried: boolean;
}

export interface TransitionLayerProps {
  active: ActiveTransition | null;
  primaryLocation: RouteLocation;
  secondaryLocation: RouteLocation | null;
  isTransitioning: boolean;
  shutterOpen: boolean;
  markReady: () => void;
  setProgress: (ratio: number) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  fromLayerRef: React.RefObject<HTMLDivElement | null>;
  toLayerRef: React.RefObject<HTMLDivElement | null>;
  rgbFromRRef: React.RefObject<SVGFEOffsetElement | null>;
  rgbFromBRef: React.RefObject<SVGFEOffsetElement | null>;
  rgbToRRef: React.RefObject<SVGFEOffsetElement | null>;
  rgbToBRef: React.RefObject<SVGFEOffsetElement | null>;
  renderScreen: (loc: RouteLocation, key: string) => ReactNode;
  /** PC 큰 화면 전투로 들어가거나 나올 때 셔터를 창 전체로 펼친다 */
  fullscreenOverlay?: boolean;
}

function getInitialLocation(isDev: boolean): RouteLocation {
  if (typeof window === 'undefined') {
    return { route: '/login', stageId: null };
  }
  const route = normalizeRoute(window.location.hash, isDev);
  const stageId = route === '/battle' ? parseStageIdFromHash(window.location.hash) : null;
  return { route, stageId };
}

function locationKey(loc: RouteLocation): string {
  const base = loc.stageId ? `${loc.route}?stage=${loc.stageId}` : loc.route;
  return loc.nonce ? `${base}#${loc.nonce}` : base;
}

function setRgbOffset(
  layer: HTMLDivElement | null,
  rEl: SVGFEOffsetElement | null,
  bEl: SVGFEOffsetElement | null,
  filterId: string,
  offset: number,
): void {
  if (!layer) return;
  if (offset < 0.3 || !rEl || !bEl) {
    if (layer.style.filter) {
      layer.style.filter = '';
    }
    return;
  }
  rEl.setAttribute('dx', offset.toFixed(2));
  bEl.setAttribute('dx', (-offset).toFixed(2));
  const target = `url(#${filterId})`;
  if (layer.style.filter !== target) {
    layer.style.filter = target;
  }
}

export function useTransitionNavigation({
  isDev,
  clearedStages,
  disableTransitions = false,
}: UseTransitionNavigationOptions) {
  const [primaryLocation, setPrimaryLocation] = useState<RouteLocation>(() =>
    getInitialLocation(isDev),
  );
  const [active, setActive] = useState<ActiveTransition | null>(null);

  const primaryRef = useRef<RouteLocation>(primaryLocation);
  primaryRef.current = primaryLocation;
  const clearedStagesRef = useRef<readonly string[]>(clearedStages);
  clearedStagesRef.current = clearedStages;
  const disableRef = useRef(disableTransitions);
  disableRef.current = disableTransitions;

  const runtimeRef = useRef<ActiveRuntime | null>(null);
  const pendingRef = useRef<PendingNavigation | null>(null);
  const rafRef = useRef<number | null>(null);
  const seqRef = useRef(0);
  const expectedHashRef = useRef<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fromLayerRef = useRef<HTMLDivElement | null>(null);
  const toLayerRef = useRef<HTMLDivElement | null>(null);
  const rgbFromRRef = useRef<SVGFEOffsetElement | null>(null);
  const rgbFromBRef = useRef<SVGFEOffsetElement | null>(null);
  const rgbToRRef = useRef<SVGFEOffsetElement | null>(null);
  const rgbToBRef = useRef<SVGFEOffsetElement | null>(null);

  const commitHash = useCallback((loc: RouteLocation) => {
    const hash = buildRouteHash(loc.route, loc.stageId ? { stageId: loc.stageId } : undefined);
    expectedHashRef.current = hash;
    navigateTo(loc.route, loc.stageId ? { stageId: loc.stageId } : undefined);
  }, []);

  const clearDomEffects = useCallback(() => {
    if (fromLayerRef.current) {
      fromLayerRef.current.style.filter = '';
      fromLayerRef.current.style.transform = '';
      fromLayerRef.current.style.clipPath = '';
    }
    if (toLayerRef.current) {
      toLayerRef.current.style.filter = '';
      toLayerRef.current.style.transform = '';
      toLayerRef.current.style.clipPath = '';
    }
  }, []);

  const startTransitionRef = useRef<(to: RouteLocation, source: NavigationSource) => void>(
    () => {},
  );

  const finishTransition = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    runtimeRef.current = null;
    clearDomEffects();
    setActive(null);

    const queued = pendingRef.current;
    pendingRef.current = null;
    if (queued) {
      // 현재 전환 종료 직후 마지막으로 보관된 이동 1개만 이어서 실행
      startTransitionRef.current(queued.to, queued.source);
    }
  }, [clearDomEffects]);

  const markReady = useCallback(() => {
    const rt = runtimeRef.current;
    if (!rt || rt.ready) return;
    rt.ready = true;
    const elapsed = performance.now() - rt.startTime + rt.startOffsetMs;
    rt.loadedAt = elapsed;
    if (rt.plan.kind === 'fade') {
      rt.fadeReadyAt = Math.max(FADE_DURATION_MS / 2, elapsed);
    }
  }, []);

  const setProgress = useCallback((ratio: number) => {
    const rt = runtimeRef.current;
    if (!rt) return;
    rt.explicitProgress = Math.max(0, Math.min(1, ratio));
  }, []);

  const runLoop = useCallback(() => {
    const rt = runtimeRef.current;
    if (!rt) return;

    const canvas = canvasRef.current;
    if (!canvas) {
      rafRef.current = window.requestAnimationFrame(runLoop);
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || window.innerWidth || 390));
    const height = Math.max(1, Math.round(rect.height || window.innerHeight || 844));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      if (rt.plan.kind === 'grid') {
        rt.cells = createGridCells(width, height);
      }
      rt.width = width;
      rt.height = height;
    }

    if (!rt.ctxTried) {
      rt.ctxTried = true;
      try {
        rt.ctx = canvas.getContext('2d');
      } catch {
        rt.ctx = null;
      }
    }
    const ctx = rt.ctx;
    const elapsed = Math.max(0, performance.now() - rt.startTime + rt.startOffsetMs);

    if (rt.plan.kind === 'scan') {
      if (elapsed >= SCAN_DURATION_MS) {
        finishTransition();
        return;
      }
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const frame = renderScanFrame(ctx, elapsed, width, height, rt.plan.scanDir);
        if (toLayerRef.current) {
          toLayerRef.current.style.clipPath = frame.clipPathTo;
        }
        // 새 화면이 다 드러나면 이전 화면은 즉시 숨김(한 프레임이라도 비쳐 보이지 않게)
        if (fromLayerRef.current) {
          fromLayerRef.current.style.visibility = frame.revealDone ? 'hidden' : '';
        }
        setRgbOffset(
          fromLayerRef.current,
          rgbFromRRef.current,
          rgbFromBRef.current,
          'rt-transition-rgb-from',
          frame.fromRgbOffset,
        );
        setRgbOffset(
          toLayerRef.current,
          rgbToRRef.current,
          rgbToBRef.current,
          'rt-transition-rgb-to',
          frame.toRgbOffset,
        );
      }
      rafRef.current = window.requestAnimationFrame(runLoop);
      return;
    }

    if (rt.plan.kind === 'grid') {
      // 420ms 닫힘 완료 시점에 라우트 교체 (이전 화면 언마운트 → 새 화면 마운트 시작)
      if (!rt.swapped && elapsed >= GRID_CLOSE_MS) {
        rt.swapped = true;
        primaryRef.current = rt.to;
        setPrimaryLocation(rt.to);
        commitHash(rt.to);
        setActive((prev) =>
          prev && prev.id === rt.id ? { ...prev, swapped: true, gridPhase: 'holding' } : prev,
        );
        if (!rt.plan.waitForReady) {
          rt.ready = true;
          rt.loadedAt = elapsed;
        }
      }

      // 15초 안전 타임아웃: 준비가 끝까지 안 와도 셔터를 강제로 열기
      const holdElapsed = elapsed - GRID_CLOSE_MS;
      if (rt.swapped && !rt.ready && holdElapsed >= FORCE_OPEN_MS) {
        rt.ready = true;
        rt.loadedAt = elapsed;
      }

      // 최소 유지 시간 + 준비 완료 충족 시 READY 전환 → 열림 예약
      if (
        rt.swapped &&
        rt.ready &&
        rt.readyAt === null &&
        holdElapsed >= rt.plan.minHoldMs
      ) {
        rt.readyAt = elapsed;
        rt.openAt =
          elapsed +
          (rt.plan.showGridTitle ? GRID_READY_HOLD_TITLED_MS : GRID_READY_HOLD_UNTITLED_MS);
        if (rt.plan.showGridTitle) {
          setActive((prev) =>
            prev && prev.id === rt.id ? { ...prev, gridPhase: 'ready' } : prev,
          );
        }
      }

      // 셔터 열림 시작 시점 통지 (BGM 페이드인 연동)
      if (rt.openAt !== null && elapsed >= rt.openAt && !rt.openingNotified) {
        rt.openingNotified = true;
        setActive((prev) => (prev && prev.id === rt.id ? { ...prev, gridPhase: 'opening' } : prev));
      }

      let finished = false;
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (rt.cells.length === 0) {
          rt.cells = createGridCells(width, height);
        }
        const res = renderGridFrame(ctx, {
          t: elapsed,
          width,
          height,
          cells: rt.cells,
          showTitle: rt.plan.showGridTitle,
          title: rt.plan.gridTitle,
          subtitle: rt.plan.gridSubtitle,
          readyAt: rt.readyAt,
          openAt: rt.openAt,
          explicitProgress: rt.explicitProgress,
          loadedAt: rt.loadedAt,
        });
        finished = res.finished;
      } else if (rt.openAt !== null && elapsed >= rt.openAt + GRID_OPEN_MS) {
        finished = true;
      }

      if (finished) {
        finishTransition();
        return;
      }
      rafRef.current = window.requestAnimationFrame(runLoop);
      return;
    }

    if (rt.plan.kind === 'boot') {
      if (elapsed >= BOOT_DURATION_MS) {
        finishTransition();
        return;
      }

      if (!rt.swapped && elapsed >= BOOT_FROM_BLACK_START_MS) {
        rt.swapped = true;
        primaryRef.current = rt.to;
        setPrimaryLocation(rt.to);
        commitHash(rt.to);
        setActive((prev) => (prev && prev.id === rt.id ? { ...prev, swapped: true } : prev));
      }

      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const frame = renderBootFrame(ctx, elapsed, width, height, rt.plan.bootFromBlack);
        const activeLayer = toLayerRef.current;
        if (activeLayer) {
          if (frame.phase === 'off' || frame.phase === 'on') {
            activeLayer.style.transform = `scale(${frame.scaleX.toFixed(4)}, ${frame.scaleY.toFixed(4)})`;
          } else {
            activeLayer.style.transform = 'scale(0.01, 0.005)';
          }
          setRgbOffset(
            activeLayer,
            rgbToRRef.current,
            rgbToBRef.current,
            'rt-transition-rgb-to',
            frame.rgbOffset,
          );
        }
      }
      rafRef.current = window.requestAnimationFrame(runLoop);
      return;
    }

    if (rt.plan.kind === 'fade') {
      const half = FADE_DURATION_MS / 2;
      if (!rt.swapped && elapsed >= half) {
        rt.swapped = true;
        primaryRef.current = rt.to;
        setPrimaryLocation(rt.to);
        commitHash(rt.to);
        setActive((prev) => (prev && prev.id === rt.id ? { ...prev, swapped: true } : prev));
        if (!rt.plan.waitForReady) {
          rt.ready = true;
          rt.fadeReadyAt = elapsed;
        }
      }

      const waitElapsed = elapsed - half;
      if (rt.swapped && !rt.ready && waitElapsed >= FORCE_OPEN_MS) {
        rt.ready = true;
        rt.fadeReadyAt = elapsed;
      }

      let alpha = 1;
      if (elapsed < half) {
        alpha = easeInOutCubic(seg(elapsed, 0, half));
      } else if (rt.ready && rt.fadeReadyAt !== null) {
        const outP = seg(elapsed, rt.fadeReadyAt, rt.fadeReadyAt + half);
        if (outP >= 1) {
          finishTransition();
          return;
        }
        alpha = 1 - easeInOutCubic(outP);
      }

      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderFadeFrame(ctx, alpha, width, height, !rt.ready && waitElapsed >= SLOW_LOADING_MS);
      }
      rafRef.current = window.requestAnimationFrame(runLoop);
    }
  }, [commitHash, finishTransition]);

  const startTransition = useCallback(
    (to: RouteLocation, source: NavigationSource) => {
      const from = primaryRef.current;

      // 전환 중 들어온 새 이동은 마지막 1개만 보관
      if (runtimeRef.current) {
        pendingRef.current = { to, source };
        return;
      }

      if (disableRef.current) {
        primaryRef.current = to;
        setPrimaryLocation(to);
        commitHash(to);
        return;
      }

      const plan = resolveTransitionPlan({
        from,
        to,
        source,
        reducedMotion: getReducedMotionPreferred(),
        clearedStages: clearedStagesRef.current,
      });

      if (plan.kind === 'none') {
        primaryRef.current = to;
        setPrimaryLocation(to);
        commitHash(to);
        return;
      }

      const id = ++seqRef.current;
      const startOffsetMs = plan.kind === 'boot' && plan.bootFromBlack ? BOOT_FROM_BLACK_START_MS : 0;
      const immediateSwap = plan.kind === 'scan' || (plan.kind === 'boot' && plan.bootFromBlack);

      if (immediateSwap) {
        primaryRef.current = to;
        setPrimaryLocation(to);
        commitHash(to);
      }

      const runtime: ActiveRuntime = {
        id,
        plan,
        to,
        startTime: performance.now(),
        startOffsetMs,
        swapped: immediateSwap,
        ready: !plan.waitForReady,
        loadedAt: !plan.waitForReady ? startOffsetMs : null,
        readyAt: null,
        openAt: null,
        openingNotified: false,
        explicitProgress: null,
        fadeReadyAt: null,
        cells: [],
        width: 390,
        height: 844,
        ctx: null,
        ctxTried: false,
      };
      runtimeRef.current = runtime;

      setActive({
        id,
        from,
        to,
        plan,
        swapped: immediateSwap,
        gridPhase: plan.kind === 'grid' ? 'closing' : null,
      });

      rafRef.current = window.requestAnimationFrame(runLoop);
    },
    [commitHash, runLoop],
  );

  startTransitionRef.current = startTransition;

  // 외부 해시 변경(브라우저 뒤로가기·직접 URL 변경) 감지
  useEffect(() => {
    const syncCanonicalInitial = () => {
      const loc = getInitialLocation(isDev);
      const canonical = buildRouteHash(
        loc.route,
        loc.stageId ? { stageId: loc.stageId } : undefined,
      );
      expectedHashRef.current = canonical;
      if (window.location.hash !== canonical) {
        window.history.replaceState(null, '', canonical);
      }
    };
    syncCanonicalInitial();

    const handleHashChange = () => {
      const rawHash = window.location.hash;
      if (expectedHashRef.current && rawHash === expectedHashRef.current) {
        return;
      }
      const nextRoute = normalizeRoute(rawHash, isDev);
      const nextStageId = nextRoute === '/battle' ? parseStageIdFromHash(rawHash) : null;
      const canonical = buildRouteHash(
        nextRoute,
        nextStageId ? { stageId: nextStageId } : undefined,
      );
      expectedHashRef.current = canonical;
      if (rawHash !== canonical) {
        window.history.replaceState(null, '', canonical);
      }
      startTransitionRef.current({ route: nextRoute, stageId: nextStageId }, 'hashchange');
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [isDev]);

  // 언마운트 시 애니메이션 루프 정리
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      runtimeRef.current = null;
    };
  }, []);

  const navigate = useCallback(
    (nextRoute: RoutePath, options?: TransitionNavigateOptions) => {
      const resolved = normalizeRoute(`#${nextRoute}`, isDev);
      const resolvedStageId = resolved === '/battle' ? (options?.stageId ?? null) : null;
      const source: NavigationSource = options?.source ?? 'navigate';
      startTransition(
        {
          route: resolved,
          stageId: resolvedStageId,
          // 재도전: 같은 전투를 로딩 셔터를 거쳐 새로 띄운다
          ...(source === 'retry' ? { nonce: Date.now() } : {}),
        },
        source,
      );
    },
    [isDev, startTransition],
  );

  const isTransitioning = active !== null;
  const shutterOpen = active === null;
  const secondaryLocation = active && active.plan.kind === 'scan' ? active.from : null;

  return {
    route: primaryLocation.route,
    stageId: primaryLocation.stageId,
    primaryLocation,
    secondaryLocation,
    active,
    isTransitioning,
    shutterOpen,
    navigate,
    markReady,
    setProgress,
    canvasRef,
    fromLayerRef,
    toLayerRef,
    rgbFromRRef,
    rgbFromBRef,
    rgbToRRef,
    rgbToBRef,
  };
}

export function TransitionLayer({
  active,
  primaryLocation,
  secondaryLocation,
  isTransitioning,
  shutterOpen,
  markReady,
  setProgress,
  canvasRef,
  fromLayerRef,
  toLayerRef,
  rgbFromRRef,
  rgbFromBRef,
  rgbToRRef,
  rgbToBRef,
  renderScreen,
  fullscreenOverlay = false,
}: TransitionLayerProps) {
  const readyCtxValue = useMemo<ScreenReadyContextValue>(
    () => ({
      markReady,
      setProgress,
      isTransitioning,
      shutterOpen,
    }),
    [markReady, setProgress, isTransitioning, shutterOpen],
  );

  const isScan = active?.plan.kind === 'scan';
  const isBoot = active?.plan.kind === 'boot';

  return (
    <ScreenReadyContext.Provider value={readyCtxValue}>
      <svg className="rt-transition-svg-defs" aria-hidden="true">
        <defs>
          <filter
            id="rt-transition-rgb-from"
            x="-4%"
            y="0%"
            width="108%"
            height="100%"
            colorInterpolationFilters="sRGB"
          >
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="r"
            />
            <feOffset ref={rgbFromRRef} in="r" dx="0" dy="0" result="rShift" />
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="g"
            />
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
              result="b"
            />
            <feOffset ref={rgbFromBRef} in="b" dx="0" dy="0" result="bShift" />
            <feBlend in="rShift" in2="g" mode="screen" result="rg" />
            <feBlend in="rg" in2="bShift" mode="screen" />
          </filter>
          <filter
            id="rt-transition-rgb-to"
            x="-4%"
            y="0%"
            width="108%"
            height="100%"
            colorInterpolationFilters="sRGB"
          >
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="r"
            />
            <feOffset ref={rgbToRRef} in="r" dx="0" dy="0" result="rShift" />
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="g"
            />
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
              result="b"
            />
            <feOffset ref={rgbToBRef} in="b" dx="0" dy="0" result="bShift" />
            <feBlend in="rShift" in2="g" mode="screen" result="rg" />
            <feBlend in="rg" in2="bShift" mode="screen" />
          </filter>
        </defs>
      </svg>

      <div
        className={`rt-transition-stage ${isBoot ? 'rt-transition-stage--boot' : ''}`.trim()}
        data-transitioning={isTransitioning ? 'true' : 'false'}
        data-transition-kind={active?.plan.kind ?? 'none'}
      >
        {/* ① 스캔 전환 중에만 이전 화면을 아래 레이어에 유지 */}
        {isScan && secondaryLocation && (
          <div
            ref={fromLayerRef}
            className="rt-transition-pane rt-transition-pane--from"
            aria-hidden="true"
            data-testid="transition-pane-from"
          >
            {renderScreen(secondaryLocation, `from:${locationKey(secondaryLocation)}`)}
          </div>
        )}

        {/* 주 화면 레이어 */}
        <div
          ref={toLayerRef}
          className={`rt-transition-pane ${
            isScan
              ? active?.plan.scanDir === -1
                ? 'rt-transition-pane--to rt-transition-pane--to-rev'
                : 'rt-transition-pane--to rt-transition-pane--to-fwd'
              : ''
          } ${isBoot && active?.plan.bootFromBlack ? 'rt-transition-pane--boot-black' : ''}`.trim()}
          data-testid="transition-pane-primary"
        >
          {renderScreen(primaryLocation, `primary:${locationKey(primaryLocation)}`)}
        </div>
      </div>

      {/* 최상단 고정 전환 레이어: 모든 입력 차단 + 캔버스 연출 */}
      {isTransitioning && active && (
        <div
          className={`rt-transition-overlay ${fullscreenOverlay ? 'rt-transition-overlay--full' : ''}`.trim()}
          role="presentation"
          data-testid="transition-overlay"
          data-transition-kind={active.plan.kind}
          data-scan-dir={active.plan.kind === 'scan' ? String(active.plan.scanDir) : undefined}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <canvas
            ref={canvasRef}
            className="rt-transition-overlay__canvas"
            data-testid="transition-canvas"
          />
        </div>
      )}
    </ScreenReadyContext.Provider>
  );
}
