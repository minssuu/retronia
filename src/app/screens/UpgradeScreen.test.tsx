import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import {
  calculateTotalAp,
  deserializeSkillTree,
  filterPartySkillTree,
  ROLE_TREE_ORDER,
  serializeSkillTree,
  SKILL_TREES,
  type SavedSkillTree,
} from '@/app/upgrade/skillTree';
import {
  SKILL_TREE_REFUND_TOAST,
  SKILL_TREE_SAVE_DEBOUNCE_MS,
  UpgradeScreen,
} from './UpgradeScreen';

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
        'stage_1_6',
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

describe('UpgradeScreen (튜닝 랩 v2 · 역할별)', () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it('클리어 스테이지 기준으로 총 AP를 계산한다(일반 1, 보스 stage_1_6 및 *_5 = 3)', () => {
    expect(calculateTotalAp([])).toBe(0);
    expect(calculateTotalAp(['stage_1_1', 'stage_1_2'])).toBe(2);
    // 1구역: stage_1_1~1_5 일반 각 1 AP (총 5 AP), stage_1_6 보스 3 AP (총 8 AP)
    expect(
      calculateTotalAp(['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5']),
    ).toBe(5);
    expect(
      calculateTotalAp([
        'stage_1_1',
        'stage_1_2',
        'stage_1_3',
        'stage_1_4',
        'stage_1_5',
        'stage_1_6',
      ]),
    ).toBe(8);
    expect(
      calculateTotalAp([
        'stage_1_1',
        'stage_1_2',
        'stage_1_3',
        'stage_1_4',
        'stage_1_5',
        'stage_1_6',
        'stage_2_1',
      ]),
    ).toBe(9);
    // 2~5구역 보스(stage_2_5, 3_5, 4_5, 5_5) 각 3 AP
    expect(calculateTotalAp(['stage_2_5', 'stage_3_5', 'stage_4_5', 'stage_5_5'])).toBe(12);
    // 중복 및 구버전 1-7 무시
    expect(calculateTotalAp(['stage_1_1', 'stage_1_1', 'stage_1_7', 'stage_2_6'])).toBe(1);
  });

  it('기획서 8장의 칸 ID·최대 랭크와 같다', () => {
    const ids = ROLE_TREE_ORDER.map((role) =>
      SKILL_TREES[role].branches.map((b) => b.nodes.map((n) => `${n.id}(${n.maxRank})`).join(' ')),
    );
    expect(ids).toEqual([
      [
        'atk_base(5) atk_power(5) atk_speed(3) atk_finisher(1)',
        'skl_dmg(5) skl_cd(5) skl_joint(3) skl_reset(1)',
        'crt_rate(5) crt_dmg(3) crt_sp(3) crt_execute(1)',
      ],
      [
        'hp_max(5) hp_regen(3) hp_last(1)',
        'def_reduce(5) def_inv(3) def_reflect(1)',
        'mov_speed(3) mov_dash(3) mov_ghost(1)',
      ],
      [
        'cache_barrier(5) cache_emergency(3)',
        'drone_dmg(5) drone_rate(5) drone_more(2)',
        'tilt_amp(5) tilt_cd(5) tilt_dur(3) tilt_jackpot(4)',
      ],
    ]);
    expect(SKILL_TREES.support.branches.map((b) => b.requires)).toEqual(['cache', 'cache', 'tilt']);
  });

  function renderLab(save = createProgressSave(), onSaveSkillTree = vi.fn()) {
    render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={save}
          onSaveSkillTree={onSaveSkillTree}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );
    return onSaveSkillTree;
  }

  it('역할 3칸·문턱 규칙·찍기/빼기·무료 초기화를 처리한다', () => {
    const onSaveSkillTree = renderLab();

    expect(screen.getByTestId('upgrade-trial-banner')).toHaveTextContent('저장됨 · 전투에 바로 반영돼요');
    expect(screen.getByTestId('upgrade-trial-banner')).not.toHaveTextContent('준비 중');
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('08/08');
    expect(screen.getByTestId('upgrade-tab-attack')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('upgrade-tab-defense')).toHaveTextContent('방어');
    expect(screen.getByTestId('upgrade-tab-support')).toHaveTextContent('지원');

    // 공격: 로그·크랙 홀로그램 두 명
    expect(screen.getByTestId('upgrade-holo-log')).toBeInTheDocument();
    expect(screen.getByTestId('upgrade-holo-crack')).toBeInTheDocument();

    // 기본기 1단(문턱 2)은 처음엔 못 찍음
    fireEvent.click(screen.getByTestId('upgrade-node-0-1'));
    expect(screen.getByTestId('upgrade-plus-btn')).toBeDisabled();

    fireEvent.click(screen.getByTestId('upgrade-node-0-0'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('06/08');

    fireEvent.click(screen.getByTestId('upgrade-node-0-1'));
    expect(screen.getByTestId('upgrade-plus-btn')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('05/08');
    expect(screen.getByTestId('upgrade-tab-attack')).toHaveTextContent('3 AP');

    // 문턱 보호: 아래 칸 빼기 불가
    fireEvent.click(screen.getByTestId('upgrade-node-0-0'));
    expect(screen.getByTestId('upgrade-minus-btn')).toBeDisabled();

    // 방어 탭: 루시드 한 명
    fireEvent.click(screen.getByTestId('upgrade-tab-defense'));
    expect(screen.getByTestId('upgrade-summary')).toHaveTextContent('루시드');
    expect(screen.getByTestId('upgrade-holo-lucid')).toBeInTheDocument();
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('생명 회로');
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('04/08');

    fireEvent.click(screen.getByTestId('upgrade-reset-btn'));
    expect(screen.getByText('찍은 AP를 모두 돌려받을까요? (무료)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '초기화' }));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('08/08');
    expect(onSaveSkillTree).toHaveBeenLastCalledWith({});
  });

  it('지원: 합류 전 동료의 홀로그램은 잠긴 실루엣, 그 열은 찍을 수 없다', () => {
    renderLab(createProgressSave({ joined: ['log', 'crack', 'cache'] }));
    fireEvent.click(screen.getByTestId('upgrade-tab-support'));

    expect(screen.getByTestId('upgrade-holo-cache')).toHaveAttribute('data-locked', 'false');
    expect(screen.getByTestId('upgrade-holo-tilt')).toHaveAttribute('data-locked', 'true');
    expect(screen.getByTestId('upgrade-holo-tilt')).toHaveTextContent('4구역 합류');

    // 캐시 배리어는 찍힘
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('07/08');

    // 틸트 버프 열은 잠김
    fireEvent.click(screen.getByTestId('upgrade-node-2-0'));
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('버프 증폭');
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('틸트 합류 후 (4구역)');
    expect(screen.getByTestId('upgrade-plus-btn')).toBeDisabled();
  });

  it('핵심 칸도 준비 중 없이 찍힌다(잭팟 4랭크)', () => {
    const onSave = renderLab(
      createProgressSave({
        joined: ['log', 'crack', 'cache', 'tilt'],
        tree: { support: { tilt_amp: 5, tilt_cd: 1 } },
      }),
    );
    fireEvent.click(screen.getByTestId('upgrade-tab-support'));
    fireEvent.click(screen.getByTestId('upgrade-node-2-3'));
    expect(screen.getByTestId('upgrade-node-2-3')).toHaveClass('is-core');
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('잭팟');
    expect(screen.getByTestId('upgrade-plus-btn')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-detail-rank')).toHaveTextContent('1/4');
    expect(screen.getByTestId('upgrade-detail-panel')).toHaveTextContent('10%');
    expect(onSave).not.toHaveBeenCalled();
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

    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('05/08');
    expect(onSaveSkillTree).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(SKILL_TREE_SAVE_DEBOUNCE_MS);
    });
    expect(onSaveSkillTree).toHaveBeenCalledTimes(1);
    expect(onSaveSkillTree).toHaveBeenLastCalledWith({ attack: { atk_base: 3 } });

    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(onSaveSkillTree).toHaveBeenCalledTimes(1);
    unmount();
    expect(onSaveSkillTree).toHaveBeenCalledTimes(2);
    expect(onSaveSkillTree).toHaveBeenLastCalledWith({ attack: { atk_base: 4 } });
  });

  it('저장된 트리를 복원하고, 남은 AP가 음수면 뒤쪽 칸부터 깎아 맞춘다', () => {
    renderLab(createProgressSave({ tree: { attack: { atk_base: 2, atk_power: 1 }, defense: { hp_max: 2 } } }));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('03/08');
    expect(screen.getByTestId('upgrade-detail-rank')).toHaveTextContent('2/5');

    const { allocations, trimmed, legacyRefund } = deserializeSkillTree(
      { attack: { atk_base: 3, atk_power: 2, atk_speed: 2 } },
      4,
    );
    expect(trimmed).toBe(true);
    expect(legacyRefund).toBe(false);
    expect(serializeSkillTree(allocations)).toEqual({ attack: { atk_base: 3, atk_power: 1 } });
  });

  it('v1(인물별) 저장은 전부 AP로 돌려주고 안내 토스트를 띄운 뒤 정리된 트리를 저장한다', () => {
    const onSave = renderLab(
      createProgressSave({ tree: { log: { log_atk_0: 4, log_atk_1: 2 }, crack: { crack_atk_0: 1 } } }),
    );
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('08/08');
    expect(screen.getByText(SKILL_TREE_REFUND_TOAST)).toBeInTheDocument();
    expect(onSave).toHaveBeenCalledWith({});
  });

  it('전투로 보낼 때 지원 칸은 그 스테이지에 있는 동료 것만 남긴다', () => {
    const tree: SavedSkillTree = {
      attack: { atk_base: 2 },
      defense: { hp_max: 1 },
      support: { cache_barrier: 2, drone_more: 1, tilt_amp: 3 },
      log: { log_atk_0: 3 },
    };
    expect(filterPartySkillTree(tree, ['log', 'crack', 'cache'])).toEqual({
      attack: { atk_base: 2 },
      defense: { hp_max: 1 },
      support: { cache_barrier: 2, drone_more: 1 },
    });
    expect(filterPartySkillTree(tree, ['log'])).toEqual({
      attack: { atk_base: 2 },
      defense: { hp_max: 1 },
    });
  });

  it('튜닝 랩 모듈 3칸·홀로그램·찍기 성공 PATCH OK를 렌더한다', () => {
    vi.useFakeTimers();
    renderLab();

    expect(screen.getByTestId('upgrade-tuning-lab')).toHaveTextContent('RETRONiA // TUNING LAB');
    expect(screen.getByText('MODULE 01 · 대상 선택')).toBeInTheDocument();
    expect(screen.getByText('MODULE 02 · 스킬 회로')).toBeInTheDocument();
    expect(screen.getByText('MODULE 03 · 패치')).toBeInTheDocument();
    expect(screen.getByTestId('upgrade-holo-bay')).toHaveClass('rt-lab-bay--duo');

    fireEvent.click(screen.getByTestId('upgrade-plus-btn'));
    expect(screen.getByTestId('upgrade-patch-ok')).toHaveTextContent('PATCH OK');
    act(() => {
      vi.advanceTimersByTime(950);
    });
    expect(screen.queryByTestId('upgrade-patch-ok')).not.toBeInTheDocument();
  });

  it('역할 탭 전환 시 튜닝 랩 색 변수(--rt-lab-tone, --rt-lab-tone-rgb)가 초록·파랑·보라로 바뀐다', () => {
    renderLab(createProgressSave({ joined: ['log', 'crack', 'cache', 'tilt'] }));
    const lab = screen.getByTestId('upgrade-tuning-lab');

    expect(lab).toHaveAttribute('data-role', 'attack');
    expect(lab.style.getPropertyValue('--rt-lab-tone')).toBe('#4dff9a');
    expect(lab.style.getPropertyValue('--rt-lab-tone-rgb')).toBe('77, 255, 154');
    expect(screen.getByAltText('로그 홀로그램 도트')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/dots/log_lab.png'),
    );
    expect(screen.getByAltText('크랙 홀로그램 도트')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/dots/crack_lab.png'),
    );

    fireEvent.click(screen.getByTestId('upgrade-tab-defense'));
    expect(lab).toHaveAttribute('data-role', 'defense');
    expect(lab.style.getPropertyValue('--rt-lab-tone')).toBe('#4aa8ff');
    expect(lab.style.getPropertyValue('--rt-lab-tone-rgb')).toBe('74, 168, 255');

    fireEvent.click(screen.getByTestId('upgrade-tab-support'));
    expect(lab).toHaveAttribute('data-role', 'support');
    expect(lab.style.getPropertyValue('--rt-lab-tone')).toBe('#b48cff');
    expect(lab.style.getPropertyValue('--rt-lab-tone-rgb')).toBe('180, 140, 255');
    expect(screen.getByAltText('캐시 홀로그램 도트')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/dots/cache.png'),
    );
    expect(screen.getByAltText('틸트 홀로그램 도트')).toHaveAttribute(
      'src',
      expect.stringContaining('assets/ui/dots/tilt.png'),
    );
  });
});
