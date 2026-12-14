import { afterEach, expect, it, vi } from 'vitest';
import { createPrototypeGame } from './prototypeGame';
import stage from '@data/stages/stage_1_2.json';

afterEach(() => { document.body.innerHTML = ''; });

function setup() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const game = createPrototypeGame(container, {
    stageId: 'stage_1_2', companions: ['log'], assetBaseUrl: '/assets/game/', data: { stage },
    avatar: { hair: null, eyes: null, top: null, bottom: null, onepiece: null, shoes: null, headAccessory: null, handProp: null },
  });
  const iframe = container.querySelector('iframe')!;
  const posted: object[] = [];
  vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation((m: unknown) => { posted.push(m as object); });
  const from = (data: object) => window.dispatchEvent(new MessageEvent('message',
    { data: { source: 'retronia-adventure', ...data }, source: iframe.contentWindow }));
  return { game, iframe, posted, from };
}

it('4번 영역에 삽입 모드로 띄우고, 준비되면 시작·입력을 넘긴다', () => {
  const { game, iframe, posted, from } = setup();
  expect(iframe.getAttribute('src')).toMatch(/adventure\/index\.html\?embed=1$/);
  const ready = vi.fn();
  game.on('ready', ready);
  game.input({ kind: 'axis', x: 1, y: 0 }); // 시작 전 입력은 버림
  from({ kind: 'ready' });
  expect(ready).toHaveBeenCalledWith({ stageId: 'stage_1_2' });
  game.start();
  game.input({ kind: 'axis', x: 1, y: 0 });
  game.input({ kind: 'button', button: 'jump', phase: 'press' });
  expect(posted).toEqual([
    { source: 'retronia-host', kind: 'start' },
    { source: 'retronia-host', kind: 'axis', x: 1, y: 0 },
    { source: 'retronia-host', kind: 'button', button: 'jump', phase: 'press' },
  ]);
});

it('처치로 SP가 차고 필살기 후 0, 상태는 HUD로, 완주는 클리어 결과로', () => {
  const { game, posted, from } = setup();
  const hud = vi.fn();
  const result = vi.fn();
  game.on('hud', hud);
  game.on('result', result);
  from({ kind: 'ready' });
  game.start();
  for (let i = 0; i < 5; i++) from({ kind: 'kill' });
  from({ kind: 'state', level: 1, levels: 4, px: 500, cam: 300, W: 1100, world: 4000,
    cool: { KeyA: [2, 4] }, buff: 0, bugs: [900] });
  const snap = hud.mock.calls.at(-1)![0];
  expect(snap.sp).toEqual({ value: 100, max: 100, ultimateReady: true });
  expect(snap.cooldowns.skill1).toEqual({ remainingMs: 2000, totalMs: 4000 });
  expect(snap.minimap).toMatchObject({ length: 4000, lucidX: 500, enemies: [900] });
  game.input({ kind: 'button', button: 'ultimate', phase: 'press' });
  expect(posted.at(-1)).toMatchObject({ kind: 'button', button: 'ultimate' });
  game.input({ kind: 'button', button: 'ultimate', phase: 'press' }); // SP 0 이면 무시
  expect(posted.filter((m) => (m as { button?: string }).button === 'ultimate')).toHaveLength(1);
  from({ kind: 'exit', completed: true });
  expect(result).toHaveBeenCalledTimes(1);
  expect(result.mock.calls[0]![0]).toMatchObject({ stageId: 'stage_1_2', outcome: 'clear',
    rewards: { currency: stage.rewards.currency + 25 } });
  game.destroy();
});
