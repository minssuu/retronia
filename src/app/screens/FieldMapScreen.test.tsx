import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { FieldMapScreen } from './FieldMapScreen';

function createUnlockedZone2Save() {
  return {
    ...createDefaultSaveData('2026-12-17T00:00:00.000Z'),
    profile: { realName: '루시', prologueSeen: true },
    story: {
      clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6'],
      seenEventIds: [],
      appliedResultIds: [],
      endings: [],
    },
    party: { joined: ['log' as const], featuredCompanion: 'log' as const },
  };
}

function renderFieldMap() {
  return render(
    <ToastProvider>
      <FieldMapScreen
        session={null}
        saveData={createUnlockedZone2Save()}
        onNavigate={vi.fn()}
        onSelectStage={vi.fn()}
        onUpdateRealName={vi.fn()}
        onToggleFullscreen={vi.fn()}
        onSignOut={vi.fn()}
        animateZoneSwitch={true}
        returnStageId="stage_2_1"
      />
    </ToastProvider>,
  );
}

describe('FieldMapScreen 구역 전환 스캔 연출(ZONE LINK)', () => {
  const OriginalImage = globalThis.Image;

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.Image = OriginalImage;
  });

  function mockFastImageLoad() {
    class InstantImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = InstantImage as unknown as typeof Image;
  }

  async function finishZoneTransitionTimers() {
    // out 420ms -> hold
    await act(async () => {
      await vi.advanceTimersByTimeAsync(420);
    });
    // hold min 360ms + preload -> in
    await act(async () => {
      await vi.advanceTimersByTimeAsync(360);
    });
    // in 480ms -> complete
    await act(async () => {
      await vi.advanceTimersByTimeAsync(480);
    });
  }

  it('전환 중 오버레이는 1개만 렌더되고, 종료 후 field-zone-fx가 0개이며 스테이지 노드 클릭이 동작한다', async () => {
    vi.useFakeTimers();
    mockFastImageLoad();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    renderFieldMap();

    // 1-5 클리어 상태이므로 2구역에서 시작
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('2구역 · 크랙의 구역');
    expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);

    // ◀ 클릭: 2구역 -> 1구역 전환 시작 (out)
    fireEvent.click(screen.getByTestId('field-zone-prev'));
    expect(screen.getAllByTestId('field-zone-fx')).toHaveLength(1);
    expect(screen.getByTestId('field-zone-fx').className).toContain('rt-zone-fx--out');

    // out(420ms) -> hold
    await act(async () => {
      await vi.advanceTimersByTimeAsync(420);
    });
    expect(screen.getAllByTestId('field-zone-fx')).toHaveLength(1);
    expect(screen.getByTestId('field-zone-fx').className).toContain('rt-zone-fx--hold');

    // hold(360ms) -> in
    await act(async () => {
      await vi.advanceTimersByTimeAsync(360);
    });
    expect(screen.getAllByTestId('field-zone-fx')).toHaveLength(1);
    expect(screen.getByTestId('field-zone-fx').className).toContain('rt-zone-fx--in');

    // in(480ms) -> 오버레이 DOM 완전 제거
    await act(async () => {
      await vi.advanceTimersByTimeAsync(480);
    });
    expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('1구역 · 로그의 영지');

    // 전환 완료 후 스테이지 노드 클릭이 정상 동작해 상세 시트가 열림
    fireEvent.click(screen.getByTestId('field-node-stage_1_1'));
    expect(screen.getByTestId('field-stage-sheet')).toBeInTheDocument();

    // React 중복 key 경고가 없어야 함
    const dupKeyErrors = errorSpy.mock.calls.filter((args) =>
      args.some((arg) => String(arg).includes('same key')),
    );
    expect(dupKeyErrors).toHaveLength(0);
  });

  it('빠른 ◀ ▶ 연타, 구역 선택 시트, 전환 도중 언마운트 후 재진입에서도 잔상 없이 정상 동작한다', async () => {
    vi.useFakeTimers();
    mockFastImageLoad();

    const first = renderFieldMap();

    // 빠른 연타: 진행 중 추가 클릭은 무시되고 단일 오버레이만 유지
    fireEvent.click(screen.getByTestId('field-zone-prev'));
    fireEvent.click(screen.getByTestId('field-zone-prev'));
    fireEvent.click(screen.getByTestId('field-zone-next'));
    expect(screen.getAllByTestId('field-zone-fx')).toHaveLength(1);

    await finishZoneTransitionTimers();
    expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('1구역 · 로그의 영지');

    // 구역 선택 시트로 2구역 선택
    fireEvent.click(screen.getByTestId('field-zone-badge'));
    fireEvent.click(screen.getByTestId('field-zone-option-zone_2'));
    expect(screen.getAllByTestId('field-zone-fx')).toHaveLength(1);
    await finishZoneTransitionTimers();
    expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('2구역 · 크랙의 구역');

    // 전환 도중 다른 탭으로 이동(언마운트) 후 재진입해도 잔상·잠김 없이 전환 가능
    fireEvent.click(screen.getByTestId('field-zone-prev'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    first.unmount();

    // 언마운트 뒤 남은 타이머를 모두 흘려도 오류 없음
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    renderFieldMap();
    expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('field-zone-prev'));
    expect(screen.getAllByTestId('field-zone-fx')).toHaveLength(1);
    await finishZoneTransitionTimers();
    expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);

    fireEvent.click(screen.getByTestId('field-node-stage_1_1'));
    expect(screen.getByTestId('field-stage-sheet')).toBeInTheDocument();
  });

  it('2구역에서 ▶로 3구역으로 이동하고 3-1 출전 시트(캐시 호감도)와 3-4 준비 중 시트를 표시하며 reduced-motion 시 즉시 전환한다', async () => {
    const onSelectStage = vi.fn();
    const saveZone3 = {
      ...createDefaultSaveData('2026-12-18T00:00:00.000Z'),
      profile: { realName: '루시', prologueSeen: true },
      story: {
        clearedStages: [
          'stage_1_1',
          'stage_1_2',
          'stage_1_3',
          'stage_1_4',
          'stage_1_5', 'stage_1_6',
          'stage_2_1',
          'stage_2_2',
          'stage_2_3',
          'stage_2_4',
          'stage_2_5',
          'stage_3_1',
          'stage_3_2',
          'stage_3_3',
        ],
        seenEventIds: [],
        appliedResultIds: [],
        endings: [],
      },
      party: { joined: ['log' as const, 'crack' as const, 'cache' as const], featuredCompanion: 'log' as const },
    };

    // prefers-reduced-motion: reduce 시 ZONE LINK 오버레이 없이 즉시 전환
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(
        <ToastProvider>
          <FieldMapScreen
            session={null}
            saveData={saveZone3}
            onNavigate={vi.fn()}
            onSelectStage={onSelectStage}
            onUpdateRealName={vi.fn()}
            onToggleFullscreen={vi.fn()}
            onSignOut={vi.fn()}
            animateZoneSwitch={true}
            returnStageId="stage_3_1"
          />
        </ToastProvider>,
      );

      // 2-5 클리어 상태이므로 3구역이 기본 활성 구역이며, ▶로 4구역 이동 가능
      expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('3구역 · 캐시의 아카이브');
      expect(screen.getByTestId('field-clear-count')).toHaveTextContent('3/5');
      expect(screen.getByTestId('field-zone-next')).not.toBeDisabled();

      // ▶ 클릭으로 4구역 이동 확인 (뒤에 5구역이 있어 ▶ 활성)
      fireEvent.click(screen.getByTestId('field-zone-next'));
      expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
      expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('4구역 · 1UP 랜드');
      // 5구역(백도어)이 생겨 4구역에서도 ▶가 남는다
      expect(screen.getByTestId('field-zone-next')).not.toBeDisabled();

      // ◀ 클릭으로 3구역 복귀 후 2구역 이동 -> ▶ 클릭으로 3구역 복귀
      fireEvent.click(screen.getByTestId('field-zone-prev'));
      expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('3구역 · 캐시의 아카이브');

      // ◀ 클릭으로 2구역 이동 -> ▶ 클릭으로 3구역 복귀 (reduced-motion이므로 스캔 오버레이 없이 즉시 전환)
      fireEvent.click(screen.getByTestId('field-zone-prev'));
      expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
      expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('2구역 · 크랙의 구역');

      fireEvent.click(screen.getByTestId('field-zone-next'));
      expect(screen.queryAllByTestId('field-zone-fx')).toHaveLength(0);
      expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('3구역 · 캐시의 아카이브');

      // 3-1 노드 탭 -> 하단 시트(배경 미리보기·캐시 호감도·출전 버튼 활성)
      fireEvent.click(screen.getByTestId('field-node-stage_3_1'));
      const sheet31 = screen.getByRole('dialog', { name: '3-1 중앙 열람홀' });
      expect(sheet31).toHaveTextContent('♥ 캐시 +5');
      expect(sheet31.querySelector('img')?.getAttribute('src')).toMatch(
        /assets\/game\/backgrounds\/cache_archive_hall\.jpg$/,
      );
      expect(screen.getByTestId('field-deploy-btn')).not.toBeDisabled();
      fireEvent.click(screen.getByTestId('field-deploy-btn'));
      expect(onSelectStage).toHaveBeenCalledWith('stage_3_1');

      // 3-4 노드 탭 -> 준비 중 시트 + 출전 비활성
      fireEvent.click(screen.getByTestId('field-node-stage_3_4'));
      const sheet34 = screen.getByRole('dialog', { name: '3-4 관측 천문대' });
      expect(sheet34).toHaveTextContent('준비 중');
      expect(screen.getByTestId('field-stage-wip')).toBeInTheDocument();
      expect(sheet34.querySelector('img')?.getAttribute('src')).toMatch(
        /assets\/game\/backgrounds\/cache_observatory\.jpg$/,
      );
      expect(screen.getByTestId('field-deploy-btn')).toBeDisabled();
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it('3-5 클리어 후 4구역이 열리고 4-1 탭 시 출전 시트와 tilt_arcade 배경을 표시한다', () => {
    const saveZone4 = {
      ...createDefaultSaveData('2026-12-18T00:00:00.000Z'),
      profile: { realName: '루시', prologueSeen: true },
      story: {
        clearedStages: [
          'stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6',
          'stage_2_1', 'stage_2_2', 'stage_2_3', 'stage_2_4', 'stage_2_5',
          'stage_3_1', 'stage_3_2', 'stage_3_3', 'stage_3_4', 'stage_3_5',
        ],
        seenEventIds: [],
        appliedResultIds: [],
        endings: [],
      },
      party: { joined: ['log' as const, 'crack' as const, 'cache' as const], featuredCompanion: 'log' as const },
    };

    render(
      <ToastProvider>
        <FieldMapScreen
          session={null}
          saveData={saveZone4}
          onNavigate={vi.fn()}
          onSelectStage={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
          animateZoneSwitch={false}
          returnStageId="stage_4_1"
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('4구역 · 1UP 랜드');
    expect(screen.getByTestId('field-clear-count')).toHaveTextContent('0/5');
    expect(screen.getByTestId('field-zone-next')).not.toBeDisabled();

    fireEvent.click(screen.getByTestId('field-node-stage_4_1'));
    const sheet41 = screen.getByRole('dialog', { name: '4-1 1UP 오락실' });
    expect(screen.queryByTestId('field-stage-wip')).toBeNull();
    expect(sheet41.querySelector('img')?.getAttribute('src')).toMatch(
      /assets\/game\/backgrounds\/tilt_arcade\.jpg$/,
    );
    expect(screen.getByTestId('field-deploy-btn')).toBeEnabled();
  });
  it('전투에서 돌아오면 그 스테이지가 있는 구역 지도를 연다', () => {
    render(
      <ToastProvider>
        <FieldMapScreen
          session={null}
          saveData={createDefaultSaveData('2026-12-22T00:00:00.000Z')}
          onNavigate={vi.fn()}
          onSelectStage={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
          animateZoneSwitch={false}
          returnStageId="stage_5_1"
        />
      </ToastProvider>,
    );
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('5구역 · 백도어');
  });

  it('필드를 누르면 대륙 전체 지도가 먼저 나오고, 구역을 누르면 그 구역 지도로 들어갔다가 돌아올 수 있다', () => {
    render(
      <ToastProvider>
        <FieldMapScreen
          session={null}
          saveData={createUnlockedZone2Save()}
          onNavigate={vi.fn()}
          onSelectStage={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
          animateZoneSwitch={false}
        />
      </ToastProvider>,
    );
    expect(screen.getByTestId('world-map')).toBeInTheDocument();
    expect(screen.queryByTestId('field-zone-badge')).toBeNull();
    expect(screen.getByTestId('world-clear-count')).toHaveTextContent('6/26');
    expect(screen.getByRole('button', { name: '1구역 · 로그의 영지 (6/6)' })).toBeInTheDocument();
    expect(screen.getAllByTestId('world-lucid-marker')).toHaveLength(1);

    // 잠긴 구역은 안내만 띄우고 그대로
    fireEvent.click(screen.getByTestId('world-zone-zone_3'));
    expect(screen.getByText('2구역을 먼저 클리어해 주세요')).toBeInTheDocument();
    expect(screen.getByTestId('world-map')).toBeInTheDocument();

    // 진행 중인 구역(이미 골라져 있는 값)도 바로 들어간다
    fireEvent.click(screen.getByTestId('world-zone-zone_2'));
    expect(screen.queryByTestId('world-map')).toBeNull();
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('2구역 · 크랙의 구역');

    fireEvent.click(screen.getByTestId('field-world-btn'));
    fireEvent.click(screen.getByTestId('world-zone-zone_1'));
    expect(screen.getByTestId('field-zone-badge')).toHaveTextContent('1구역 · 로그의 영지');

    // 필드 탭을 다시 눌러도 대륙 지도로
    fireEvent.click(screen.getByRole('button', { name: '필드' }));
    expect(screen.getByTestId('world-map')).toBeInTheDocument();
  });
});
