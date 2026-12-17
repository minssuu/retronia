import { describe, expect, it, vi } from 'vitest';
import type { GameStartOptions } from '@/shared/game-interface';
import { createStage12Game, mapStage12StateToHud } from './stage12Game';

const options = {
  stageId: 'stage_1_2',
  companions: ['log'],
  avatar: {},
  seenEventIds: [],
  data: {
    skills: { tree: { log: { log_tec_0: 2 } } },
    stage: { rewards: { currency: 35, ap: 1, affection: { log: 3 }, itemIds: [] } },
  },
  assetBaseUrl: '/assets/game/',
} as unknown as GameStartOptions;

function setup() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const game = createStage12Game(host, options);
  const iframe = host.querySelector('iframe')!;
  const sent: unknown[] = [];
  vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation((d: unknown) => sent.push(d));
  const fromGame = (data: object) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'retronia-stage12', ...data },
        source: iframe.contentWindow,
      }),
    );
  return { game, iframe, sent, fromGame };
}

const sampleState = {
  hp: 80,
  hpMax: 105,
  up: { cdLog: 0.94, cdCrack: 1, buff: 0, dashCut: 0.1 },
  sp: 40,
  dash: 0.5,
  cd: [2, 0],
  px: 640,
  cam: 300,
  W: 640,
  world: 1280,
  enemies: [440, 720.4],
  wave: 2,
  kills: 3,
  crack: { x: 640, open: false, done: false },
  near: false,
  climb: 'none' as const,
};

describe('stage12Game', () => {
  it('maps state to HUD (wave progress, upgrades, crack marker)', () => {
    const hud = mapStage12StateToHud(sampleState);
    expect(hud.stageProgress).toBeCloseTo(2 / 3);
    expect(hud.lucid).toEqual({ hp: 80, hpMax: 105 });
    expect(hud.cooldowns.skill1).toEqual({ remainingMs: 2000, totalMs: 5640 });
    expect(hud.cooldowns.dash.totalMs).toBe(1100);
    expect(hud.minimap?.markers).toEqual([]);
    expect(hud.disabledButtons).toContain('skill3');
    const open = mapStage12StateToHud({ ...sampleState, crack: { x: 640, open: true, done: false } });
    expect(open.minimap?.markers).toEqual([{ x: 640, kind: 'gate', cleared: false }]);
  });

  it('loads stage12 iframe, sends upgrades on ready, shows purify hint, emits clear result', () => {
    const { game, iframe, sent, fromGame } = setup();
    expect(iframe.src).toContain('stage12/index.html');
    const ready = vi.fn();
    const hints: unknown[] = [];
    const results: unknown[] = [];
    game.on('ready', ready);
    game.on('hint', (h) => hints.push(h));
    game.on('result', (r) => results.push(r));

    fromGame({ kind: 'ready' });
    expect(ready).toHaveBeenCalled();
    expect(sent).toContainEqual(
      expect.objectContaining({ kind: 'upgrades', tree: { log: { log_tec_0: 2 } } }),
    );

    game.start();
    fromGame({ kind: 'state', ...sampleState, near: true });
    expect(hints).toContainEqual(expect.objectContaining({ hintId: 'h_purify', show: true }));

    game.input({ kind: 'button', button: 'skill3', phase: 'press' });
    expect(sent).not.toContainEqual(expect.objectContaining({ kind: 'button', button: 'skill3' }));

    fromGame({ kind: 'end', win: true, kills: 12, wave: 3, hpLeft: 37 });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      outcome: 'clear',
      stageId: 'stage_1_2',
      rewards: { currency: 35 + 12 * 3, ap: 1, affection: { log: 3 } },
    });
    game.destroy();
  });
});
