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
      clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5'],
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
});
