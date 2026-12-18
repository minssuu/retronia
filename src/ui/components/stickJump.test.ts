import { describe, expect, it } from 'vitest';
import { createStickJump } from './stickJump';

function setup() {
  const events: string[] = [];
  let pending: (() => void) | null = null;
  const sj = createStickJump((ph) => events.push(ph), {
    setTimer: (fn) => {
      pending = fn;
      return 1;
    },
    clearTimer: () => {
      pending = null;
    },
  });
  return { sj, events, fire: () => pending?.() };
}

describe('스틱 위로 점프', () => {
  it('위로 올렸다 떼면 1단만', () => {
    const { sj, events } = setup();
    sj.update(0, -1);
    sj.update(0, 0);
    expect(events).toEqual(['press', 'release']);
  });

  it('위로 계속 유지하면 최고점에서 자동 2단 (한 번만)', () => {
    const { sj, events, fire } = setup();
    sj.update(0, -1);
    fire();
    sj.update(0.1, -1);
    expect(events).toEqual(['press', 'release', 'press']);
  });

  it('떼었다 다시 올리면 그 순간 2단', () => {
    const { sj, events } = setup();
    sj.update(0, -1);
    sj.update(1, 0);
    sj.update(0, -1);
    expect(events).toEqual(['press', 'release', 'press']);
  });

  it('좌우로 미는 중 살짝 위로 올라간 건 점프가 아님', () => {
    const { sj, events } = setup();
    sj.update(1, -0.3);
    sj.update(0.9, -0.38);
    expect(events).toEqual([]);
  });

  it('위 대각선으로 밀면 점프 (좌우 이동은 축 입력으로 계속)', () => {
    const { sj, events } = setup();
    sj.update(0.7, -0.7);
    expect(events).toEqual(['press']);
    sj.update(-0.7, -0.7);
    expect(events).toEqual(['press']);
    sj.update(1, 0);
    expect(events).toEqual(['press', 'release']);
  });
});
