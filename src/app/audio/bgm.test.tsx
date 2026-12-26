import { NULL_EXIT_MS } from '@/app/world/NullExitRift';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateGame, GameEventName } from '@/shared/game-interface';
import {
  createDefaultSaveData,
  DEFAULT_BGM_VOLUME,
  FakeAuthService,
  LocalSaveBackend,
  SaveManager,
} from '@/services';
import { App } from '../App';
import {
  GRID_CLOSE_MS,
  GRID_MIN_HOLD_TITLED_MS,
  GRID_READY_HOLD_TITLED_MS,
} from '../transitions';
import {
  BGM_CROSSFADE_MS,
  BGM_TRACK_AVAILABLE,
  BGM_TRACK_FILES,
  BgmPlayer,
  computeBgmGain,
  getBgmTrackUrl,
  resolveBgmTrack,
  type BgmAudioLike,
} from './index';

class FakeAudio implements BgmAudioLike {
  src: string;
  loop = false;
  preload = '';
  volume = 1;
  currentTime = 0;
  paused = true;
  playCalls = 0;
  pauseCalls = 0;
  rejectPlayOnce = false;
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  constructor(url: string) {
    this.src = url;
  }

  play(): Promise<void> {
    this.playCalls += 1;
    if (this.rejectPlayOnce) {
      this.rejectPlayOnce = false;
      return Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'));
    }
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string): void {
    const event = new Event(type);
    for (const listener of this.listeners.get(type) ?? []) {
      if (typeof listener === 'function') listener(event);
      else listener.handleEvent(event);
    }
  }
}

function createFakeAudioPool(options?: { rejectFirstPlay?: boolean }) {
  const created: FakeAudio[] = [];
  let rejectPending = Boolean(options?.rejectFirstPlay);
  const factory = (url: string): BgmAudioLike => {
    const audio = new FakeAudio(url);
    if (rejectPending) {
      audio.rejectPlayOnce = true;
      rejectPending = false;
    }
    created.push(audio);
    return audio;
  };
  return { created, factory };
}

function createTestServices() {
  const auth = new FakeAuthService(0);
  const backend = new LocalSaveBackend();
  const saves = new SaveManager(backend);
  return { auth, backend, saves };
}

