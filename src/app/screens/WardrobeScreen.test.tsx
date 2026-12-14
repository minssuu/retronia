import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData, type SaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import type { RoutePath } from '@/app/router';
import { WardrobeScreen } from './WardrobeScreen';

function renderWardrobe(props?: {
  saveData?: SaveData | null;
  onSelectAppearance?: (id: string) => void | Promise<void>;
  onNavigate?: (route: RoutePath) => void;
}) {
  const onSelectAppearance = props?.onSelectAppearance ?? vi.fn();
  const onNavigate = props?.onNavigate ?? vi.fn();
  const saveData = props?.saveData ?? createDefaultSaveData();

  const utils = render(
    <ToastProvider>
      <WardrobeScreen
        saveData={saveData}
        onSelectAppearance={onSelectAppearance}
        onNavigate={onNavigate}
      />
    </ToastProvider>,
  );

  return { ...utils, onSelectAppearance, onNavigate };
}

describe('WardrobeScreen (루시드 외형 5종 택1)', () => {
  afterEach(() => {
    cleanup();
  });

  it('starts on equipped appearance, disables button when equipped, cycles 1..5, and saves on select with toast', async () => {
    const save = { ...createDefaultSaveData(), wardrobe: { appearanceId: 'lucid_01' } };
    const onSelectAppearance = vi.fn();
    const onNavigate = vi.fn();
    const { rerender } = renderWardrobe({ saveData: save, onSelectAppearance, onNavigate });

    expect(screen.getByTestId('wardrobe-stage')).toHaveAttribute('data-appearance-id', 'lucid_01');
    expect(screen.getByTestId('wardrobe-appearance-name')).toHaveTextContent('기본');
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    expect(screen.getByRole('button', { name: '착용 중' })).toBeDisabled();

    // Wrap backwards from 1 -> 5
    fireEvent.click(screen.getByRole('button', { name: '이전 외형' }));
    expect(screen.getByTestId('wardrobe-stage')).toHaveAttribute('data-appearance-id', 'lucid_05');
    expect(screen.getByTestId('wardrobe-appearance-name')).toHaveTextContent('외형 5');

    // Wrap forwards from 5 -> 1 -> 2
    fireEvent.click(screen.getByRole('button', { name: '다음 외형' }));
    expect(screen.getByTestId('wardrobe-stage')).toHaveAttribute('data-appearance-id', 'lucid_01');
    fireEvent.click(screen.getByRole('button', { name: '다음 외형' }));
    expect(screen.getByTestId('wardrobe-stage')).toHaveAttribute('data-appearance-id', 'lucid_02');

    // Missing standing image falls back to silhouette + "그림 준비 중", still selectable
    const img = screen.getByTestId('wardrobe-standing-img');
    fireEvent.error(img);
    expect(screen.getByTestId('wardrobe-standing-placeholder')).toHaveTextContent('그림 준비 중');

    const selectBtn = screen.getByRole('button', { name: '이 외형으로' });
    expect(selectBtn).not.toBeDisabled();
    fireEvent.click(selectBtn);

    await waitFor(() => {
      expect(onSelectAppearance).toHaveBeenCalledWith('lucid_02');
      expect(screen.getByText('외형을 바꿨어요')).toBeInTheDocument();
    });

    // Reflect updated save -> button becomes disabled "착용 중", stays on wardrobe
    rerender(
      <ToastProvider>
        <WardrobeScreen
          saveData={{ ...save, wardrobe: { appearanceId: 'lucid_02' } }}
          onSelectAppearance={onSelectAppearance}
          onNavigate={onNavigate}
        />
      </ToastProvider>,
    );
    expect(screen.getByRole('button', { name: '착용 중' })).toBeDisabled();

    // Back button returns to /home
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    expect(onNavigate).toHaveBeenCalledWith('/home');
  });

  it('supports swipe and PC keyboard (ArrowLeft/ArrowRight/Space/Enter)', async () => {
    const onSelectAppearance = vi.fn();
    renderWardrobe({ onSelectAppearance });
    const stage = screen.getByTestId('wardrobe-stage');

    // Swipe left -> next (lucid_02)
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 280, clientY: 300 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 160, clientY: 305 });
    expect(stage).toHaveAttribute('data-appearance-id', 'lucid_02');

    // Keyboard ArrowRight -> lucid_03, ArrowLeft -> lucid_02
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(stage).toHaveAttribute('data-appearance-id', 'lucid_03');

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(stage).toHaveAttribute('data-appearance-id', 'lucid_02');

    // Space selects lucid_02
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    await waitFor(() => {
      expect(onSelectAppearance).toHaveBeenCalledWith('lucid_02');
    });
  });
});
