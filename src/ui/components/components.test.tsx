import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  BattlePad,
  ConfirmModal,
  DialogBox,
  shouldShowOrientationGuard,
} from '@/ui/components';

describe('shouldShowOrientationGuard', () => {
  it('allows 390x844 portrait and blocks 844x390 landscape', () => {
    expect(
      shouldShowOrientationGuard({ width: 390, height: 844, isCoarsePointer: true }),
    ).toBe(false);
    expect(
      shouldShowOrientationGuard({ width: 844, height: 390, isCoarsePointer: false }),
    ).toBe(true);
    expect(
      shouldShowOrientationGuard({ width: 844, height: 390, isCoarsePointer: true }),
    ).toBe(true);
  });

  it('allows desktop wide screens with fine pointer, blocks landscape touch tablets', () => {
    expect(
      shouldShowOrientationGuard({ width: 1440, height: 900, isCoarsePointer: false }),
    ).toBe(false);
    expect(
      shouldShowOrientationGuard({ width: 1024, height: 768, isCoarsePointer: true }),
    ).toBe(true);
  });
});

describe('DialogBox', () => {
  it('completes typewriter on first tap and advances on next tap', () => {
    const onNext = vi.fn();
    render(
      <DialogBox
        speakerName="로그"
        speakerColor="#F2C14E"
        text="테스트 대사입니다."
        speedMs={100}
        onNext={onNext}
      />,
    );

    const box = screen.getByRole('button');
    // First click finishes typing immediately
    fireEvent.click(box);
    expect(screen.getByText('테스트 대사입니다.')).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();

    // Second click advances
    fireEvent.click(box);
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('BattlePad', () => {
  it('renders joystick and all 7 confirmed buttons with companion color & cooldown', () => {
    const onAction = vi.fn();
    render(
      <BattlePad
        companionId="log"
        cooldowns={{ skill1: { remainingMs: 2500, durationMs: 4000 } }}
        onAction={onAction}
      />,
    );

    expect(screen.getByLabelText('이동 가상 스틱')).toBeInTheDocument();
    const expectedActions = ['jump', 'dash', 'attack', 'skill1', 'skill2', 'skill3', 'buff'];
    for (const action of expectedActions) {
      const btn = document.querySelector(`[data-action="${action}"]`);
      expect(btn).not.toBeNull();
    }

    expect(screen.getByText('2.5')).toBeInTheDocument();

    const attackBtn = document.querySelector('[data-action="attack"]') as HTMLElement;
    fireEvent.pointerDown(attackBtn, { pointerId: 1 });
    fireEvent.pointerUp(attackBtn, { pointerId: 1 });
    expect(onAction).toHaveBeenNthCalledWith(1, 'attack', 'press');
    expect(onAction).toHaveBeenNthCalledWith(2, 'attack', 'release');
  });
});

describe('ConfirmModal', () => {
  it('calls confirm and cancel handlers', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmModal
        open
        title="확인"
        description="진행할까요?"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
