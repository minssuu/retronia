import { describe, expect, it, vi } from 'vitest';
import type { GameStartOptions } from '@/shared/game-interface';
import { createStage11Game } from './stage11Game';

const options = {
  stageId: 'stage_1_1',
  companions: ['log'],
  avatar: {},
  seenEventIds: [],
  data: {
    skills: { tree: { log: { log_atk_0: 2 } } },
    stage: { rewards: { currency: 30, ap: 1, affection: { log: 5 }, itemIds: [] }, joinedCompanions: ['log'] },
  },
  assetBaseUrl: '/assets/game/',
} as unknown as GameStartOptions;

function setup() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const game = createStage11Game(host, options);
  const iframe = host.querySelector('iframe')!;
  const sent: unknown[] = [];
  vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation((d: unknown) => sent.push(d));
  const fromGame = (data: object) =>
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'retronia-stage11', ...data }, source: iframe.contentWindow }));
  return { game, iframe, sent, fromGame };
}

const state = {
  hp: 80, sp: 100, buff: 2, dash: 0.6, cd: [3, 0, 0], px: 500, cam: 300, W: 1280, world: 2747,
  enemies: [700], bugs: [[817, true], [1455, false], [2208, false]], kills: 2, near: true,
};

describe('1-1 본편 연결', () => {
  it('stage11 페이지를 띄우고 ready 뒤 start 를 보낸다', () => {
    const { game, iframe, sent, fromGame } = setup();
    expect(iframe.src).toContain('stage11/index.html');
    const ready = vi.fn();
    game.on('ready', ready);
    fromGame({ kind: 'ready' });
    expect(ready).toHaveBeenCalledWith({ stageId: 'stage_1_1' });
    expect(sent).toContainEqual({
      source: 'retronia-host',
      kind: 'upgrades',
      tree: { log: { log_atk_0: 2 } },
    });
    game.start();
    expect(sent.at(-1)).toMatchObject({ source: 'retronia-host', kind: 'start' });
    game.destroy();
  });

  it('상태를 HUD·정화 힌트로 바꾸고, 합동기는 막는다', () => {
    const { game, sent, fromGame } = setup();
    const hud = vi.fn();
    const hint = vi.fn();
    game.on('hud', hud);
    game.on('hint', hint);
    fromGame({ kind: 'ready' });
    game.start();
    fromGame({ kind: 'state', ...state });
    const snap = hud.mock.calls[0]?.[0];
    expect(snap.lucid).toEqual({ hp: 80, hpMax: 100 });
    expect(snap.sp).toEqual({ value: 100, max: 100, ultimateReady: true });
    expect(snap.cooldowns.skill1).toEqual({ remainingMs: 3000, totalMs: 6000 });
    expect(snap.cooldowns.dash).toEqual({ remainingMs: 600, totalMs: 1200 });
    expect(snap.disabledButtons).toEqual(['skill3']);
    expect(snap.currencyGained).toBe(6);
    expect(snap.stageProgress).toBeCloseTo(1 / 3);
    expect(hint).toHaveBeenCalledWith(expect.objectContaining({ hintId: 'h_purify', show: true }));
    const before = sent.length;
    game.input({ kind: 'button', button: 'skill3', phase: 'press' });
    expect(sent.length).toBe(before);
    game.input({ kind: 'button', button: 'ultimate', phase: 'press' });
    expect(sent.at(-1)).toMatchObject({ kind: 'button', button: 'ultimate', phase: 'press' });
    game.destroy();
  });

  it('클리어는 기본 보상 + 처치 재화, 실패는 보상 없이 한 번만 보낸다', () => {
    const win = setup();
    const result = vi.fn();
    win.game.on('result', result);
    win.fromGame({ kind: 'ready' });
    win.game.start();
    win.fromGame({ kind: 'end', win: true, kills: 3, purified: 3, hpLeft: 50 });
    win.fromGame({ kind: 'end', win: true, kills: 3, purified: 3, hpLeft: 50 });
    expect(result).toHaveBeenCalledTimes(1);
    expect(result.mock.calls[0]?.[0]).toMatchObject({
      outcome: 'clear',
      rewards: { currency: 39, ap: 1, affection: { log: 5 } },
      joinedCompanions: ['log'],
    });
    win.game.destroy();

    const lose = setup();
    const lost = vi.fn();
    lose.game.on('result', lost);
    lose.fromGame({ kind: 'ready' });
    lose.game.start();
    lose.fromGame({ kind: 'end', win: false, kills: 1, purified: 0, hpLeft: 0 });
    expect(lost.mock.calls[0]?.[0]).toMatchObject({ outcome: 'fail', joinedCompanions: [] });
    expect(lost.mock.calls[0]?.[0].rewards).toBeUndefined();
    lose.game.destroy();
  });
});
