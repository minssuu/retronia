import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { normalizeRoute } from '@/app/router';
import {
  CUTSCENE_BG_MS,
  CUTSCENE_REDUCED_TOTAL_MS,
  CUTSCENE_TOTAL_MS,
  WARNING_CHOREOGRAPHY_MS,
  WorldScreen,
  getCutsceneStage,
  getReducedCutsceneStage,
  type RestrictedBgmMode,
} from './WorldScreen';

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

describe('WorldScreen (세계관 메인 · 잠금 · 경고창 부드러운 등/퇴장 · 17초 컷씬 · 새 NULL 페이지)', () => {
  let restoreMatchMedia: (() => void) | null = null;

  beforeEach(() => {
    restoreMatchMedia = mockMatchMedia(false);
  });

  afterEach(() => {
    vi.useRealTimers();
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

    // Log, Crack, Cache unlocked; Tilt locked
    expect(screen.getByTestId('world-card-log')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('world-card-crack')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('world-card-cache')).toHaveAttribute('data-locked', 'false');

    const tiltCard = screen.getByTestId('world-card-tilt');
    expect(tiltCard).toHaveAttribute('data-locked', 'true');
    expect(tiltCard).toHaveTextContent('? ? ?');
    expect(tiltCard).toHaveTextContent('???');
    expect(screen.getByTestId('world-card-lock-tilt')).toHaveTextContent('4구역에서 합류');

    // Tapping locked Tilt card shows toast and stays on main
    fireEvent.click(tiltCard);
    expect(screen.getByText('아직 만나지 못한 동료예요')).toBeInTheDocument();
    expect(screen.getByTestId('world-main')).toBeInTheDocument();

    // Tapping banner opens '레트로니아 소개' WIP detail
    fireEvent.click(screen.getByTestId('world-intro-banner'));
    expect(screen.getByTestId('world-intro-detail')).toHaveTextContent('레트로니아 소개');
    expect(screen.getByTestId('world-intro-detail')).toHaveTextContent('준비 중');
    fireEvent.click(screen.getByTestId('world-intro-back'));
    expect(screen.getByTestId('world-main')).toBeInTheDocument();

    // Tapping Log opens Log detail and switches 4 tabs (프로필 / 전투 / 관계 / 기록 조각)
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

  it('animates warning modal 1.6s smooth entrance and 0.8s smooth reverse exit on 돌아가기', () => {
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

    // 1) Open warning modal -> enters smoothly over 1.6s with beacon + 4 caution tapes
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    const modal = screen.getByTestId('world-warn-modal');
    expect(modal).toHaveAttribute('data-warn-state', 'entering');
    expect(modal).toHaveTextContent('WARNING');
    expect(modal).toHaveTextContent('거대한 스포일러');
    expect(screen.getByTestId('world-warn-beacon')).toBeInTheDocument();
    expect(modal.querySelectorAll('.rt-tape')).toHaveLength(4);

    act(() => {
      vi.advanceTimersByTime(WARNING_CHOREOGRAPHY_MS.entranceTotal);
    });
    expect(screen.getByTestId('world-warn-modal')).toHaveAttribute('data-warn-state', 'open');

    // 2) 돌아가기 -> smooth 0.8s reverse exit before unmounting
    fireEvent.click(screen.getByTestId('world-warn-back'));
    expect(screen.getByTestId('world-warn-modal')).toHaveAttribute('data-warn-state', 'exiting');

    act(() => {
      vi.advanceTimersByTime(WARNING_CHOREOGRAPHY_MS.exitTotal - 100);
    });
    expect(screen.getByTestId('world-warn-modal')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByTestId('world-warn-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-main')).toBeInTheDocument();
  });

  it('plays full 17s cutscene with user realName (홍길동), BGM restricted/duck/unduck/restore, and arrives at new dark NULL page', () => {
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

    // Click 들어가기 -> immediate glass-crack + start-restricted BGM
    fireEvent.click(screen.getByTestId('world-warn-enter'));
    expect(screen.queryByTestId('world-warn-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'glass-crack',
    );
    expect(bgmModes).toEqual(['start-restricted']);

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

    // 0.1s -> slow-motion
    advanceTo(getCutsceneStage('slow-motion').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'slow-motion',
    );

    // 2.6s -> tape-snap
    advanceTo(getCutsceneStage('tape-snap').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'tape-snap',
    );

    // 4.8s -> modal-shatter
    advanceTo(getCutsceneStage('modal-shatter').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'modal-shatter',
    );

    // 5.6s -> vr-powerdown + BGM ducked to 40%
    advanceTo(getCutsceneStage('vr-powerdown').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'vr-powerdown',
    );
    expect(bgmModes).toEqual(['start-restricted', 'duck-restricted']);

    // 8.4s -> black-silence (NULL mounted underneath, World main completely unmounted, cutscene bg not yet shown)
    advanceTo(getCutsceneStage('black-silence').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'black-silence',
    );
    expect(screen.queryByTestId('world-main')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();

    // 8.6s -> cut_null_stand fades up from black
    advanceTo(CUTSCENE_BG_MS.standStart);
    expect(screen.getByTestId('world-cutscene-bg')).toHaveAttribute('data-bg-mode', 'stand');
    expect(screen.getByTestId('world-cutscene-bg-stand')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/cut_null_stand.webp'),
    );

    // 8.8s -> "돌아올 시간이야" char-by-char (with cut_null_stand behind)
    advanceTo(getCutsceneStage('sub-return').startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌');
    expect(screen.getByTestId('world-cutscene-bg-stand')).toBeInTheDocument();
    advanceTo(getCutsceneStage('sub-return').startMs + 1400);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌아올 시간이야');

    // 10.6s -> eaten by static glitch
    advanceTo(getCutsceneStage('sub-return-glitch').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'sub-return-glitch',
    );
    expect(screen.getByTestId('world-cutscene-bg-stand')).toBeInTheDocument();

    // 11.2s -> glitch swap ("치직!") into cut_null_reach + "루시드" fluorescent flicker
    advanceTo(getCutsceneStage('sub-lucid-flicker').startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('루시드');
    expect(screen.getByTestId('world-cutscene-bg')).toHaveAttribute('data-bg-mode', 'reach');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/cut_null_reach.webp'),
    );
    expect(screen.getByTestId('world-cutscene-bg-swap')).toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-bg-stand')).not.toBeInTheDocument();

    // After 0.35s glitch swap settles, cut_null_reach stays locked in
    advanceTo(CUTSCENE_BG_MS.reachStart + CUTSCENE_BG_MS.glitchSwapDuration);
    expect(screen.queryByTestId('world-cutscene-bg-swap')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-cutscene-bg-reach')).toBeInTheDocument();

    // 13.4s -> "루시드" + cut_null_reach shatter together into glass shards
    advanceTo(getCutsceneStage('sub-lucid-shatter').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'sub-lucid-shatter',
    );
    expect(screen.getByTestId('world-cutscene-bg')).toHaveAttribute('data-bg-mode', 'shatter');
    expect(screen.getByTestId('world-cutscene-bg-shatter')).toBeInTheDocument();
    expect(screen.queryByTestId('world-cutscene-bg-reach')).not.toBeInTheDocument();

    // 13.9s -> background completely removed after shatter + user realName "홍길동" char-by-char + BGM restored to 100%
    advanceTo(getCutsceneStage('sub-realname').startMs);
    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();
    expect(bgmModes).toEqual(['start-restricted', 'duck-restricted', 'unduck-restricted']);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍');
    advanceTo(getCutsceneStage('sub-realname').startMs + 800);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍길동');
    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();

    // 15.0s -> light-bloom
    advanceTo(getCutsceneStage('light-bloom').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'light-bloom',
    );

    // 16.4s -> white-reveal
    advanceTo(getCutsceneStage('white-reveal').startMs);
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'white-reveal',
    );

    // 17.0s -> clean arrival at new dark NULL page
    advanceTo(CUTSCENE_TOTAL_MS);
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();

    const nullPage = screen.getByTestId('world-null-page');
    expect(nullPage).toHaveTextContent('// SECTOR: BACKDOOR');
    expect(nullPage).toHaveTextContent('NULL');
    expect(nullPage).toHaveTextContent('이도현');
    expect(screen.getByTestId('world-null-art')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/null_full.webp'),
    );
    expect(screen.getByTestId('world-null-placeholder')).toHaveTextContent(
      '[ DATA CORRUPTED — 추후 공개 ]',
    );

    // 3 subtabs: 프로필 / 관계 / 기록 조각 -> all show 준비 중
    expect(screen.getByTestId('world-null-tab-panel')).toHaveTextContent('준비 중');
    fireEvent.click(screen.getByTestId('world-null-tab-relations'));
    expect(screen.getByTestId('world-null-tab-panel')).toHaveTextContent('RELATIONS // REDACTED');
    expect(screen.getByTestId('world-null-tab-panel')).toHaveTextContent('준비 중');
    fireEvent.click(screen.getByTestId('world-null-tab-fragments'));
    expect(screen.getByTestId('world-null-tab-panel')).toHaveTextContent(
      'MEMORY FRAGMENTS // REDACTED',
    );
    expect(screen.getByTestId('world-null-tab-panel')).toHaveTextContent('준비 중');

    // Clicking ‹ EXIT returns to World main and restores previous BGM
    fireEvent.click(screen.getByTestId('world-null-exit'));
    expect(screen.getByTestId('world-main')).toBeInTheDocument();
    expect(bgmModes).toEqual([
      'start-restricted',
      'duck-restricted',
      'unduck-restricted',
      'restore',
    ]);
  });

  it('falls back to "???" when saveData.profile.realName is null or blank', () => {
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

    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    act(() => {
      vi.advanceTimersByTime(getCutsceneStage('sub-realname').startMs + 800);
    });
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('???');
  });

  it('uses ~10s simplified fade showing all 3 subtitle stages under prefers-reduced-motion', () => {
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

    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();

    advanceTo(getReducedCutsceneStage('reduced-return').startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌아올 시간이야');
    expect(screen.getByTestId('world-cutscene-bg')).toHaveAttribute('data-bg-mode', 'stand');
    expect(screen.getByTestId('world-cutscene-bg-stand')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/cut_null_stand.webp'),
    );

    advanceTo(getReducedCutsceneStage('reduced-lucid').startMs);
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('루시드');
    expect(screen.getByTestId('world-cutscene-bg')).toHaveAttribute('data-bg-mode', 'reach');
    expect(screen.getByTestId('world-cutscene-bg-reach')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/world/cut_null_reach.webp'),
    );

    advanceTo(getReducedCutsceneStage('reduced-realname').startMs);
    expect(screen.getByTestId('world-restricted-realname')).toHaveTextContent('홍길동');
    expect(screen.queryByTestId('world-cutscene-bg')).not.toBeInTheDocument();

    advanceTo(CUTSCENE_REDUCED_TOTAL_MS);
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
  });
});
