import { describe, expect, it, vi } from 'vitest';
import { createKeyboardControls } from './battleKeyboard';

const key = (type: string, code: string, repeat = false) =>
  new KeyboardEvent(type, { code, repeat, cancelable: true });

describe('PC 키보드 조작', () => {
  it('화살표는 스틱, 대응 키는 누름/뗌, 반복 입력은 무시', () => {
    const input = vi.fn();
    const stop = createKeyboardControls(window, input);
    window.dispatchEvent(key('keydown', 'ArrowRight'));
    window.dispatchEvent(key('keydown', 'ArrowUp'));
    window.dispatchEvent(key('keydown', 'AltLeft'));
    window.dispatchEvent(key('keydown', 'AltLeft', true));
    window.dispatchEvent(key('keyup', 'AltLeft'));
    for (const code of ['ControlLeft', 'KeyA', 'KeyS', 'KeyD', 'KeyF']) window.dispatchEvent(key('keydown', code));
    expect(input.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'axis', x: 1, y: 0 },
      { kind: 'axis', x: 1, y: -1 },
      { kind: 'button', button: 'jump', phase: 'press' },
      { kind: 'button', button: 'jump', phase: 'release' },
      { kind: 'button', button: 'attack', phase: 'press' },
      { kind: 'button', button: 'skill1', phase: 'press' },
      { kind: 'button', button: 'skill2', phase: 'press' },
      { kind: 'button', button: 'skill3', phase: 'press' },
      { kind: 'button', button: 'ultimate', phase: 'press' },
    ]);
    input.mockClear();
    stop();
    // 해제 시 누르고 있던 버튼 취소, 스틱 0
    expect(input.mock.calls.filter((c) => c[0].phase === 'cancel')).toHaveLength(5);
    expect(input.mock.calls.at(-1)?.[0]).toEqual({ kind: 'axis', x: 0, y: 0 });
    window.dispatchEvent(key('keydown', 'KeyA'));
    expect(input.mock.calls.at(-1)?.[0]).toEqual({ kind: 'axis', x: 0, y: 0 });
  });

  it('Alt 키의 브라우저 기본 동작을 막는다', () => {
    const stop = createKeyboardControls(window, () => {});
    const e = key('keyup', 'AltLeft');
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    stop();
  });
});
