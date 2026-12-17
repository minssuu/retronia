import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import {
  calculateTotalAp,
  deserializeSkillTree,
  serializeSkillTree,
  type SavedSkillTree,
} from '@/app/upgrade/skillTree';
import { SKILL_TREE_SAVE_DEBOUNCE_MS, UpgradeScreen } from './UpgradeScreen';

function createProgressSave(overrides?: {
  clearedStages?: string[];
  joined?: Array<'log' | 'crack' | 'tilt' | 'cache'>;
  tree?: SavedSkillTree;
}) {
  const base = createDefaultSaveData('2026-12-17T00:00:00.000Z');
  return {
    ...base,
    story: {
      ...base.story,
      clearedStages: overrides?.clearedStages ?? [
        'stage_1_1',
        'stage_1_2',
        'stage_1_3',
        'stage_1_4',
        'stage_1_5',
        'stage_2_1',
      ],
    },
    party: {
      joined: overrides?.joined ?? ['log', 'crack'],
      featuredCompanion: 'log' as const,
    },
    skills: {
      ...base.skills,
      tree: overrides?.tree ?? {},
    },
  };
}

describe('UpgradeScreen (AP 스킬트리)', () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('클리어 스테이지 기준으로 총 AP를 계산한다(일반 1, 구역 보스 *_5 = 3)', () => {
    expect(calculateTotalAp([])).toBe(0);
    expect(calculateTotalAp(['stage_1_1', 'stage_1_2'])).toBe(2);
    expect(
      calculateTotalAp(['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5']),
    ).toBe(7);
    expect(
      calculateTotalAp([
        'stage_1_1',
        'stage_1_2',
        'stage_1_3',
        'stage_1_4',
        'stage_1_5',
        'stage_2_1',
      ]),
    ).toBe(8);
    // 중복 및 구버전 1-6/1-7 무시
    expect(calculateTotalAp(['stage_1_1', 'stage_1_1', 'stage_1_6', 'stage_1_7'])).toBe(1);
  });

  it('저장 안내·동료 잠금·문턱 규칙·찍기/빼기·무료 초기화를 처리한다', () => {
    const onSaveSkillTree = vi.fn();
    render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={createProgressSave()}
          onSaveSkillTree={onSaveSkillTree}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('upgrade-trial-banner')).toHaveTextContent(
      '저장됨 · 전투에 반영돼요 (강화·핵심 칸은 준비 중)',
    );
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('08/08');

    // 로그·크랙은 해금, 틸트·캐시는 잠김
    expect(screen.getByTestId('upgrade-tab-log')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('upgrade-tab-crack')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('upgrade-tab-tilt')).toHaveAttribute('data-locked', 'true');
    expect(screen.getByTestId('upgrade-tab-cache')).toHaveAttribute('data-locked', 'true');

    // 잠긴 틸트 탭 클릭 시 안내 토스트 표시
    fireEvent.click(screen.getByTestId('upgrade-tab-tilt'));
    expect(screen.getByText('틸트은(는) 아직 합류하지 않았어요.')).toBeInTheDocument();

    // 공격 가지 0티어(문턱 0) 2번 찍기 -> 1티어(문턱 2) 해금
    fireEvent.click(screen.getByTestId('upgrade-node-0-1'));
    expect(screen.getByTestId('upgrade-plus-btn')).toBeDisabled();

    fireEvent.click(screen.getByTestId('upgrade-node-0-0'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('06/08');

    // 1티어(문턱 2) 찍기 성공 후 0티어 빼기는 문턱 보호로 비활성화
    fireEvent.click(screen.getByTestId('upgrade-node-0-1'));
    expect(screen.getByTestId('upgrade-plus-btn')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('05/08');

    fireEvent.click(screen.getByTestId('upgrade-node-0-0'));
    expect(screen.getByTestId('upgrade-minus-btn')).toBeDisabled();

    // 크랙 탭 전환 후 찍기
    fireEvent.click(screen.getByTestId('upgrade-tab-crack'));
    expect(screen.getByTestId('upgrade-summary')).toHaveTextContent('크랙');
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('04/08');

    // 무료 초기화 확인 모달 -> 모든 AP 반환 및 빈 트리 저장 호출
    fireEvent.click(screen.getByTestId('upgrade-reset-btn'));
    expect(screen.getByText('찍은 AP를 모두 돌려받을까요? (무료)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '초기화' }));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('08/08');
    expect(onSaveSkillTree).toHaveBeenLastCalledWith({});
  });

  it('강화·핵심 칸은 설명만 보여주고 준비 중 표식과 함께 찍기를 막는다', () => {
    const onSaveSkillTree = vi.fn();
    render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={createProgressSave({
            tree: { log: { log_atk_0: 4 } },
          })}
          onSaveSkillTree={onSaveSkillTree}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    // 2티어(강화: 폭풍 회전, 문턱 4 충족) 선택 -> 설명은 보이되 찍기 버튼 대신 '준비 중' 비활성화
    const upgradeNode = screen.getByTestId('upgrade-node-0-2');
    expect(upgradeNode).toHaveAttribute('data-wip', 'true');
    expect(screen.getByTestId('upgrade-node-wip-0-2')).toHaveTextContent('준비 중');

    fireEvent.click(upgradeNode);
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('폭풍 회전');
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('A 회오리 반경');
    const plusBtn = screen.getByTestId('upgrade-plus-btn');
    expect(plusBtn).toBeDisabled();
    expect(plusBtn).toHaveTextContent('준비 중');

    // 4티어(핵심: 금빛 처형) 역시 준비 중으로 찍기 불가
    const coreNode = screen.getByTestId('upgrade-node-0-4');
    expect(coreNode).toHaveAttribute('data-wip', 'true');
    fireEvent.click(coreNode);
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('금빛 처형');
    expect(screen.getByTestId('upgrade-plus-btn')).toBeDisabled();
    expect(screen.getByTestId('upgrade-plus-btn')).toHaveTextContent('준비 중');
    expect(onSaveSkillTree).not.toHaveBeenCalled();
  });

  it('연속 찍기는 디바운스(600ms)로 1회 저장하고, 화면을 떠날 때 미전송 저장을 즉시 플러시한다', () => {
    vi.useFakeTimers();
    const onSaveSkillTree = vi.fn();
    const { unmount } = render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={createProgressSave()}
          onSaveSkillTree={onSaveSkillTree}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    // 3회 연타 -> 화면 AP는 즉시 반영, 디바운스 전에는 저장 0회
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('05/08');
    expect(onSaveSkillTree).not.toHaveBeenCalled();

    // 600ms 경과 -> 최종 상태 1회만 저장
    act(() => {
      vi.advanceTimersByTime(SKILL_TREE_SAVE_DEBOUNCE_MS);
    });
    expect(onSaveSkillTree).toHaveBeenCalledTimes(1);
    expect(onSaveSkillTree).toHaveBeenLastCalledWith({ log: { log_atk_0: 3 } });

    // 1회 더 찍고 디바운스 만료 전 언마운트 -> 즉시 플러시
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(onSaveSkillTree).toHaveBeenCalledTimes(1);
    unmount();
    expect(onSaveSkillTree).toHaveBeenCalledTimes(2);
    expect(onSaveSkillTree).toHaveBeenLastCalledWith({ log: { log_atk_0: 4 } });
  });

  it('저장된 스킬트리를 다시 열면 복원하고, 남은 AP가 음수면 뒤쪽 칸부터 깎아 맞춘다', () => {
    // 1) 정상 복원
    const saved: SavedSkillTree = {
      log: { log_atk_0: 2, log_atk_1: 1 },
      crack: { crack_atk_0: 2 },
    };
    render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={createProgressSave({ tree: saved })}
          onSaveSkillTree={vi.fn()}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('03/08');
    expect(screen.getByTestId('upgrade-detail-rank')).toHaveTextContent('2/5');

    // 2) 총 AP(4)보다 많이 찍힌 데이터(합계 7, 뒤쪽 3티어 포함) -> 뒤쪽 칸부터 깎아 총 4로 맞춤
    const { allocations, trimmed } = deserializeSkillTree(
      {
        log: { log_atk_0: 3, log_atk_1: 2, log_atk_2: 1, log_atk_3: 2 },
      },
      4,
    );
    expect(trimmed).toBe(true);
    const cleaned = serializeSkillTree(allocations);
    // 강화 칸(log_atk_2) 제외, 3티어(log_atk_3)부터 깎이고 1티어에서 1점 더 깎여 합계 4
    expect(cleaned).toEqual({ log: { log_atk_0: 3, log_atk_1: 1 } });
  });

  it('튜닝 랩 모듈 3칸·잠긴 카트리지 구역 표기·홀로그램 도트·찍기 성공 PATCH OK를 렌더한다', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={createProgressSave()}
          onSaveSkillTree={vi.fn()}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('upgrade-tuning-lab')).toHaveTextContent('RETRONiA // TUNING LAB');
    expect(screen.getByTestId('upgrade-tuning-lab')).toHaveTextContent('튜닝 랩');
    expect(screen.getByText('MODULE 01 · 대상 선택')).toBeInTheDocument();
    expect(screen.getByText('MODULE 02 · 스킬 회로')).toBeInTheDocument();
    expect(screen.getByText('MODULE 03 · 패치')).toBeInTheDocument();
    expect(screen.getByTestId('upgrade-holo-bay')).toBeInTheDocument();
    expect(screen.getByTestId('upgrade-tab-cache')).toHaveTextContent('🔒');
    expect(screen.getByTestId('upgrade-tab-cache')).toHaveTextContent('3구역');
    expect(screen.getByTestId('upgrade-tab-tilt')).toHaveTextContent('🔒');
    expect(screen.getByTestId('upgrade-tab-tilt')).toHaveTextContent('4구역');

    // 찍기 성공 -> PATCH OK 잠깐 표시 후 자동 소멸
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-patch-ok')).toHaveTextContent('PATCH OK');

    act(() => {
      vi.advanceTimersByTime(950);
    });
    expect(screen.queryByTestId('upgrade-patch-ok')).not.toBeInTheDocument();
  });
});