describe('resolveBgmTrack (전체 매핑 표)', () => {
  it('maps /home by featured companion (crack -> home_crack, log/other -> home_log)', () => {
    expect(resolveBgmTrack({ route: '/home', featuredCompanion: 'log' })).toBe('home_log');
    expect(resolveBgmTrack({ route: '/home', featuredCompanion: 'crack' })).toBe('home_crack');
    expect(resolveBgmTrack({ route: '/home', featuredCompanion: 'cache' })).toBe('home_cache');
    expect(resolveBgmTrack({ route: '/home', featuredCompanion: 'tilt' })).toBe('home_tilt');
    expect(resolveBgmTrack({ route: '/home', featuredCompanion: null })).toBe('home_log');
  });

  it('maps /field by active zone (zone_1 -> map_zone1, zone_2 -> map_zone2)', () => {
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: 'zone_1' })).toBe('map_zone1');
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: 'zone_2' })).toBe('map_zone2');
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: null })).toBe('map_zone1');
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: 'zone_3' })).toBe('map_zone3');
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: 'zone_4' })).toBe('map_zone4');
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: 'zone_5' })).toBe('map_zone5');
    expect(resolveBgmTrack({ route: '/field', activeFieldZoneId: 'world' })).toBe('world');
  });

  it('maps /battle by stage zone prefix (stage_1_* -> battle_zone1, stage_2_* -> battle_zone2)', () => {
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_1_1' })).toBe('battle_zone1');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_1_4' })).toBe('battle_zone1');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_2_1' })).toBe('battle_zone2');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_2_4' })).toBe('battle_zone2');
    expect(resolveBgmTrack({ route: '/battle', stageId: null })).toBe('battle_zone1');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_4_1' })).toBe('battle_zone4');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_3_1' })).toBe('battle_zone3');
    for (const stageId of ['stage_5_1', 'stage_5_2', 'stage_5_3', 'stage_5_4']) {
      expect(resolveBgmTrack({ route: '/battle', stageId })).toBe('battle_zone5');
    }
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_5_5' })).toBe('battle_final');
    for (const boss of ['stage_1_5', 'stage_2_5', 'stage_3_5', 'stage_4_5']) {
      expect(resolveBgmTrack({ route: '/battle', stageId: boss })).toBe('battle_boss');
    }
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_4_5', battleResult: 'clear' })).toBe('result_clear');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_3_2', battleResult: 'fail' })).toBe('result_fail');
    expect(resolveBgmTrack({ route: '/battle', stageId: 'stage_3_2', battleResult: null })).toBe('battle_zone3');
  });

  it('plays world on /world and shop on /shop, upgrade on /upgrade, and silences /login, /reset-password, /prologue', () => {
    expect(resolveBgmTrack({ route: '/world', previousTrack: 'home_log' })).toBe('world');
    expect(resolveBgmTrack({ route: '/world', previousTrack: 'home_log', worldTrackAvailable: false })).toBe('home_log');
    expect(resolveBgmTrack({ route: '/shop', previousTrack: 'home_crack' })).toBe('shop');
    expect(resolveBgmTrack({ route: '/upgrade', previousTrack: 'home_crack' })).toBe('upgrade');

    expect(resolveBgmTrack({ route: '/login', previousTrack: 'home_log' })).toBe('login');
    expect(resolveBgmTrack({ route: '/reset-password', previousTrack: 'home_log' })).toBeNull();
    expect(resolveBgmTrack({ route: '/prologue', previousTrack: 'home_log' })).toBeNull();
  });

  it('builds expected public MP3 URLs for all 7 tracks including world slot', () => {
    expect(getBgmTrackUrl('home_log', '/')).toBe('/assets/audio/bgm/home_log.mp3');
    expect(getBgmTrackUrl('home_crack', '/')).toBe('/assets/audio/bgm/home_crack.mp3');
    expect(getBgmTrackUrl('map_zone1', '/')).toBe('/assets/audio/bgm/map_zone1.mp3');
    expect(getBgmTrackUrl('map_zone2', '/')).toBe('/assets/audio/bgm/map_zone2.mp3');
    expect(getBgmTrackUrl('battle_zone1', '/')).toBe('/assets/audio/bgm/battle_zone1.mp3');
    expect(getBgmTrackUrl('battle_zone2', '/')).toBe('/assets/audio/bgm/battle_zone2.mp3');
    expect(getBgmTrackUrl('world', '/')).toBe('/assets/audio/bgm/world.mp3');
    expect(getBgmTrackUrl('shop', '/')).toBe('/assets/audio/bgm/shop.mp3');
    expect(getBgmTrackUrl('restricted', '/')).toBe('/assets/audio/bgm/restricted.mp3');
  });

  it('ships an mp3 in public/ for every available track', async () => {
    const { existsSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    for (const [id, file] of Object.entries(BGM_TRACK_FILES)) {
      if (!BGM_TRACK_AVAILABLE[id as keyof typeof BGM_TRACK_AVAILABLE]) continue;
      expect(existsSync(resolve(process.cwd(), 'public/assets/audio/bgm', file)), file).toBe(true);
    }
  });
});

describe('computeBgmGain (볼륨 곡선)', () => {
  it('applies squared curve (bgmVolume/100)^2 * 0.5, mute switch, and 50% ducking', () => {
    expect(computeBgmGain(DEFAULT_BGM_VOLUME, true, false)).toBeCloseTo(0.08, 6);
    expect(computeBgmGain(DEFAULT_BGM_VOLUME, true, true)).toBeCloseTo(0.04, 6);
    expect(computeBgmGain(100, true, false)).toBeCloseTo(0.5, 6);
    expect(computeBgmGain(50, true, false)).toBeCloseTo(0.125, 6);
    expect(computeBgmGain(0, true, false)).toBe(0);
    expect(computeBgmGain(80, false, false)).toBe(0);
    expect(computeBgmGain(-15, true, false)).toBe(0);
    expect(computeBgmGain(150, true, false)).toBeCloseTo(0.5, 6);
  });
});

