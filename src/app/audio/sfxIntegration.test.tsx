import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateGame, GameEventName } from '@/shared/game-interface';
import {
  createDefaultSaveData,
  FakeAuthService,
  LocalSaveBackend,
  SaveManager,
} from '@/services';
import { App } from '../App';
import {
  BOOT_DURATION_MS,
  GRID_CLOSE_MS,
  GRID_MIN_HOLD_TITLED_MS,
  GRID_OPEN_MS,
  GRID_READY_HOLD_TITLED_MS,
  SCAN_DURATION_MS,
} from '../transitions';
import {
  BgmPlayer,
  SfxSynth,
  type BgmAudioLike,
  type SfxPlayRecord,
} from './index';

function createMockAudioContext(): AudioContext {
  const makeParam = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  return {
    state: 'running',
    sampleRate: 44100,
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn((_c: number, length: number) => ({
      numberOfChannels: 1,
      length,
      getChannelData: () => new Float32Array(length),
    })),
    createGain: vi.fn(() => ({ gain: makeParam(), connect: vi.fn() })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: makeParam(),
      Q: makeParam(),
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => ({
      type: 'sine',
      frequency: makeParam(),
      detune: makeParam(),
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createBufferSource: vi.fn(() => ({
      buffer: null,
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
  } as unknown as AudioContext;
}

function createNoopBgmPlayer() {
  const factory = (url: string): BgmAudioLike => ({
    src: url,
    loop: true,
    preload: 'auto',
    volume: 0,
    currentTime: 0,
    paused: true,
    play: () => Promise.resolve(),
    pause: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  return new BgmPlayer({ createAudio: factory, baseUrl: '/' });
}

function createTestServices() {
  const auth = new FakeAuthService(0);
  const backend = new LocalSaveBackend();
  const saves = new SaveManager(backend);
  return { auth, backend, saves };
}

describe('App UI SFX Stage 2 integration', () => {
  beforeEach(() => {
    sessionStorage.clear();
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('does NOT play login_enter on auto-login session restore', async () => {
    window.location.hash = '#/login';
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
    });
    await auth.signIn('lucid@retronia.app', 'password123');

    const bgm = createNoopBgmPlayer();
    const sfx = new SfxSynth({
      createContext: createMockAudioContext,
      requireUserGesture: false,
    });
    const played: SfxPlayRecord[] = [];
    sfx.onPlay((r) => played.push(r));

    render(
      <App
        service={auth}
        saves={saves}
        isDev={true}
        disableTransitions
        bgmPlayer={bgm}
        sfxSynth={sfx}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    });

    expect(played.map((r) => r.id)).not.toContain('login_enter');
    bgm.destroy();
    sfx.destroy();
  });

  it('plays exact sequence for Login -> Home (boot) -> Field (shutter close/ready/open) -> Story (scan) and silences same-tab re-click', async () => {
    vi.useFakeTimers();
    window.location.hash = '#/login';
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
    });

    const bgm = createNoopBgmPlayer();
    const sfx = new SfxSynth({
      createContext: createMockAudioContext,
      requireUserGesture: false,
    });
    const played: SfxPlayRecord[] = [];
    sfx.onPlay((r) => played.push(r));

    render(<App service={auth} saves={saves} isDev={true} bgmPlayer={bgm} sfxSynth={sfx} />);

    // 1) Manual login -> login_enter(B) + tr_boot(C)
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'lucid@retronia.app' } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'password123' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '로그인' }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(BOOT_DURATION_MS + 60);
    });
    expect(screen.getByLabelText('메인홈 화면')).toBeInTheDocument();
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['login_enter:B', 'tr_boot:C']);

    // 2) Re-clicking active tab '홈' -> ZERO SFX!
    played.length = 0;
    const navHome = screen.getByRole('navigation', { name: '하단 내비게이션' });
    fireEvent.click(within(navHome).getByRole('button', { name: '홈' }));
    expect(played).toHaveLength(0);

    // 3) Home -> Field (② grid shutter): tr_shutter_close(B) -> tr_ready(C) -> tr_shutter_open(C), no nav overlap
    fireEvent.click(within(navHome).getByRole('button', { name: '필드' }));
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['tr_shutter_close:B']);

    act(() => {
      vi.advanceTimersByTime(GRID_CLOSE_MS + 40);
    });
    fireEvent.load(screen.getByAltText(/월드맵/));
    act(() => {
      vi.advanceTimersByTime(GRID_MIN_HOLD_TITLED_MS + 40);
    });
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual([
      'tr_shutter_close:B',
      'tr_ready:C',
    ]);

    // Advance to READY -> opening transition (lets React flush 'opening' phase just like real rAF frames)
    act(() => {
      vi.advanceTimersByTime(GRID_READY_HOLD_TITLED_MS + 40);
    });
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual([
      'tr_shutter_close:B',
      'tr_ready:C',
      'tr_shutter_open:C',
    ]);

    act(() => {
      vi.advanceTimersByTime(GRID_OPEN_MS + 60);
    });

    // 3-1) 대륙 지도에서 1구역 선택 -> select(C) + 스캔 두 번(덮기·걷기)
    played.length = 0;
    fireEvent.click(screen.getByTestId('world-zone-zone_1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(420);
    });
    fireEvent.load(screen.getByAltText(/월드맵/));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4600);
    });
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['select:C', 'tr_scan:C', 'tr_scan:C']);
    expect(screen.queryByTestId('field-zone-fx')).toBeNull();

    // 4) Field: locked node -> deny(C), open node -> select(C), close sheet -> back(B)
    played.length = 0;
    fireEvent.click(screen.getByTestId('field-node-stage_1_2'));
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['deny:C']);

    played.length = 0;
    fireEvent.click(screen.getByTestId('field-node-stage_1_1'));
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['select:C']);

    played.length = 0;
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['back:B']);

    // 5) Field -> World (① scan): tr_scan(C), no nav overlap
    played.length = 0;
    const navField = screen.getByRole('navigation', { name: '하단 내비게이션' });
    fireEvent.click(within(navField).getByRole('button', { name: '세계관' }));
    act(() => {
      vi.advanceTimersByTime(SCAN_DURATION_MS + 60);
    });
    expect(screen.getByLabelText('세계관 화면')).toBeInTheDocument();
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['tr_scan:C']);

    // 6) World -> Upgrade (① scan): tr_scan(C), navigates to /upgrade
    played.length = 0;
    const navWorld = screen.getByRole('navigation', { name: '하단 내비게이션' });
    fireEvent.click(within(navWorld).getByRole('button', { name: '강화' }));
    act(() => {
      vi.advanceTimersByTime(SCAN_DURATION_MS + 60);
    });
    expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['tr_scan:C']);

    bgm.destroy();
    sfx.destroy();
  });

  it('updates sfxVolume live while dragging slider, saves & plays tap on release, and mutes SFX with sound switch', async () => {
    window.location.hash = '#/home';
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
      settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: 50 },
    });
    await auth.signIn('lucid@retronia.app', 'password123');
    await saves.load('mock_user_lucid_retronia_app');

    const bgm = createNoopBgmPlayer();
    const sfx = new SfxSynth({
      createContext: createMockAudioContext,
      requireUserGesture: false,
      minRepeatMs: 0,
    });
    const played: SfxPlayRecord[] = [];
    sfx.onPlay((r) => played.push(r));
    const mutateSpy = vi.spyOn(saves, 'mutateAndSave');

    render(
      <App
        service={auth}
        saves={saves}
        isDev={true}
        disableTransitions
        bgmPlayer={bgm}
        sfxSynth={sfx}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('home-affection-hud')).toBeInTheDocument();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    mutateSpy.mockClear();

    // Open settings
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }));
    played.length = 0;

    const group = screen.getByTestId('settings-sound-group');
    const slider = within(group).getByTestId('settings-sfx-slider') as HTMLInputElement;
    const valueText = within(group).getByTestId('settings-sfx-value');
    const soundToggle = within(group).getByTestId('settings-sound-toggle');

    expect(slider.value).toBe('50');
    expect(valueText).toHaveTextContent('50');

    // Drag to 75 -> live update, NO save, NO tap yet
    fireEvent.change(slider, { target: { value: '75' } });
    expect(valueText).toHaveTextContent('75');
    expect(sfx.getMasterVolume()).toBe(75);
    expect(mutateSpy).not.toHaveBeenCalled();
    expect(played).toHaveLength(0);

    // Release -> saves 75 AND plays 1 tap preview!
    fireEvent.pointerUp(slider);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mutateSpy).toHaveBeenCalledTimes(1);
    expect(saves.getCached()?.settings.sfxVolume).toBe(75);
    expect(played.map((r) => r.id)).toEqual(['tap']);

    // Sound switch off -> plays toggle(off) then mutes both BGM and SFX!
    played.length = 0;
    fireEvent.click(soundToggle);
    await act(async () => {
      await Promise.resolve();
    });
    expect(played).toEqual([
      expect.objectContaining({ id: 'toggle', variant: 'B', toggleState: 'off' }),
    ]);
    expect(sfx.isMuted()).toBe(true);
    expect(sfx.play('tap')).toBe(false);

    bgm.destroy();
    sfx.destroy();
  });

  it('excludes battle gameplay controls from UI SFX while keeping pause overlay buttons audible', () => {
    window.location.hash = '#/battle?stage=stage_1_1';
    const { auth, saves } = createTestServices();
    const bgm = createNoopBgmPlayer();
    const sfx = new SfxSynth({
      createContext: createMockAudioContext,
      requireUserGesture: false,
    });
    const played: SfxPlayRecord[] = [];
    sfx.onPlay((r) => played.push(r));

    let emitPaused: (() => void) | null = null;
    let emitResumed: (() => void) | null = null;
    const mockCreateGame: CreateGame = (container) => {
      const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      emitPaused = () => {
        for (const fn of listeners.get('paused') ?? []) fn({ reason: 'user' });
      };
      emitResumed = () => {
        for (const fn of listeners.get('resumed') ?? []) fn({});
      };
      return {
        start: () => {},
        pause: () => emitPaused?.(),
        resume: () => emitResumed?.(),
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

    render(
      <App
        service={auth}
        saves={saves}
        isDev={true}
        createGameFn={mockCreateGame}
        disableTransitions
        bgmPlayer={bgm}
        sfxSynth={sfx}
      />,
    );

    // Clicking battle topbar pause button (gameplay area) -> ZERO UI SFX
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(played).toHaveLength(0);

    // Clicking pause overlay '계속하기' button -> plays back(B)
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(played.map((r) => `${r.id}:${r.variant}`)).toEqual(['back:B']);

    bgm.destroy();
    sfx.destroy();
  });
});
