import { useEffect, useRef } from 'react';
import type { ButtonId, InputCommand } from '@/shared/game-interface';

/**
 * PC 키보드 조작.
 * 화살표 = 이동(아래 화살표 포함), Alt = 점프, Ctrl = 기본공격,
 * A/S/D = 광역/원거리/합동, F = 필살기, Shift = 대시, Q = 버프,
 * E = 회복팩, R = 방어 칩, T = 오버클럭 앰플, Escape = 일시정지.
 */
export const KEY_BINDINGS: Record<string, ButtonId> = {
  AltLeft: 'jump',
  AltRight: 'jump',
  ControlLeft: 'attack',
  ControlRight: 'attack',
  KeyA: 'skill1',
  KeyS: 'skill2',
  KeyD: 'skill3',
  KeyF: 'ultimate',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
  KeyQ: 'buff',
};

export interface KeyboardControlCallbacks {
  onHeal?: () => void;
  onSupply?: (item: 'shieldChip' | 'overclockAmpule') => void;
  onPause?: () => void;
}

const SUPPLY_KEYS: Record<string, 'shieldChip' | 'overclockAmpule'> = {
  KeyR: 'shieldChip',
  KeyT: 'overclockAmpule',
};

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

export function createKeyboardControls(
  target: Window,
  onInput: (command: InputCommand) => void,
  callbacks?: KeyboardControlCallbacks,
) {
  const arrows = new Set<string>();
  const held = new Map<string, ButtonId>();
  let axis = { x: 0, y: 0 };

  const sendAxis = () => {
    let x = 0;
    let y = 0;
    for (const code of arrows) {
      const [dx, dy] = ARROWS[code] ?? [0, 0];
      x += dx;
      y += dy;
    }
    if (x === axis.x && y === axis.y) return;
    axis = { x, y };
    onInput({ kind: 'axis', x, y });
  };

  const down = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    if (e.code === 'KeyE') {
      if (!callbacks?.onHeal) return;
      e.preventDefault();
      if (e.repeat) return;
      callbacks.onHeal();
      return;
    }
    const supply = SUPPLY_KEYS[e.code];
    if (supply) {
      if (!callbacks?.onSupply) return;
      e.preventDefault();
      if (e.repeat) return;
      callbacks.onSupply(supply);
      return;
    }
    if (e.code === 'Escape') {
      if (!callbacks?.onPause) return;
      e.preventDefault();
      if (e.repeat) return;
      callbacks.onPause();
      return;
    }
    if (e.code in ARROWS) {
      e.preventDefault();
      arrows.add(e.code);
      sendAxis();
      return;
    }
    const button = KEY_BINDINGS[e.code];
    if (!button) return;
    e.preventDefault();
    if (e.repeat || held.has(e.code)) return;
    held.set(e.code, button);
    onInput({ kind: 'button', button, phase: 'press' });
  };

  const up = (e: KeyboardEvent) => {
    if (e.code in ARROWS) {
      e.preventDefault();
      arrows.delete(e.code);
      sendAxis();
      return;
    }
    const button = held.get(e.code);
    if (KEY_BINDINGS[e.code]) e.preventDefault(); // Alt 단독 입력으로 브라우저 메뉴가 열리지 않게
    if (!button) return;
    held.delete(e.code);
    onInput({ kind: 'button', button, phase: 'release' });
  };

  const reset = () => {
    for (const button of held.values()) onInput({ kind: 'button', button, phase: 'cancel' });
    held.clear();
    arrows.clear();
    sendAxis();
  };

  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', reset);
  return () => {
    reset();
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', reset);
  };
}

export function useKeyboardControls(
  onInput: (command: InputCommand) => void,
  enabled: boolean,
  callbacks?: KeyboardControlCallbacks,
) {
  const ref = useRef(onInput);
  ref.current = onInput;
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;
  useEffect(() => {
    if (!enabled) return;
    return createKeyboardControls(
      window,
      (command) => ref.current(command),
      {
        onHeal: () => cbRef.current?.onHeal?.(),
        onSupply: (item) => cbRef.current?.onSupply?.(item),
        onPause: () => cbRef.current?.onPause?.(),
      },
    );
  }, [enabled]);
}