describe('BgmPlayer (연속 유지, 800ms 크로스페이드, 자동재생 잠금해제, 탭 숨김, 덕킹, 오류 무음)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  });

  it('keeps the same track playing without restarting and crossfades over 800ms when changing tracks', () => {
    let clock = 0;
    const { created, factory } = createFakeAudioPool();
    const player = new BgmPlayer({ createAudio: factory, now: () => clock, baseUrl: '/' });

    player.playTrack('home_log', { crossfadeMs: BGM_CROSSFADE_MS });
    expect(created).toHaveLength(1);
    const first = created[0]!;
    expect(first.loop).toBe(true);
    expect(first.src).toBe('/assets/audio/bgm/home_log.mp3');

    // Complete initial 800ms fade-in
    clock = 800;
    vi.advanceTimersByTime(820);
    expect(first.volume).toBeCloseTo(0.08, 4);

    // Same track again: must NOT create a new audio or reset currentTime
    first.currentTime = 14.2;
    player.playTrack('home_log', { crossfadeMs: BGM_CROSSFADE_MS });
    expect(created).toHaveLength(1);
    expect(first.currentTime).toBe(14.2);
    expect(first.playCalls).toBe(1);

    // Switch to home_crack -> 800ms crossfade
    player.playTrack('home_crack', { crossfadeMs: BGM_CROSSFADE_MS });
    expect(created).toHaveLength(2);
    const second = created[1]!;
    expect(second.src).toBe('/assets/audio/bgm/home_crack.mp3');
    expect(second.volume).toBe(0);

    // Halfway (400ms): first ~ 0.04, second ~ 0.04
    clock = 1200;
    vi.advanceTimersByTime(400);
    expect(first.volume).toBeCloseTo(0.04, 2);
    expect(second.volume).toBeCloseTo(0.04, 2);
    expect(first.paused).toBe(false);

    // Done (800ms): first paused at 0, second at 0.08
    clock = 1600;
    vi.advanceTimersByTime(450);
    expect(first.paused).toBe(true);
    expect(first.volume).toBe(0);
    expect(second.volume).toBeCloseTo(0.08, 4);

    player.destroy();
  });

  it('plays a track prepared during a tap from the start, then jumps to a later point on request', () => {
    const { created, factory } = createFakeAudioPool();
    const player = new BgmPlayer({ createAudio: factory, now: () => Date.now(), baseUrl: '/' });
    player.setSettings({ sound: true, bgmVolume: 100 });
    player.playTrack('home_log');
    player.prepareTrack('wedding');
    player.prepareTrack('wedding');
    expect(created).toHaveLength(2);
    expect(created[1]!.playCalls).toBe(0);

    player.playTrack('wedding', { startAtSec: 0, crossfadeMs: 0 });
    expect(created).toHaveLength(2);
    expect(created[1]!.playCalls).toBe(1);
    expect(created[1]!.volume).toBeCloseTo(0.5, 6);

    // 같은 곡을 위치 없이 다시 부르면 그대로 이어지고, 위치를 주면 그 지점으로 옮긴다
    created[1]!.currentTime = 4;
    player.playTrack('wedding');
    expect(created[1]!.currentTime).toBe(4);
    player.playTrack('wedding', { startAtSec: 17, crossfadeMs: 300 });
    expect(created[1]!.currentTime).toBe(17);
    expect(created[1]!.volume).toBe(0);
    vi.advanceTimersByTime(350);
    expect(created[1]!.volume).toBeCloseTo(0.5, 6);
    player.destroy();
  });

  it('waits silently when autoplay is blocked and starts after the first user gesture', async () => {
    let clock = 0;
    const { created, factory } = createFakeAudioPool({ rejectFirstPlay: true });
    const player = new BgmPlayer({ createAudio: factory, now: () => clock, baseUrl: '/' });

    player.playTrack('home_log');
    await Promise.resolve();
    await Promise.resolve();
    expect(player.getState().waitingForGesture).toBe(true);
    expect(created[0]!.paused).toBe(true);

    // First user tap unlocks and starts playback cleanly
    window.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    await Promise.resolve();
    expect(player.getState().unlocked).toBe(true);
    expect(player.getState().waitingForGesture).toBe(false);
    expect(created[0]!.paused).toBe(false);

    clock = 800;
    vi.advanceTimersByTime(850);
    expect(created[0]!.volume).toBeCloseTo(0.08, 4);

    player.destroy();
  });

  it('pauses on visibilitychange hidden, resumes on visible, ducks 50%, and ignores audio load errors', () => {
    let clock = 0;
    const { created, factory } = createFakeAudioPool();
    const player = new BgmPlayer({ createAudio: factory, now: () => clock, baseUrl: '/' });

    player.playTrack('battle_zone1', { crossfadeMs: 0 });
    const track = created[0]!;
    track.currentTime = 22.5;
    expect(track.volume).toBeCloseTo(0.08, 4);

    // Battle pause menu ducking (50%)
    player.setDucked(true);
    expect(track.volume).toBeCloseTo(0.04, 4);
    player.setDucked(false);
    expect(track.volume).toBeCloseTo(0.08, 4);

    // Tab hidden -> pauses without resetting time
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(track.paused).toBe(true);
    expect(track.currentTime).toBe(22.5);

    // Tab visible -> resumes
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(track.paused).toBe(false);

    // Load error -> silently falls back to muted without throwing
    expect(() => track.emit('error')).not.toThrow();
    expect(track.paused).toBe(true);
    expect(player.getCurrentTrack()).toBeNull();

    player.destroy();
  });

  it('keeps playing and finishes crossfades while hidden when background playback is allowed (PC)', () => {
    let clock = 0;
    const { created, factory } = createFakeAudioPool();
    const player = new BgmPlayer({
      createAudio: factory,
      now: () => clock,
      baseUrl: '/',
      playInBackground: () => true,
    });
    try {
      player.playTrack('battle_zone1', { crossfadeMs: 0 });
      player.playTrack('world', { crossfadeMs: 800 });
      const [prev, next] = created;

      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(next!.paused).toBe(false);

      // 가려진 화면에서는 rAF 가 멈춰도 타이머로 페이드가 끝난다
      const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
      clock = 900;
      vi.advanceTimersByTime(100);
      raf.mockRestore();
      expect(prev!.paused).toBe(true);
      expect(next!.paused).toBe(false);
      expect(next!.volume).toBeGreaterThan(0);

      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(next!.paused).toBe(false);
    } finally {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      player.destroy();
    }
  });
});

