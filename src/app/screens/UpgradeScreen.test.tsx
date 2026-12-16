import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { calculateTotalAp } from '@/app/upgrade/skillTree';
import { UpgradeScreen } from './UpgradeScreen';

function createProgressSave(overrides?: {
  clearedStages?: string[];
  joined?: Array<'log' | 'crack' | 'tilt' | 'cache'>;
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
  };
}

describe('UpgradeScreen (AP 스킬트리)', () => {
  afterEach(() => {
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

  it('체험판 안내·동료 잠금·문턱 규칙·찍기/빼기·무료 초기화를 처리한다', () => {
    render(
      <ToastProvider>
        <UpgradeScreen
          session={null}
          saveData={createProgressSave()}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('upgrade-trial-banner')).toHaveTextContent(
      '체험판 · 전투 반영은 준비 중',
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

    // 무료 초기화 확인 모달 -> 모든 AP 반환
    fireEvent.click(screen.getByTestId('upgrade-reset-btn'));
    expect(screen.getByText('찍은 AP를 모두 돌려받을까요? (무료)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '초기화' }));
    expect(screen.getByTestId('upgrade-ap-value')).toHaveTextContent('08/08');
  });
});
