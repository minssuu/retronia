import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { normalizeRoute } from '@/app/router';
import { RESTRICTED_TRANSITION_MS, WorldScreen, type RestrictedBgmMode } from './WorldScreen';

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

function createWorldSave(joined: Array<'log' | 'crack' | 'cache' | 'tilt'>) {
  const base = createDefaultSaveData('2026-12-18T00:00:00.000Z');
  return {
    ...base,
    party: {
      joined,
      featuredCompanion: 'log' as const,
    },
  };
}

describe('WorldScreen (세계관 메인 · 잠금 · 상세 · 경고창 · 5.6초 연출 · NULL)', () => {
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

  it('opens warning modal with beacon & caution tapes, closes on 돌아가기, plays 6.6s restricted transition on 들어가기, arrives at NULL, and restores BGM on EXIT', () => {
    vi.useFakeTimers();
    const bgmModes: RestrictedBgmMode[] = [];

    render(
      <ToastProvider>
        <WorldScreen
          session={null}
          saveData={createWorldSave(['log', 'crack'])}
          onRestrictedBgmChange={(mode) => bgmModes.push(mode)}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    // 1) Open warning modal -> beacon + caution tapes rendered, 돌아가기 closes it without transitioning
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    const modal = screen.getByTestId('world-warn-modal');
    expect(modal).toHaveTextContent('WARNING');
    expect(modal).toHaveTextContent('거대한 스포일러');
    expect(screen.getByTestId('world-warn-beacon')).toBeInTheDocument();
    expect(modal.querySelectorAll('.rt-tape')).toHaveLength(4);
    fireEvent.click(screen.getByTestId('world-warn-back'));
    expect(screen.queryByTestId('world-warn-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-main')).toBeInTheDocument();

    // 2) Reopen warning modal -> 들어가기 triggers 6.6s timeline
    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    expect(screen.queryByTestId('world-warn-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute('data-phase', 'rip');
    expect(bgmModes).toEqual([]);

    // 0.6s -> glitch + BGM 0.8s fadeout
    act(() => {
      vi.advanceTimersByTime(RESTRICTED_TRANSITION_MS.ripEnd);
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'glitch',
    );
    expect(bgmModes).toEqual(['fadeout']);

    // 1.4s -> VR power-down + silent
    act(() => {
      vi.advanceTimersByTime(
        RESTRICTED_TRANSITION_MS.glitchEnd - RESTRICTED_TRANSITION_MS.ripEnd,
      );
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'vr-off',
    );
    expect(bgmModes).toEqual(['fadeout', 'silent']);

    // 2.0s -> black silence (World main already unmounted and NULL mounted underneath opaque cover)
    act(() => {
      vi.advanceTimersByTime(
        RESTRICTED_TRANSITION_MS.vrOffEnd - RESTRICTED_TRANSITION_MS.glitchEnd,
      );
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'black',
    );
    expect(screen.queryByTestId('world-main')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();

    // 2.4s -> Subtitle char-by-char reveal
    act(() => {
      vi.advanceTimersByTime(
        RESTRICTED_TRANSITION_MS.blackEnd - RESTRICTED_TRANSITION_MS.vrOffEnd,
      );
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'subtitle',
    );
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌');

    // After subtitle fully types out (~4.1s)
    act(() => {
      vi.advanceTimersByTime(1700);
    });
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌아올 시간이야');

    // 4.4s -> shatter
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'shatter',
    );

    // 5.0s -> bloom (shockwave rings + white flood)
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'bloom',
    );

    // 6.6s -> arrives at NULL page cleanly
    act(() => {
      vi.advanceTimersByTime(1700);
    });
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();
    const nullPage = screen.getByTestId('world-null-page');
    expect(nullPage).toHaveTextContent('// SECTOR: BACKDOOR');
    expect(nullPage).toHaveTextContent('NULL');
    expect(nullPage).toHaveTextContent('이도현');
    expect(screen.getByTestId('world-null-placeholder')).toHaveTextContent(
      '인물 소개 내용 — 나중에 채울 자리',
    );

    // Clicking ‹ EXIT returns to main and restores BGM
    fireEvent.click(screen.getByTestId('world-null-exit'));
    expect(screen.getByTestId('world-main')).toBeInTheDocument();
    expect(bgmModes).toEqual(['fadeout', 'silent', 'restore']);
  });

  it('uses simplified fade while still showing subtitle under prefers-reduced-motion', () => {
    restoreMatchMedia?.();
    restoreMatchMedia = mockMatchMedia(true);
    vi.useFakeTimers();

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

    fireEvent.click(screen.getByTestId('world-restricted-btn'));
    fireEvent.click(screen.getByTestId('world-warn-enter'));

    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'reduced-fadein',
    );

    act(() => {
      vi.advanceTimersByTime(RESTRICTED_TRANSITION_MS.reducedSubtitleStart);
    });
    expect(screen.getByTestId('world-restricted-transition')).toHaveAttribute(
      'data-phase',
      'reduced-subtitle',
    );
    expect(screen.getByTestId('world-restricted-subtitle')).toHaveTextContent('돌아올 시간이야');

    act(() => {
      vi.advanceTimersByTime(RESTRICTED_TRANSITION_MS.reducedTotal);
    });
    expect(screen.queryByTestId('world-restricted-transition')).not.toBeInTheDocument();
    expect(screen.getByTestId('world-null-page')).toBeInTheDocument();
  });
});
