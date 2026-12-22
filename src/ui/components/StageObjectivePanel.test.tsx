import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HudSnapshot, StageObjectiveSnapshot } from '@/shared/game-interface';
import {
  BattleTopBar,
  PcBattleHud,
  StageObjectivePanel,
  formatObjectiveTimer,
  formatObjectiveValue,
  resolveStageObjective,
} from './index';

function makeHud(overrides?: Partial<HudSnapshot>): HudSnapshot {
  return {
    lucid: { hp: 100, hpMax: 100 },
    companions: [{ id: 'log', hp: 100, hpMax: 100, onField: true }],
    cooldowns: {
      jump: { remainingMs: 0, totalMs: 0 },
      dash: { remainingMs: 0, totalMs: 1200 },
      attack: { remainingMs: 0, totalMs: 0 },
      skill1: { remainingMs: 0, totalMs: 6000 },
      skill2: { remainingMs: 0, totalMs: 4000 },
      skill3: { remainingMs: 0, totalMs: 8000 },
      buff: { remainingMs: 0, totalMs: 20000 },
    },
    disabledButtons: [],
    activeCompanion: 'log',
    stageProgress: 0,
    ...overrides,
  };
}

describe('StageObjectivePanel & BattleTopBar / PcBattleHud 목표 칸', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('structured objective가 있으면 거꾸로 계산하지 않고 그대로 표시한다 (개수·타이머·%·remaining)', () => {
    expect(formatObjectiveTimer(47_000)).toBe('0:47');
    expect(formatObjectiveTimer(80_000)).toBe('1:20');

    const countObj: StageObjectiveSnapshot = {
      id: 'shards',
      icon: 'key',
      text: '데이터 조각 모으기',
      cur: 6,
      goal: 10,
      timerMs: null,
      percent: null,
      step: 1,
      steps: 2,
    };
    expect(formatObjectiveValue(countObj)).toBe('6 / 10');

    const timerObj: StageObjectiveSnapshot = {
      id: 'timer',
      icon: 'timer',
      text: '버티기',
      cur: null,
      goal: null,
      timerMs: 47_000,
      percent: null,
      step: 1,
      steps: 3,
    };
    expect(formatObjectiveValue(timerObj)).toBe('0:47');

    const pctObj: StageObjectiveSnapshot = {
      id: 'boss',
      icon: 'boss',
      text: '잠든 기사 처치',
      cur: null,
      goal: null,
      timerMs: null,
      percent: 63,
      step: 1,
      steps: 2,
    };
    expect(formatObjectiveValue(pctObj)).toBe('63%');

    const remainingObj: StageObjectiveSnapshot = {
      id: 'remaining',
      icon: 'wave',
      text: '남은 적 처치',
      cur: 4,
      goal: null,
      timerMs: null,
      percent: null,
      step: 2,
      steps: 3,
    };
    expect(formatObjectiveValue(remainingObj)).toBe('4');

    const combinedTimerObj: StageObjectiveSnapshot = {
      id: 'coin_key',
      icon: 'coin_key',
      text: '코인 키 모으기',
      cur: 2,
      goal: 4,
      timerMs: 25_000,
      percent: null,
      step: 1,
      steps: 2,
    };
    expect(formatObjectiveValue(combinedTimerObj)).toBe('2 / 4 · 0:25');

    // hud.objective가 있으면 stageProgress가 달라도 objective를 그대로 사용
    const resolved = resolveStageObjective(
      'stage_3_2',
      makeHud({ stageProgress: 0.1, objective: countObj }),
    );
    expect(resolved).toEqual(countObj);
  });

  it('objective가 없을 때 스테이지별 한국어 폴백을 반환한다', () => {
    const s32 = resolveStageObjective('stage_3_2', makeHud({ stageProgress: 0.6 }));
    expect(s32?.text).toBe('데이터 조각 모으기');
    expect(s32?.cur).toBe(6);
    expect(s32?.goal).toBe(10);

    const s23 = resolveStageObjective('stage_2_3', makeHud({ stageProgress: 0.5 }));
    expect(s23?.text).toBe('몰려오는 버그 처치');
    expect(s23?.cur).toBe(13);
    expect(s23?.goal).toBe(26);

    const s33 = resolveStageObjective('stage_3_3', makeHud({ stageProgress: 0.42 }));
    expect(s33?.text).toBe('스캐너 지키기');
    expect(s33?.percent).toBe(42);

    const s15Bear = resolveStageObjective('stage_1_5', makeHud({ stageProgress: 0.8 }));
    expect(s15Bear?.text).toBe('서리 곰 처치');
    expect(s15Bear?.step).toBe(2);
    expect(s15Bear?.steps).toBe(3);

    const s43 = resolveStageObjective(
      'stage_4_3',
      makeHud({ quest: { kind: 'keys', cur: 3, goal: 4, timer: 19_000 } }),
    );
    expect(s43?.text).toBe('코인 키 모으기');
    expect(s43?.cur).toBe(3);
    expect(s43?.timerMs).toBe(19_000);
  });

  it('숫자 증가(0.3초), 단계 전환(완료 -> 새 문구 0.5초), 정화 단계 진입(검정·빨강 테두리 1회)을 표시한다', () => {
    vi.useFakeTimers();

    const step1a: StageObjectiveSnapshot = {
      id: 'shards',
      icon: 'key',
      text: '데이터 조각 모으기',
      cur: 5,
      goal: 10,
      step: 1,
      steps: 2,
    };
    const { rerender } = render(<StageObjectivePanel objective={step1a} variant="mobile" />);

    expect(screen.getByTestId('objective-text')).toHaveTextContent('데이터 조각 모으기');
    expect(screen.getByTestId('objective-value')).toHaveTextContent('5 / 10');
    expect(screen.getByTestId('objective-step-dots').querySelectorAll('i')).toHaveLength(2);

    // 숫자 증가 -> is-bump 0.3s
    rerender(<StageObjectivePanel objective={{ ...step1a, cur: 6 }} variant="mobile" />);
    expect(screen.getByTestId('battle-objective-card')).toHaveAttribute('data-bump', 'true');
    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(screen.getByTestId('battle-objective-card')).not.toHaveAttribute('data-bump');

    // 단계 전환 -> 정화 단계 (완료 배너 + 검정/빨강 테두리 깜빡임)
    const step2: StageObjectiveSnapshot = {
      id: 'crack',
      icon: 'crack',
      text: '균열 정화',
      cur: 0,
      goal: 1,
      step: 2,
      steps: 2,
    };
    rerender(<StageObjectivePanel objective={step2} variant="mobile" />);
    expect(screen.getByTestId('objective-step-complete')).toHaveTextContent('완료');
    expect(screen.getByTestId('battle-objective-card')).toHaveAttribute(
      'data-step-transition',
      'true',
    );
    expect(screen.getByTestId('battle-objective-card')).toHaveAttribute(
      'data-purify-flash',
      'true',
    );
    expect(screen.getByTestId('objective-text')).toHaveTextContent('균열 정화');

    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(screen.queryByTestId('objective-step-complete')).not.toBeInTheDocument();
  });

  it('BattleTopBar는 루시드 얼굴·이름·스테이지 번호 없이 목표 칸·COIN·일시정지를 표시하고, PcBattleHud는 같은 목표와 새 회복팩 PNG를 쓴다', () => {
    const obj: StageObjectiveSnapshot = {
      id: 'shards',
      icon: 'key',
      text: '데이터 조각 모으기',
      cur: 6,
      goal: 10,
      step: 1,
      steps: 2,
    };

    const { unmount } = render(
      <BattleTopBar
        assetBaseUrl="/assets/game/"
        currencyGained={120}
        objective={obj}
        onPauseClick={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('lucid-portrait')).not.toBeInTheDocument();
    expect(screen.queryByText('루시드')).not.toBeInTheDocument();
    expect(screen.getByTestId('battle-objective-card')).toHaveTextContent('데이터 조각 모으기');
    expect(screen.getByTestId('objective-value')).toHaveTextContent('6 / 10');
    expect(screen.getByTestId('battle-currency-gained')).toHaveTextContent('000120');
    expect(screen.getByRole('button', { name: '일시정지' })).toBeInTheDocument();
    unmount();

    render(
      <PcBattleHud
        hud={makeHud({ objective: obj, currencyGained: 120 })}
        stageLabel="3-2"
        objective={obj}
        activeCompanion="log"
        cooldowns={{}}
        disabledButtons={[]}
        lockedButtons={[]}
        buffHidden={false}
        ultimateReady={false}
        ultimateDisabled={true}
        healPack={{ availableUses: 2, cooldownRemainingMs: 0, cooldownTotalMs: 10000 }}
        paused={false}
        onInput={vi.fn()}
        onHeal={vi.fn()}
        onPauseClick={vi.fn()}
      />,
    );

    expect(screen.getByTestId('pc-quest-chip')).toHaveTextContent('데이터 조각 모으기');
    expect(screen.getByTestId('pc-quest-chip')).toHaveTextContent('6 / 10');
    expect(screen.getByTestId('pc-heal-btn').querySelector('img')).toHaveAttribute(
      'src',
      expect.stringContaining('healPack.png'),
    );
  });
});
