import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { InputCommand } from '@/shared/game-interface';
import {
  BattlePad,
  computeStickFromPoint,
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
    fireEvent.click(box);
    expect(screen.getByText('테스트 대사입니다.')).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();

    fireEvent.click(box);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('advances with Space, ignores repeat and typing in inputs', () => {
    const onNext = vi.fn();
    render(
      <>
        <input aria-label="이름" />
        <DialogBox text="스페이스 테스트" speedMs={100} onNext={onNext} />
      </>,
    );
    fireEvent.keyDown(window, { code: 'Space' });
    expect(screen.getByText('스페이스 테스트')).toBeInTheDocument();
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { code: 'Space', repeat: true });
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { code: 'Space' });
    expect(onNext).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByLabelText('이름'), { code: 'Space' });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('BattlePad & InputCommand conversion', () => {
  const stickRect = { left: 0, top: 0, right: 140, bottom: 140, width: 140, height: 140 };

  it('applies stick deadzone and zeroes axis when pointer leaves stick bounds', () => {
    // Center (70, 70) + tiny 3px move -> inside deadzone -> axis 0
    const insideDeadzone = computeStickFromPoint(73, 70, stickRect);
    expect(insideDeadzone.insideBounds).toBe(true);
    expect(insideDeadzone.axisX).toBe(0);
    expect(insideDeadzone.axisY).toBe(0);

    // Drag to right edge inside rect (130, 70) -> full +1 X
    const fullRight = computeStickFromPoint(130, 70, stickRect);
    expect(fullRight.insideBounds).toBe(true);
    expect(fullRight.axisX).toBe(1);
    expect(fullRight.axisY).toBe(0);

    // Drag outside stick bounds (155, 70) -> exited -> axis 0
    const outside = computeStickFromPoint(155, 70, stickRect);
    expect(outside.insideBounds).toBe(false);
    expect(outside.axisX).toBe(0);
    expect(outside.axisY).toBe(0);
  });

  it('renders 3-row right buttons ([buff,jump,dash] / [skill1,skill2] / [skill3,attack]), emits cancel on drag-out, and supports multi-touch', () => {
    const commands: InputCommand[] = [];
    render(
      <BattlePad
        companionId="log"
        cooldowns={{ skill1: { remainingMs: 2500, durationMs: 4000 } }}
        onInput={(cmd) => commands.push(cmd)}
      />,
    );

    const row1 = Array.from(document.querySelectorAll('[data-pad-row="1"] [data-action]')).map((el) =>
      el.getAttribute('data-action'),
    );
    const row2 = Array.from(document.querySelectorAll('[data-pad-row="2"] [data-action]')).map((el) =>
      el.getAttribute('data-action'),
    );
    const row3 = Array.from(document.querySelectorAll('[data-pad-row="3"] [data-action]')).map((el) =>
      el.getAttribute('data-action'),
    );
    expect(row1).toEqual(['buff', 'jump', 'dash']);
    expect(row2).toEqual(['skill1', 'skill2']);
    expect(row3).toEqual(['skill3', 'attack']);
    expect(screen.queryByText(/7-BTN COMMAND PAD/i)).not.toBeInTheDocument();

    const stick = screen.getByLabelText('이동 가상 스틱');
    const jumpBtn = document.querySelector('[data-action="jump"]') as HTMLElement;
    const attackBtn = document.querySelector('[data-action="attack"]') as HTMLElement;

    expect(screen.getByText('2.5')).toBeInTheDocument();

    // Mock bounding rects
    vi.spyOn(stick, 'getBoundingClientRect').mockReturnValue(stickRect as DOMRect);
    vi.spyOn(jumpBtn, 'getBoundingClientRect').mockReturnValue({
      left: 200,
      top: 200,
      right: 254,
      bottom: 254,
      width: 54,
      height: 54,
    } as DOMRect);
    vi.spyOn(attackBtn, 'getBoundingClientRect').mockReturnValue({
      left: 280,
      top: 200,
      right: 352,
      bottom: 272,
      width: 72,
      height: 72,
    } as DOMRect);

    // Multi-touch: pointer 1 moves stick right, pointer 2 presses jump, pointer 3 presses attack
    fireEvent.pointerDown(stick, { pointerId: 1, clientX: 120, clientY: 70 });
    fireEvent.pointerDown(jumpBtn, { pointerId: 2, clientX: 220, clientY: 220 });
    fireEvent.pointerDown(attackBtn, { pointerId: 3, clientX: 300, clientY: 220 });

    expect(commands).toContainEqual({ kind: 'axis', x: 1, y: 0 });
    expect(commands).toContainEqual({ kind: 'button', button: 'jump', phase: 'press' });
    expect(commands).toContainEqual({ kind: 'button', button: 'attack', phase: 'press' });

    // Pointer 2 drags outside jump button -> emits cancel, and later pointerUp does NOT emit release
    fireEvent.pointerMove(jumpBtn, { pointerId: 2, clientX: 150, clientY: 220 });
    fireEvent.pointerUp(jumpBtn, { pointerId: 2, clientX: 150, clientY: 220 });
    expect(commands).toContainEqual({ kind: 'button', button: 'jump', phase: 'cancel' });
    expect(commands).not.toContainEqual({ kind: 'button', button: 'jump', phase: 'release' });

    // Pointer 3 releases attack normally inside button
    fireEvent.pointerUp(attackBtn, { pointerId: 3, clientX: 300, clientY: 220 });
    expect(commands).toContainEqual({ kind: 'button', button: 'attack', phase: 'release' });

    // Pointer 1 drags outside stick area -> resets axis to (0, 0)
    fireEvent.pointerMove(stick, { pointerId: 1, clientX: 180, clientY: 70 });
    expect(commands[commands.length - 1]).toEqual({ kind: 'axis', x: 0, y: 0 });
  });

  it('blocks input for disabledButtons and clears held pointers when paused', () => {
    const commands: InputCommand[] = [];
    const { rerender } = render(
      <BattlePad
        companionId="log"
        disabledButtons={['attack']}
        onInput={(cmd) => commands.push(cmd)}
      />,
    );

    const attackBtn = document.querySelector('[data-action="attack"]') as HTMLElement;
    const jumpBtn = document.querySelector('[data-action="jump"]') as HTMLElement;

    fireEvent.pointerDown(attackBtn, { pointerId: 1 });
    expect(commands).toHaveLength(0);

    fireEvent.pointerDown(jumpBtn, { pointerId: 2 });
    expect(commands).toContainEqual({ kind: 'button', button: 'jump', phase: 'press' });

    // Pausing clears active held button with cancel
    rerender(
      <BattlePad
        companionId="log"
        disabledButtons={['attack']}
        paused
        onInput={(cmd) => commands.push(cmd)}
      />,
    );
    expect(commands).toContainEqual({ kind: 'button', button: 'jump', phase: 'cancel' });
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
