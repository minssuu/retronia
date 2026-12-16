import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateGame, GameEventName } from '@/shared/game-interface';
import { FakeAuthService, LocalSaveBackend, SaveManager } from '@/services';
import { App } from '../App';
import { renderGridFrame, createGridCells } from './transitionCanvas';
import {
  FADE_DURATION_MS,
  FORCE_OPEN_MS,
  GRID_CLOSE_MS,
  GRID_MIN_HOLD_TITLED_MS,
  GRID_MIN_HOLD_UNTITLED_MS,
  GRID_OPEN_MS,
  GRID_READY_HOLD_TITLED_MS,
  SCAN_DURATION_MS,
  SLOW_LOADING_MS,
  resolveTransitionPlan,
} from './transitionRules';
import { TransitionLayer, useTransitionNavigation } from './TransitionHost';
import type { RoutePath } from '../router';

function createTestServices() {
  const auth = new FakeAuthService(0);
  const backend = new LocalSaveBackend();
  const saves = new SaveManager(backend);
  return { auth, backend, saves };
}

function mockMatchMedia(reduced: boolean) {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reduced : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  return () => {
    window.matchMedia = original;
  };
}

describe('resolveTransitionPlan (TRANSITIONS.md 표 1)', () => {
  it('maps menu routes to ① scan with forward/reverse direction based on tab order & hashchange', () => {
    const fwd = resolveTransitionPlan({
      from: { route: '/home', stageId: null },
      to: { route: '/story', stageId: null },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(fwd.kind).toBe('scan');
    expect(fwd.scanDir).toBe(1);

    const fwd2 = resolveTransitionPlan({
      from: { route: '/story', stageId: null },
      to: { route: '/wardrobe', stageId: null },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(fwd2.kind).toBe('scan');
    expect(fwd2.scanDir).toBe(1);

    const revTab = resolveTransitionPlan({
      from: { route: '/wardrobe', stageId: null },
      to: { route: '/home', stageId: null },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(revTab.kind).toBe('scan');
    expect(revTab.scanDir).toBe(-1);

    const revBack = resolveTransitionPlan({
      from: { route: '/home', stageId: null },
      to: { route: '/story', stageId: null },
      source: 'hashchange',
      reducedMotion: false,
    });
    expect(revBack.kind).toBe('scan');
    expect(revBack.scanDir).toBe(-1);
  });

  it('maps /field and /battle entry to ② grid shutter with title/subtitle and 900ms min hold', () => {
    const toFieldZone1 = resolveTransitionPlan({
      from: { route: '/home', stageId: null },
      to: { route: '/field', stageId: null },
      source: 'navigate',
      reducedMotion: false,
      clearedStages: [],
    });
    expect(toFieldZone1.kind).toBe('grid');
    expect(toFieldZone1.showGridTitle).toBe(true);
    expect(toFieldZone1.gridTitle).toBe('ZONE 01');
    expect(toFieldZone1.gridSubtitle).toBe('로그의 영지');
    expect(toFieldZone1.minHoldMs).toBe(GRID_MIN_HOLD_TITLED_MS);
    expect(toFieldZone1.waitForReady).toBe(true);

    const toFieldZone2 = resolveTransitionPlan({
      from: { route: '/home', stageId: null },
      to: { route: '/field', stageId: null },
      source: 'navigate',
      reducedMotion: false,
      clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5'],
    });
    expect(toFieldZone2.gridTitle).toBe('ZONE 02');
    expect(toFieldZone2.gridSubtitle).toBe('크랙의 구역');

    const toBattle12 = resolveTransitionPlan({
      from: { route: '/story', stageId: null },
      to: { route: '/battle', stageId: 'stage_1_2' },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(toBattle12.kind).toBe('grid');
    expect(toBattle12.showGridTitle).toBe(true);
    expect(toBattle12.gridTitle).toBe('STAGE 1-2');
    expect(toBattle12.gridSubtitle).toBe('눈 절벽');
    expect(toBattle12.minHoldMs).toBe(GRID_MIN_HOLD_TITLED_MS);
    expect(toBattle12.waitForReady).toBe(true);

    const prologueToBattle = resolveTransitionPlan({
      from: { route: '/prologue', stageId: null },
      to: { route: '/battle', stageId: 'stage_1_1' },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(prologueToBattle.kind).toBe('grid');
    expect(prologueToBattle.gridTitle).toBe('STAGE 1-1');
  });

  it('maps leaving /battle to titleless ② grid shutter with 300ms min hold', () => {
    const battleToStory = resolveTransitionPlan({
      from: { route: '/battle', stageId: 'stage_1_1' },
      to: { route: '/story', stageId: null },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(battleToStory.kind).toBe('grid');
    expect(battleToStory.showGridTitle).toBe(false);
    expect(battleToStory.minHoldMs).toBe(GRID_MIN_HOLD_UNTITLED_MS);
    expect(battleToStory.waitForReady).toBe(false);

    const battleToField = resolveTransitionPlan({
      from: { route: '/battle', stageId: 'stage_1_1' },
      to: { route: '/field', stageId: null },
      source: 'navigate',
      reducedMotion: false,
    });
    expect(battleToField.kind).toBe('grid');
    expect(battleToField.showGridTitle).toBe(false);
    expect(battleToField.minHoldMs).toBe(GRID_MIN_HOLD_UNTITLED_MS);
    expect(battleToField.waitForReady).toBe(true);
  });

  it('maps login & startup session restore to ③ boot sequence', () => {
    const loginToHome = resolveTransitionPlan({
      from: { route: '/login', stageId: null },
      to: { route: '/home', stageId: null },
      source: 'login',
      reducedMotion: false,
    });
    expect(loginToHome.kind).toBe('boot');
    expect(loginToHome.bootFromBlack).toBe(false);

    const loginToPrologue = resolveTransitionPlan({
      from: { route: '/login', stageId: null },
      to: { route: '/prologue', stageId: null },
      source: 'login',
      reducedMotion: false,
    });
    expect(loginToPrologue.kind).toBe('boot');
    expect(loginToPrologue.bootFromBlack).toBe(false);

    const restoreToHome = resolveTransitionPlan({
      from: { route: '/login', stageId: null },
      to: { route: '/home', stageId: null },
      source: 'session-restore',
      reducedMotion: false,
    });
    expect(restoreToHome.kind).toBe('boot');
    expect(restoreToHome.bootFromBlack).toBe(true);
  });

  it('replaces animations with fade under prefers-reduced-motion and skips excluded routes', () => {
    const reducedScan = resolveTransitionPlan({
      from: { route: '/home', stageId: null },
      to: { route: '/story', stageId: null },
      source: 'navigate',
      reducedMotion: true,
    });
    expect(reducedScan.kind).toBe('fade');
    expect(reducedScan.waitForReady).toBe(false);

    const reducedBattle = resolveTransitionPlan({
      from: { route: '/story', stageId: null },
      to: { route: '/battle', stageId: 'stage_1_1' },
      source: 'navigate',
      reducedMotion: true,
    });
    expect(reducedBattle.kind).toBe('fade');
    expect(reducedBattle.waitForReady).toBe(true);

    for (const excluded of ['/reset-password', '/dev/preview', '/dev/battle-hud'] as RoutePath[]) {
      const plan = resolveTransitionPlan({
        from: { route: '/home', stageId: null },
        to: { route: excluded, stageId: null },
        source: 'navigate',
        reducedMotion: false,
      });
      expect(plan.kind).toBe('none');
    }
  });
});

describe('Transition integration (BattleScreen delayed start, input blocking & queue, reduced motion, timeouts)', () => {
  let restoreMatchMedia: (() => void) | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    restoreMatchMedia = mockMatchMedia(false);
    sessionStorage.clear();
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
  });

  afterEach(() => {
    cleanup();
    restoreMatchMedia?.();
    restoreMatchMedia = null;
    vi.useRealTimers();
  });

  it('defers BattleScreen game.start() until grid shutter finishes opening, and never mounts story & battle together', () => {
    window.location.hash = '#/story';
    const { auth, saves } = createTestServices();

    let startCount = 0;
    let emitReady: (() => void) | null = null;
    const mockCreateGame: CreateGame = (container) => {
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      emitReady = () => {
        for (const fn of listeners.get('ready') ?? []) fn(undefined);
      };
      return {
        start: () => {
          startCount += 1;
        },
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on(name, handler) {
          const set = listeners.get(name) ?? new Set();
          set.add(handler as (e: unknown) => void);
          listeners.set(name, set);
          return () => set.delete(handler as (e: unknown) => void);
        },
      };
    };

    render(<App service={auth} saves={saves} isDev={true} createGameFn={mockCreateGame} />);
    expect(screen.getByLabelText('스토리 맵 화면')).toBeInTheDocument();

    // Click stage 1-1 card -> starts ② grid shutter
    const cards = screen.getAllByRole('listitem');
    fireEvent.click(cards[0]!);

    expect(screen.getByTestId('transition-overlay')).toHaveAttribute('data-transition-kind', 'grid');
    // Before 420ms close completes: BattleScreen must NOT mount yet
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByLabelText('스토리 맵 화면')).toBeInTheDocument();
    expect(screen.queryByLabelText('전투 화면')).not.toBeInTheDocument();
    expect(startCount).toBe(0);

    // After 420ms close: StoryMapScreen unmounts and BattleScreen mounts behind opaque shutter
    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(screen.queryByLabelText('스토리 맵 화면')).not.toBeInTheDocument();
    expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    expect(startCount).toBe(0);

    // Game emits ready at ~500ms: start() MUST still wait for min hold (900ms) + READY (220ms) + open (520ms)
    act(() => {
      emitReady?.();
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByTestId('transition-overlay')).toBeInTheDocument();
    expect(startCount).toBe(0);

    // Advance past min hold (900ms) + READY (220ms) + open (520ms)
    act(() => {
      vi.advanceTimersByTime(GRID_MIN_HOLD_TITLED_MS + GRID_READY_HOLD_TITLED_MS + GRID_OPEN_MS + 100);
    });

    expect(screen.queryByTestId('transition-overlay')).not.toBeInTheDocument();
    expect(startCount).toBe(1);
  });

  it('calls BattleScreen game.start() immediately on ready during direct URL entry without transition', () => {
    window.location.hash = '#/battle?stage=stage_1_1';
    const { auth, saves } = createTestServices();
    let startCount = 0;
    let emitReady: (() => void) | null = null;
    const mockCreateGame: CreateGame = (container) => {
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      emitReady = () => {
        for (const fn of listeners.get('ready') ?? []) fn(undefined);
      };
      return {
        start: () => {
          startCount += 1;
        },
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on(name, handler) {
          const set = listeners.get(name) ?? new Set();
          set.add(handler as (e: unknown) => void);
          listeners.set(name, set);
          return () => set.delete(handler as (e: unknown) => void);
        },
      };
    };

    render(<App service={auth} saves={saves} isDev={true} createGameFn={mockCreateGame} />);
    expect(screen.getByLabelText('전투 화면')).toBeInTheDocument();
    expect(screen.queryByTestId('transition-overlay')).not.toBeInTheDocument();
    act(() => {
      emitReady?.();
    });
    expect(startCount).toBe(1);
  });

  it('blocks clicks during transition and queues only the last 1 navigation on rapid taps', () => {
    window.location.hash = '#/home';
    const visited: RoutePath[] = [];

    function Harness() {
      const nav = useTransitionNavigation({ isDev: true, clearedStages: [] });
      return (
        <div>
          <TransitionLayer
            active={nav.active}
            primaryLocation={nav.primaryLocation}
            secondaryLocation={nav.secondaryLocation}
            isTransitioning={nav.isTransitioning}
            shutterOpen={nav.shutterOpen}
            markReady={nav.markReady}
            setProgress={nav.setProgress}
            canvasRef={nav.canvasRef}
            fromLayerRef={nav.fromLayerRef}
            toLayerRef={nav.toLayerRef}
            rgbFromRRef={nav.rgbFromRRef}
            rgbFromBRef={nav.rgbFromBRef}
            rgbToRRef={nav.rgbToRRef}
            rgbToBRef={nav.rgbToBRef}
            renderScreen={(loc, key) => {
              if (key.startsWith('primary:') && visited[visited.length - 1] !== loc.route) {
                visited.push(loc.route);
              }
              return <div key={key} data-testid={`screen-${loc.route}`}>{loc.route}</div>;
            }}
          />
          <button type="button" onClick={() => nav.navigate('/story')}>go-story</button>
          <button type="button" onClick={() => nav.navigate('/wardrobe')}>go-wardrobe</button>
          <button type="button" onClick={() => nav.navigate('/home')}>go-home</button>
        </div>
      );
    }

    render(<Harness />);
    expect(visited).toEqual(['/home']);

    // Start first scan transition: /home -> /story (480ms)
    fireEvent.click(screen.getByText('go-story'));
    const overlay = screen.getByTestId('transition-overlay');
    expect(overlay).toHaveAttribute('data-transition-kind', 'scan');

    // Overlay intercepts pointer/click events so underlying buttons cannot be clicked
    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    overlay.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);

    // Rapid programmatic navigations while transitioning: /wardrobe then /home
    // Only the last 1 (/home) should execute after /story finishes!
    fireEvent.click(screen.getByText('go-wardrobe'));
    fireEvent.click(screen.getByText('go-home'));

    // Finish first scan transition (480ms) -> should immediately start queued /home transition (skipping /wardrobe!)
    act(() => {
      vi.advanceTimersByTime(SCAN_DURATION_MS + 40);
    });
    expect(screen.getByTestId('transition-overlay')).toHaveAttribute('data-transition-kind', 'scan');
    expect(screen.getByTestId('transition-overlay')).toHaveAttribute('data-scan-dir', '-1');

    // Finish queued transition
    act(() => {
      vi.advanceTimersByTime(SCAN_DURATION_MS + 40);
    });
    expect(screen.queryByTestId('transition-overlay')).not.toBeInTheDocument();
    expect(visited).toEqual(['/home', '/story', '/home']);
    expect(visited).not.toContain('/wardrobe');
  });

  it('uses 240ms fade when prefers-reduced-motion: reduce is active', () => {
    restoreMatchMedia?.();
    restoreMatchMedia = mockMatchMedia(true);
    window.location.hash = '#/home';
    const { auth, saves } = createTestServices();

    render(<App service={auth} saves={saves} isDev={true} />);
    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    fireEvent.click(within(nav).getByRole('button', { name: '스토리' }));

    expect(screen.getByTestId('transition-overlay')).toHaveAttribute('data-transition-kind', 'fade');

    act(() => {
      vi.advanceTimersByTime(FADE_DURATION_MS + 60);
    });
    expect(screen.queryByTestId('transition-overlay')).not.toBeInTheDocument();
    expect(screen.getByLabelText('스토리 맵 화면')).toBeInTheDocument();
  });

  it('shows slow-loading message after 8s and force-opens shutter after 15s if ready never arrives', () => {
    // 1) Verify renderGridFrame draws "연결이 느려요…" after 8s wait
    const drawnTexts: string[] = [];
    const mockCtx = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn((text: string) => {
        drawnTexts.push(text);
      }),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      shadowColor: '',
      shadowBlur: 0,
    } as unknown as CanvasRenderingContext2D;

    const cells = createGridCells(390, 844);
    renderGridFrame(mockCtx, {
      t: GRID_CLOSE_MS + SLOW_LOADING_MS + 200,
      width: 390,
      height: 844,
      cells,
      showTitle: true,
      title: 'STAGE 1-1',
      subtitle: '무너지는 외벽',
      readyAt: null,
      openAt: null,
      explicitProgress: null,
      loadedAt: null,
    });
    expect(drawnTexts).toContain('연결이 느려요…');

    // 2) Verify 15s safety timeout force-opens shutter even if ready never arrives
    window.location.hash = '#/story';
    const { auth, saves } = createTestServices();
    let startCount = 0;
    let emitLateReady: (() => void) | null = null;
    const silentCreateGame: CreateGame = (container) => {
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      emitLateReady = () => {
        for (const fn of listeners.get('ready') ?? []) fn(undefined);
      };
      return {
        start: () => {
          startCount += 1;
        },
        pause: () => {},
        resume: () => {},
        resize: () => {},
        input: () => {},
        dialogueDone: () => {},
        destroy: () => canvas.remove(),
        on(name, handler) {
          const set = listeners.get(name) ?? new Set();
          set.add(handler as (e: unknown) => void);
          listeners.set(name, set);
          return () => set.delete(handler as (e: unknown) => void);
        },
      };
    };

    render(<App service={auth} saves={saves} isDev={true} createGameFn={silentCreateGame} />);
    const cards = screen.getAllByRole('listitem');
    fireEvent.click(cards[0]!);

    // At 10s (still < 15s), shutter must remain closed
    act(() => {
      vi.advanceTimersByTime(GRID_CLOSE_MS + 10_000);
    });
    expect(screen.getByTestId('transition-overlay')).toBeInTheDocument();
    expect(startCount).toBe(0);

    // Past 15s + READY + open -> shutter force-opens cleanly!
    act(() => {
      vi.advanceTimersByTime(FORCE_OPEN_MS - 10_000 + GRID_READY_HOLD_TITLED_MS + GRID_OPEN_MS + 120);
    });
    expect(screen.queryByTestId('transition-overlay')).not.toBeInTheDocument();

    // If ready arrives afterwards, game.start() runs immediately since shutter is open
    act(() => {
      emitLateReady?.();
    });
    expect(startCount).toBe(1);
  });
});
