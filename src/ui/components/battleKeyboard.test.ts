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

  it('KeyE는 회복 콜백을, Escape는 일시정지 콜백을 호출하고 반복 입력은 무시한다', () => {
    const input = vi.fn();
    const onHeal = vi.fn();
    const onPause = vi.fn();
    const stop = createKeyboardControls(window, input, { onHeal, onPause });

    const healEv = key('keydown', 'KeyE');
    window.dispatchEvent(healEv);
    expect(healEv.defaultPrevented).toBe(true);
    window.dispatchEvent(key('keydown', 'KeyE', true));
    expect(onHeal).toHaveBeenCalledTimes(1);

    const escEv = key('keydown', 'Escape');
    window.dispatchEvent(escEv);
    expect(escEv.defaultPrevented).toBe(true);
    window.dispatchEvent(key('keydown', 'Escape', true));
    expect(onPause).toHaveBeenCalledTimes(1);

    // 입력창 포커스 중에는 KeyE 무시
    const box = document.createElement('input');
    document.body.appendChild(box);
    const typingEv = new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true, cancelable: true });
    box.dispatchEvent(typingEv);
    expect(onHeal).toHaveBeenCalledTimes(1);
    box.remove();

    stop();
  });
});