describe('App BGM & Settings integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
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

  it('switches to the tuning lab track on Upgrade and back to home_log on Home', () => {
    window.location.hash = '#/home';
    const { auth, saves } = createTestServices();
    const { factory } = createFakeAudioPool();
    const bgm = new BgmPlayer({ createAudio: factory, baseUrl: '/' });

    render(<App service={auth} saves={saves} isDev={true} bgmPlayer={bgm} />);
    expect(bgm.getCurrentTrack()).toBe('home_log');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: '하단 내비게이션' })).getByRole('button', { name: '강화' }),
    );
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByLabelText('강화 화면')).toBeInTheDocument();
    expect(bgm.getCurrentTrack()).toBe('upgrade');
    fireEvent.click(
      within(screen.getByRole('navigation', { name: '하단 내비게이션' })).getByRole('button', { name: '홈' }),
    );
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(bgm.getCurrentTrack()).toBe('home_log');
    bgm.destroy();
  });

  it('syncs grid shutter fade-out/fade-in on Home -> Field', async () => {
    window.location.hash = '#/home';
    const { auth, saves } = createTestServices();
    const { created, factory } = createFakeAudioPool();
    const bgm = new BgmPlayer({ createAudio: factory, baseUrl: '/' });

    render(<App service={auth} saves={saves} isDev={true} bgmPlayer={bgm} />);
    expect(bgm.getCurrentTrack()).toBe('home_log');
    expect(created).toHaveLength(1);
    const homeAudio = created[0]!;
    homeAudio.currentTime = 10;

    // Home -> Field (② grid shutter): fades out home_log while closing, does NOT start the continent song while holding,
    // starts it right when shutter opens!
    fireEvent.click(
      within(screen.getByRole('navigation', { name: '하단 내비게이션' })).getByRole('button', {
        name: '필드',
      }),
    );
    // During close (420ms), home_log is fading out and the continent song hasn't been created yet
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(bgm.getCurrentTrack()).toBeNull();
    expect(created).toHaveLength(1);

    // After close (420ms), FieldMapScreen mounts and fires map img load -> still in 900ms min hold (shutter closed)
    act(() => {
      vi.advanceTimersByTime(160);
    });
    const mapImg = screen.getByAltText(/월드맵/);
    fireEvent.load(mapImg);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(created).toHaveLength(1);

    // When shutter begins opening (minHold 900ms + READY 220ms), the continent song starts fading in!
    act(() => {
      vi.advanceTimersByTime(GRID_MIN_HOLD_TITLED_MS + GRID_READY_HOLD_TITLED_MS + 100);
    });
    expect(bgm.getCurrentTrack()).toBe('world');
    expect(created).toHaveLength(2);
    expect(created[1]!.src).toBe('/assets/audio/bgm/world.mp3');

    // 구역으로 들어가면 그 구역 곡, 대륙으로 돌아오면 다시 세계관 곡
    fireEvent.click(screen.getByTestId('world-zone-zone_1'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000); // 지도 그림 대기 상한 4초 + 셔터
    });
    expect(bgm.getCurrentTrack()).toBe('map_zone1');
    fireEvent.click(screen.getByTestId('field-world-btn'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000); // 지도 그림 대기 상한 4초 + 셔터
    });
    expect(bgm.getCurrentTrack()).toBe('world');

    bgm.destroy();
  });

  it('ducks BGM to 50% when BattleScreen pause overlay opens and restores on resume', () => {
    window.location.hash = '#/battle?stage=stage_1_1';
    const { auth, saves } = createTestServices();
    const { created, factory } = createFakeAudioPool();
    const bgm = new BgmPlayer({ createAudio: factory, baseUrl: '/' });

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
      />,
    );

    act(() => {
      vi.advanceTimersByTime(BGM_CROSSFADE_MS + 50);
    });
    expect(bgm.getCurrentTrack()).toBe('battle_zone1');
    expect(created[0]!.volume).toBeCloseTo(0.08, 4);

    // Open battle pause menu -> ducked 50%
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(bgm.getState().ducked).toBe(true);
    expect(created[0]!.volume).toBeCloseTo(0.04, 4);

    // Resume battle -> restored 100%
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(bgm.getState().ducked).toBe(false);
    expect(created[0]!.volume).toBeCloseTo(0.08, 4);

    bgm.destroy();
  });

  it('updates BGM volume live while dragging slider and saves only on release, grouped with sound mute switch', async () => {
    vi.useRealTimers();
    window.location.hash = '#/home';
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '루시', prologueSeen: true },
      settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: 50 },
    });
    await auth.signIn('lucid@retronia.app', 'password123');
    await saves.load('mock_user_lucid_retronia_app');

    const { factory } = createFakeAudioPool();
    const bgm = new BgmPlayer({ createAudio: factory, baseUrl: '/' });
    const mutateSpy = vi.spyOn(saves, 'mutateAndSave');

    render(<App service={auth} saves={saves} isDev={true} disableTransitions bgmPlayer={bgm} />);

    // Wait for App startup session restore to finish so saves.mutateAndSave is active
    await waitFor(() => {
      expect(screen.getByTestId('home-affection-hud')).toBeInTheDocument();
      expect(saves.getCached()?.profile.realName).toBe('루시');
    });
    // Flush one microtask cycle for App's getSession().then(...) setSession(existing)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    mutateSpy.mockClear();

    // Open settings sheet
    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }));
    const group = screen.getByTestId('settings-sound-group');
    const toggleBtn = within(group).getByTestId('settings-sound-toggle');
    const slider = within(group).getByTestId('settings-bgm-slider') as HTMLInputElement;
    const valueText = within(group).getByTestId('settings-bgm-value');

    expect(toggleBtn).toHaveTextContent('켜짐');
    expect(slider.value).toBe('40');
    expect(valueText).toHaveTextContent('40');

    // Drag slider to 80 -> real-time BgmPlayer update, NO save yet!
    fireEvent.change(slider, { target: { value: '80' } });
    expect(valueText).toHaveTextContent('80');
    expect(bgm.getState().bgmVolume).toBe(80);
    expect(bgm.getState().effectiveGain).toBeCloseTo(0.32, 4);
    expect(mutateSpy).not.toHaveBeenCalled();

    // Release slider -> saves 80 to SaveManager!
    fireEvent.pointerUp(slider);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mutateSpy).toHaveBeenCalledTimes(1);
    expect(saves.getCached()?.settings.bgmVolume).toBe(80);

    // Toggle sound off -> effective gain 0, saved!
    fireEvent.click(toggleBtn);
    await act(async () => {
      await Promise.resolve();
    });
    expect(bgm.getState().soundEnabled).toBe(false);
    expect(bgm.getState().effectiveGain).toBe(0);
    expect(saves.getCached()?.settings.sound).toBe(false);

    // Verify GRID_CLOSE_MS constant sanity used in shutter sync
    expect(GRID_CLOSE_MS).toBe(420);

    bgm.destroy();
  });

  it('switches BGM to restricted.mp3 on entering restricted zone, ducks/unducks during 17s cutscene, and restores previous BGM on EXIT', async () => {
    vi.useRealTimers();
    window.location.hash = '#/home';
    const { auth, backend, saves } = createTestServices();
    await backend.upsertSave('mock_user_lucid_retronia_app', {
      ...createDefaultSaveData(),
      profile: { realName: '홍길동', prologueSeen: true },
      settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: 50 },
    });
    await auth.signIn('lucid@retronia.app', 'password123');
    await saves.load('mock_user_lucid_retronia_app');

    const { created, factory } = createFakeAudioPool();
    const bgm = new BgmPlayer({ createAudio: factory, baseUrl: '/' });

    render(<App service={auth} saves={saves} isDev={true} disableTransitions bgmPlayer={bgm} />);

    // Wait for Home screen & home_log BGM
    await waitFor(() => {
      expect(screen.getByTestId('home-affection-hud')).toBeInTheDocument();
      expect(bgm.getState().currentTrack).toBe('home_log');
    });

    // Navigate to World via bottom tab bar
    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    fireEvent.click(within(nav).getByRole('button', { name: '세계관' }));
    await waitFor(() => {
      expect(screen.getByTestId('world-main')).toBeInTheDocument();
    });

    // Switch to fake timers right before opening warning & running 17s cutscene
    vi.useFakeTimers();

    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    // Immediately cuts previous BGM and plays restricted.mp3
    expect(bgm.getState().currentTrack).toBe('restricted');
    const restrictedAudio = created.find((a) => a.src.includes('restricted.mp3'));
    expect(restrictedAudio).toBeDefined();
    expect(restrictedAudio!.volume).toBeCloseTo(0.08, 4);

    // At 5.6s (hologram power-off): BGM volume lowers to 40%
    act(() => {
      vi.advanceTimersByTime(5600);
    });
    expect(restrictedAudio!.volume).toBeCloseTo(0.08 * 0.4, 4);

    // At 16.5s (whoosh_in suck-in light after 3-char realName + 1s linger): BGM volume restores to 100%
    act(() => {
      vi.advanceTimersByTime(16500 - 5600);
    });
    expect(restrictedAudio!.volume).toBeCloseTo(0.08, 4);

    // At 18.55s+ (NULL page): restricted.mp3 continues playing at 100%
    act(() => {
      vi.advanceTimersByTime(2200);
    });
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
    expect(bgm.getState().currentTrack).toBe('restricted');

    // Clicking ‹ EXIT restores previous BGM (세계관 화면의 world 곡)
    // 균열이 벌어지는 순간(0.9초)에 돌아온다
    fireEvent.click(screen.getByTestId('world-null-exit'));
    expect(bgm.getState().currentTrack).toBe('restricted');
    act(() => {
      vi.advanceTimersByTime(NULL_EXIT_MS.open);
    });
    expect(bgm.getState().currentTrack).toBe('world');

    vi.useRealTimers();
    bgm.destroy();
  });
});
