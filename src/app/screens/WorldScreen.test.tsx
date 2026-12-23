import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { normalizeRoute } from '@/app/router';
import {
  FileSfxPlayer,
  setActiveFileSfxPlayer,
  sharedSfxSynth,
  type FileSfxAudioLike,
  type FileSfxPlayRecord,
} from '@/app/audio';
import { CUTSCENE_SKIP_MS, CUTSCENE_BG_SWAP_BURSTS_MS,
  CUTSCENE_LUCID_FLICKER_DIPS_MS,
  CUTSCENE_RETURN_GLITCH_BURSTS_MS,
  CUTSCENE_V3_CONFIG,
  WARNING_CHOREOGRAPHY_MS,
  WorldScreen,
  buildCutsceneTimeline,
  buildReducedCutsceneTimeline,
  getCutsceneStage,
  getReducedCutsceneStage,
  type RestrictedBgmMode, } from './WorldScreen';
import { NULL_EXIT_MS } from '@/app/world/NullExitRift';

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

function createMockFileAudio(url: string): FileSfxAudioLike {
  return {
    src: url,
    loop: false,
    preload: 'auto',
    volume: 1,
    playbackRate: 1,
    currentTime: 0,
    paused: true,
    preservesPitch: true,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    load: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

function createWorldSave(
  joined: Array<'log' | 'crack' | 'cache' | 'tilt'>,
  realName: string | null = '홍길동',
) {
  const base = createDefaultSaveData('2026-12-18T00:00:00.000Z');
  return {
    ...base,
    profile: {
      ...base.profile,
      realName,
    },
    party: {
      joined,
      featuredCompanion: 'log' as const,
    },
  };
}

describe('WorldScreen v3 (모바일 틀 고정 · 입장 버튼 · 거미줄 제거 · 파일 효과음 · 본명 0.45초 박자 · 홀로그램 꺼짐 · 빨려들어가기)', () => {
  let restoreMatchMedia: (() => void) | null = null;
  let testFileSfx: FileSfxPlayer;
  let playedFileSfx: FileSfxPlayRecord[];

  beforeEach(() => {
    restoreMatchMedia = mockMatchMedia(false);
    playedFileSfx = [];
    testFileSfx = new FileSfxPlayer({
      baseUrl: '/',
      initialVolume: 50,
      createAudio: createMockFileAudio,
    });
    testFileSfx.onPlay((rec) => playedFileSfx.push(rec));
    setActiveFileSfxPlayer(testFileSfx);
  });

  afterEach(() => {
    vi.useRealTimers();
    setActiveFileSfxPlayer(null);
    testFileSfx.destroy();
    restoreMatchMedia?.();
    restoreMatchMedia = null;
    cleanup();
    vi.restoreAllMocks();
  });

  it('redirects #/story to /world via normalizeRoute and renders 세계관 tab in bottom nav', () => {
    expect(normalizeRoute('#/story')).toBe('/world');
    expect(normalizeRoute('#/world')).toBe('/world');

    render(
      <ToastProvider>
        <WorldScreen
          session={null}
          saveData={createWorldSave(['log', 'crack'])}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    expect(within(nav).getByRole('button', { name: '세계관' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('button', { name: '스토리' })).not.toBeInTheDocument();
  });

  it('enforces companion lock rules (silhouette, ???, N구역에서 합류, toast) and opens character detail & world intro', () => {
    render(
      <ToastProvider>
        <WorldScreen
          session={null}
          saveData={createWorldSave(['log', 'crack', 'cache'])}
          testOpenCompanions={['log', 'crack']}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('world-card-log')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('world-card-crack')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('world-card-cache')).toHaveAttribute('data-locked', 'false');

    const tiltCard = screen.getByTestId('world-card-tilt');
    expect(tiltCard).toHaveAttribute('data-locked', 'true');
    expect(tiltCard).toHaveTextContent('? ? ?');
    expect(tiltCard).toHaveTextContent('???');
    expect(screen.getByTestId('world-card-lock-tilt')).toHaveTextContent('4구역에서 합류');

    // 카드 표기 "01. LOG / 로그", 합류 전에는 이름과 얼굴을 숨긴 실루엣
    expect(screen.getByTestId('world-card-log')).toHaveTextContent('01. LOG');
    expect(screen.getByTestId('world-card-log')).toHaveTextContent('로그');
    expect(tiltCard).toHaveTextContent('04. ? ? ?');
    expect(tiltCard).not.toHaveTextContent('TILT');
    expect(within(tiltCard).getByRole('img')).toHaveAttribute(
      'src',
      expect.stringContaining('card_tilt_locked.webp'),
    );

    fireEvent.click(tiltCard);
    expect(screen.getByText('아직 만나지 못한 동료예요')).toBeInTheDocument();
    expect(screen.getByTestId('world-main')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('world-intro-banner'));
    expect(screen.getByTestId('world-intro-detail')).toHaveTextContent('레트로니아 소개');
    expect(screen.getByTestId('world-intro-detail')).toHaveTextContent('준비 중');
    fireEvent.click(screen.getByTestId('world-intro-back'));
    expect(screen.getByTestId('world-main')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('world-card-log'));
    expect(screen.getByTestId('world-detail-log')).toBeInTheDocument();
    expect(screen.getByTestId('world-detail-panel')).toHaveTextContent('북부의 대공');

    fireEvent.click(screen.getByTestId('world-detail-tab-combat'));
    expect(screen.getByTestId('world-detail-panel')).toHaveTextContent('금빛 대검');

    fireEvent.click(screen.getByTestId('world-detail-tab-relations'));
    expect(screen.getByTestId('world-detail-panel')).toHaveTextContent('시끄러운 녀석');

    fireEvent.click(screen.getByTestId('world-detail-tab-fragments'));
    expect(screen.getByTestId('world-detail-fragments-wip')).toHaveTextContent(
      '호감도로 열리는 이야기 — 준비 중',
    );
  });

  it('shows "입장" button, plays quiet looping siren.mp3 (25% scale), keeps overlays inside app shell, and exits smoothly on 돌아가기', () => {
    vi.useFakeTimers();

    render(
      <div className="rt-app-shell" data-testid="app-shell" style={{ width: '430px', height: '844px' }}>
        <ToastProvider>
          <WorldScreen
            session={null}
            saveData={createWorldSave(['log', 'crack'], '홍길동')}
            onNavigate={vi.fn()}
            onUpdateRealName={vi.fn()}
            onToggleFullscreen={vi.fn()}
            onSignOut={vi.fn()}
          />
        </ToastProvider>
      </div>,
    );

    const shell = screen.getByTestId('app-shell');

    // Open warning modal
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    const modal = screen.getByTestId('world-warn-modal');
    expect(shell.contains(modal)).toBe(true);
    expect(modal.getBoundingClientRect().width).toBeLessThanOrEqual(
      shell.getBoundingClientRect().width,
    );
    expect(modal).toHaveAttribute('data-warn-state', 'entering');
    expect(screen.getByTestId('world-warn-enter')).toHaveTextContent('입장');
    expect(modal).not.toHaveTextContent('들어가기');

    act(() => {
      vi.advanceTimersByTime(WARNING_CHOREOGRAPHY_MS.entranceTotal);
    });
    expect(screen.getByTestId('world-warn-modal')).toHaveAttribute('data-warn-state', 'open');

    // siren.mp3 played looping at 25% gain scale
    const sirenPlay = playedFileSfx.find((r) => r.id === 'siren');
    expect(sirenPlay).toBeDefined();
    expect(sirenPlay!.loop).toBe(true);
    expect(sirenPlay!.gainScale).toBeCloseTo(0.25, 4);

    // 돌아가기 -> smooth 0.8s reverse exit
    // PC 바깥 그리드: 경고창이 떠 있어도, 돌아가도 남색
    expect(document.documentElement.dataset.pcTone).toBe('navy');
    fireEvent.click(screen.getByTestId('world-warn-back'));
    expect(document.documentElement.dataset.pcTone).toBe('navy');
    expect(screen.getByTestId('world-warn-modal')).toHaveAttribute('data-warn-state', 'exiting');
    act(() => {
      vi.advanceTimersByTime(WARNING_CHOREOGRAPHY_MS.exitTotal);
    });
    expect(screen.queryByTestId('world-warn-modal')).not.toBeInTheDocument();
  });

  it('plays full v3 cutscene with NO spiderweb, file SFX only, persistent NULL reach art, 0.45s realName beat + 1s hold, and suck-in light inside app shell', () => {
    vi.useFakeTimers();
    const bgmModes: RestrictedBgmMode[] = [];
    const synthSpy = vi.spyOn(sharedSfxSynth, 'play');

    render(
      <div className="rt-app-shell" data-testid="app-shell" style={{ width: '430px', height: '844px' }}>
        <ToastProvider>
          <WorldScreen
            session={null}
            saveData={createWorldSave(['log', 'crack'], '홍길동')}
            onRestrictedBgmChange={(mode) => bgmModes.push(mode)}
            onNavigate={vi.fn()}
            onUpdateRealName={vi.fn()}
            onToggleFullscreen={vi.fn()}
            onSignOut={vi.fn()}
          />
        </ToastProvider>
      </div>,
    );

    const shell = screen.getByTestId('app-shell');
    const tl = buildCutsceneTimeline(3);

    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    act(() => {
      vi.advanceTimersByTime(WARNING_CHOREOGRAPHY_MS.entranceTotal);
    });
    synthSpy.mockClear();

    // Click 입장 -> immediate 0.25s screen-glitch (NO spiderweb SVG!) + glitch_b + restricted BGM
    fireEvent.click(screen.getByTestId('world-warn-enter'));
    const overlay = screen.getByTestId('world-restricted-transition');
    expect(shell.contains(overlay)).toBe(true);
    expect(overlay.getBoundingClientRect().width).toBeLessThanOrEqual(
      shell.getBoundingClientRect().width,
    );
    expect(overlay).toHaveAttribute('data-phase', 'screen-glitch');
    expect(document.documentElement.dataset.pcTone).toBe('dark');
    expect(screen.getByTestId('world-cutscene-screen-glitch')).toBeInTheDocument();
    expect(overlay.querySelector('.rt-cs17-crack-svg')).toBeNull();
    expect(overlay.querySelector('svg:not(.rt-skip svg)')).toBeNull();
    expect(bgmModes).toEqual(['start-restricted']);
    expect(playedFileSfx.some((r) => r.id === 'glitch_b')).toBe(true);

    let elapsed = 0;
    const advanceTo = (targetMs: number) => {
      const delta = targetMs - elapsed;
      if (delta > 0) {
        act(() => {
          vi.advanceTimersByTime(delta);
        });
        elapsed = targetMs;
      }
    };

    // 0.25s -> slow-motion
    advanceTo(getCutsceneStage('slow-motion', tl.stages).startMs);
    expect(overlay).toHaveAttribute('data-phase', 'slow-motion');

    // 2.60s -> tape-snap (4 tapes snap with glitch_a each)
    advanceTo(getCutsceneStage('tape-snap', tl.stages).startMs);
    expect(overlay).toHaveAttribute('data-phase', 'tape-snap');
    advanceTo(getCutsceneStage('modal-shatter', tl.stages).startMs);
    expect(overlay).toHaveAttribute('data-phase', 'modal-shatter');
    expect(playedFileSfx.filter((r) => r.id === 'glitch_a').length).toBeGreaterThanOrEqual(4);
    expect(playedFileSfx.some((r) => r.id === 'glitch_c')).toBe(true);

    // 5.60s -> hologram power-off (NO circular vr-off) + glitch_long + BGM ducked to 40%
    advanceTo(getCutsceneStage('holo-poweroff', tl.stages).startMs);
    expect(overlay).toHaveAttribute('data-phase', 'holo-poweroff');
    expect(screen.getByTestId('world-cutscene-holo-off')).toBeInTheDocument();
    expect(playedFileSfx.some((r) => r.id === 'glitch_long')).toBe(true);
    expect(bgmModes).toEqual(['start-restricted', 'duck-restricted']);

    // 8.00s -> black-silence (NULL pre-mounted underneath)
    advanceTo(getCutsceneStage('black-silence', tl.stages).startMs);
    expect(screen.queryByTestId('world-main')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();
    expect(document.documentElement.dataset.pcTone).toBe('dark');

    // 8.20s -> cut_null_stand appears
    advanceTo(tl.bg.standStart);
    expect(screen.getByTestId('world-cutscene-bg-stand')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/cut_null_stand.webp'),
    );

    // 8.40s -> "돌아올 시간이야" with soft type_1~3
    advanceTo(getCutsceneStage('sub-return', tl.stages).startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌');
    advanceTo(getCutsceneStage('sub-return-glitch', tl.stages).startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌아올 시간이야');

    // A/B rule: full-width glitch strips during sub-return-glitch match app shell width (no text-width stickers)
    advanceTo(
      getCutsceneStage('sub-return-glitch', tl.stages).startMs +
        CUTSCENE_RETURN_GLITCH_BURSTS_MS[0]!.offsetMs +
        10,
    );
    const returnStrips = screen.getAllByTestId('cutscene-glitch-strip');
    expect(returnStrips.length).toBeGreaterThanOrEqual(1);
    for (const strip of returnStrips) {
      expect(strip.getBoundingClientRect().width).toBe(shell.getBoundingClientRect().width);
    }

    // C/D rule (10.60s~11.20s): stand & reach coexist inside the SAME continuous zoom camera with identical size/pos/zoom
    advanceTo(tl.bg.swapStart + CUTSCENE_BG_SWAP_BURSTS_MS[0]!.offsetMs + 10);
    const camera = screen.getByTestId('world-cutscene-bg-camera');
    const standImg = screen.getByTestId('world-cutscene-bg-stand');
    const reachImg = screen.getByTestId('world-cutscene-bg-reach');
    expect(camera.contains(standImg)).toBe(true);
    expect(camera.contains(reachImg)).toBe(true);
    expect(standImg.getBoundingClientRect()).toEqual(reachImg.getBoundingClientRect());
    expect(getComputedStyle(standImg).transform).toBe(getComputedStyle(reachImg).transform);
    const swapStrips = screen.getAllByTestId('cutscene-glitch-strip');
    expect(swapStrips.length).toBeGreaterThanOrEqual(1);
    for (const strip of swapStrips) {
      expect(strip.getBoundingClientRect().width).toBe(shell.getBoundingClientRect().width);
    }

    // 10.80s -> "루시드" flicker + E rule thin full-width dip strip only at flicker dip
    advanceTo(getCutsceneStage('sub-lucid-flicker', tl.stages).startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('루시드');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/cut_null_reach.webp'),
    );
    advanceTo(
      getCutsceneStage('sub-lucid-flicker', tl.stages).startMs +
        CUTSCENE_LUCID_FLICKER_DIPS_MS[0]!.offsetMs +
        10,
    );
    const dipStrips = screen.getAllByTestId('cutscene-glitch-strip');
    expect(dipStrips.length).toBeGreaterThanOrEqual(1);
    for (const strip of dipStrips) {
      expect(strip.getBoundingClientRect().width).toBe(shell.getBoundingClientRect().width);
    }

    // 13.00s -> F/v5 rule: "루시드" canvas shatter with >= 60 glass shards, NO white circular impact flash, holo layer strictly behind text!
    advanceTo(getCutsceneStage('sub-lucid-shatter', tl.stages).startMs);
    expect(overlay).toHaveAttribute('data-phase', 'sub-lucid-shatter');
    expect(playedFileSfx.some((r) => r.id === 'glass_break')).toBe(true);
    const shatterStage = screen.getByTestId('world-restricted-subtitle');
    expect(shatterStage).toHaveAttribute('data-shatter-engine', 'canvas');
    expect(shatterStage).toHaveAttribute('data-impact-flash', 'none');
    expect(Number(shatterStage.getAttribute('data-shard-count'))).toBeGreaterThanOrEqual(60);
    expect(screen.getByTestId('world-lucid-shatter-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('world-cutscene-bg-reach')).toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-bg-shatter')).not.toBeInTheDocument();

    // v5 hologram layer stays strictly BEHIND subtitle/shatter/realName layer in DOM order
    const holoFx = screen.getByTestId('world-cutscene-holo-fx');
    const bgStage = screen.getByTestId('world-cutscene-bg');
    expect(bgStage.contains(holoFx)).toBe(true);
    expect(
      Boolean(holoFx.compareDocumentPosition(shatterStage) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // 14.60s -> plain red realName at exact 0.45s intervals (홍 -> 길 -> 동) with type_1 -> type_2 -> type_3
    const beforeRealNameCount = playedFileSfx.length;
    advanceTo(tl.realNameStartMs);
    expect(overlay).toHaveAttribute('data-phase', 'sub-realname');
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toBeInTheDocument();

    // 440ms later: STILL only 1st char
    advanceTo(tl.realNameStartMs + CUTSCENE_V3_CONFIG.realNameCharStepMs - 10);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍');

    // 450ms: 2nd char
    advanceTo(tl.realNameStartMs + CUTSCENE_V3_CONFIG.realNameCharStepMs);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍길');

    // 900ms: 3rd char
    advanceTo(tl.realNameStartMs + CUTSCENE_V3_CONFIG.realNameCharStepMs * 2);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍길동');

    const realNameTypes = playedFileSfx.slice(beforeRealNameCount).map((r) => r.id);
    expect(realNameTypes).toEqual(['type_1', 'type_2', 'type_3']);

    // Holds calmly for full 1.0s after last char (950ms later still sub-realname)
    advanceTo(tl.suckInStartMs - 50);
    expect(overlay).toHaveAttribute('data-phase', 'sub-realname');
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍길동');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toBeInTheDocument();

    // Exact 1.0s after last char -> suck-in-light + whoosh_in + BGM 100% restored
    advanceTo(tl.suckInStartMs);
    expect(overlay).toHaveAttribute('data-phase', 'suck-in-light');
    expect(screen.getByTestId('world-cutscene-vortex')).toHaveClass('is-sucking');
    expect(playedFileSfx.some((r) => r.id === 'whoosh_in')).toBe(true);
    expect(bgmModes).toEqual(['start-restricted', 'duck-restricted', 'unduck-restricted']);

    // white-reveal -> NULL background cleared, revealing dark NULL page
    advanceTo(tl.revealStartMs);
    expect(overlay).toHaveAttribute('data-phase', 'white-reveal');
    expect(document.documentElement.dataset.pcTone).toBe('red');
    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();

    // Cutscene complete
    advanceTo(tl.totalMs);
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();

    // ZERO synthetic SFX called during warning/cutscene!
    expect(synthSpy).not.toHaveBeenCalled();

    // EXIT restores previous BGM
    fireEvent.click(screen.getByTestId('world-null-exit'));
    // 무너지는 동안에는 NULL 화면·붉은 그리드가 남아 있고, 세계관은 아직 누를 수 없다
    expect(document.documentElement.dataset.pcTone).toBe('red');
    expect(screen.getByTestId('world-null-exit-rift')).toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toHaveAttribute('data-leaving', 'rift');
    expect(screen.getByTestId('world-main')).toHaveAttribute('inert');
    act(() => void vi.advanceTimersByTime(NULL_EXIT_MS.open));
    // 균열이 벌어지는 순간 배경음과 바깥 그리드가 함께 돌아온다
    expect(screen.queryByTestId('world-null-page')).not.toBeInTheDocument();
    expect(document.documentElement.dataset.pcTone).toBe('navy');
    expect(bgmModes).toEqual([
      'start-restricted',
      'duck-restricted',
      'unduck-restricted',
      'duck-restricted',
      'restore',
    ]);
    act(() => void vi.advanceTimersByTime(NULL_EXIT_MS.interactive - NULL_EXIT_MS.open));
    expect(screen.getByTestId('world-main')).not.toHaveAttribute('inert');
    act(() => void vi.advanceTimersByTime(NULL_EXIT_MS.total - NULL_EXIT_MS.interactive));
    expect(screen.queryByTestId('world-null-exit-rift')).not.toBeInTheDocument();
    expect(synthSpy).not.toHaveBeenCalled();
  });

  it('SKIP: 컷씬 도중 누르면 짧은 암전 뒤 바로 NULL 페이지가 열리고 배경음·효과음이 정리된다', () => {
    vi.useFakeTimers();
    const bgmModes: RestrictedBgmMode[] = [];
    render(
      <ToastProvider>
        <WorldScreen
          session={null}
          saveData={createWorldSave(['log', 'crack'], '홍길동')}
          onRestrictedBgmChange={(mode) => bgmModes.push(mode)}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    act(() => {
      vi.advanceTimersByTime(WARNING_CHOREOGRAPHY_MS.entranceTotal);
    });
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    // 배경음이 작아진 자막 구간에서 건너뛴다
    const tl = buildCutsceneTimeline(3);
    act(() => {
      vi.advanceTimersByTime(getCutsceneStage('sub-lucid-flicker', tl.stages).startMs + 50);
    });
    expect(bgmModes).toEqual(['start-restricted', 'duck-restricted']);
    fireEvent.click(screen.getByTestId('world-cutscene-skip'));
    expect(screen.queryByTestId('world-cutscene-skip')).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(CUTSCENE_SKIP_MS.cover);
    });
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
    expect(screen.getByTestId('world-null-art')).toBeInTheDocument();
    expect(document.documentElement.dataset.pcTone).toBe('red');
    expect(bgmModes).toEqual(['start-restricted', 'duck-restricted', 'unduck-restricted']);

    act(() => {
      vi.advanceTimersByTime(CUTSCENE_SKIP_MS.reveal);
    });
    expect(screen.queryByTestId('world-skip-veil')).not.toBeInTheDocument();

    // 남은 컷씬 타이머가 뒤늦게 살아나지 않는다
    const played = playedFileSfx.length;
    act(() => {
      vi.advanceTimersByTime(tl.totalMs);
    });
    expect(playedFileSfx.length).toBe(played);
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();

  });

  it('falls back to "???" at the same 0.45s beat when saveData.profile.realName is null', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <WorldScreen
          session={null}
          saveData={createWorldSave(['log', 'crack'], null)}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    const tl = buildCutsceneTimeline(3);
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    act(() => {
      vi.advanceTimersByTime(tl.realNameStartMs + tl.realNameCharStepMs * 2);
    });
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('???');
  });

  it('uses fade sequence while still playing file SFX and 0.45s realName beat under prefers-reduced-motion', () => {
    restoreMatchMedia?.();
    restoreMatchMedia = mockMatchMedia(true);
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <WorldScreen
          session={null}
          saveData={createWorldSave(['log', 'crack'], '홍길동')}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    const rTl = buildReducedCutsceneTimeline(3);
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'reduced-fadein',
    );

    let elapsed = 0;
    const advanceTo = (targetMs: number) => {
      const delta = targetMs - elapsed;
      if (delta > 0) {
        act(() => {
          vi.advanceTimersByTime(delta);
        });
        elapsed = targetMs;
      }
    };

    advanceTo(getReducedCutsceneStage('reduced-return', rTl.stages).startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌아올 시간이야');
    expect(screen.getByTestId('world-cutscene-bg-stand')).toBeInTheDocument();

    advanceTo(getReducedCutsceneStage('reduced-lucid', rTl.stages).startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('루시드');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toBeInTheDocument();
    // v5 reduced-motion: static scanlines remain, NO zoom camera / pulse / moving hologram / vortex zoom
    expect(screen.getByTestId('world-cutscene-holo-static-scanlines')).toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-bg-camera')).not.toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-vortex')).not.toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-holo-fx')).not.toBeInTheDocument();

    advanceTo(rTl.realNameStartMs + rTl.realNameCharStepMs * 2);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍길동');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toBeInTheDocument();

    advanceTo(rTl.totalMs);
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
    expect(playedFileSfx.some((r) => r.id === 'whoosh_in')).toBe(true);
  });
});
