import { describe, expect, it, vi } from 'vitest';
import type { GameStartOptions } from '@/shared/game-interface';
import {
  CACHE_JOIN_TEXT,
  createStage31Game,
  createStage32Game,
  createStage35Game,
  mapStage31StateToHud,
} from './stage31Game';

const options = {
  stageId: 'stage_3_1',
  companions: ['log', 'crack'],
  avatar: {},
  seenEventIds: [],
  data: {
    skills: { tree: {} },
    stage: {
      rewards: { currency: 40, ap: 1, affection: { cache: 5 }, itemIds: [] },
      joinedCompanions: ['cache'],
    },
  },
  assetBaseUrl: '/assets/game/',
} as unknown as GameStartOptions;

function setup() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const game = createStage31Game(host, options);
  const iframe = host.querySelector('iframe')!;
  const sent: unknown[] = [];
  vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation((d: unknown) => sent.push(d));
  const fromGame = (data: object) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'retronia-stage31', ...data },
        source: iframe.contentWindow,
      }),
    );
  return { game, iframe, sent, fromGame };
}

const sampleState = {
  hp: 100,
  hpMax: 132,
  sp: 20,
  buff: 0,
  dash: 0,
  cd: [1, 0, 0, 2] as [number, number, number, number],
  nextSkill: true,
  px: 640,
  cam: 0,
  W: 1280,
  world: 1280,
  enemies: [200, 900],
  wave: 2,
  kills: 4,
  crack: { x: 640, open: true, done: false },
  near: false,
  climb: 'none' as const,
  cache: { joined: false, barrier: 0, nextBarrier: 0, emergencyUsed: false },
};

describe('stage31Game', () => {
  it('maps state to HUD (3 waves, D open, crack marker)', () => {
    const hud = mapStage31StateToHud(sampleState, 132);
    expect(hud.stageProgress).toBeCloseTo(2 / 3);
    expect(hud.lucid).toEqual({ hp: 100, hpMax: 132 });
    expect(hud.disabledButtons).toEqual([]);
    expect(hud.cooldowns.skill3).toEqual({ remainingMs: 2000, totalMs: 8000 });
    expect(hud.minimap?.markers).toEqual([{ x: 640, kind: 'gate', cleared: false }]);
  });

  it('uses progress (0~1) instead of waves for 3-2·3-3', () => {
    const hud = mapStage31StateToHud({ ...sampleState, progress: 0.4 }, 132, true);
    expect(hud.stageProgress).toBeCloseTo(0.4);
    const host = document.createElement('div');
    const game = createStage32Game(host, { ...options, stageId: 'stage_3_2' });
    expect(host.querySelector('iframe')!.src).toContain('stage32/index.html');
    game.destroy();
  });

  it('loads stage31, announces Cache once, shows purify hint, and reports clear with Cache joined', () => {
    vi.useFakeTimers();
    const { game, iframe, fromGame } = setup();
    expect(iframe.src).toContain('stage31/index.html');
    const hints: { hintId: string; text: string; show: boolean }[] = [];
    const results: { outcome: string; joinedCompanions: string[]; rewards?: { currency: number } }[] = [];
    game.on('hint', (h) => hints.push(h));
    game.on('result', (r) => results.push(r as never));
    fromGame({ kind: 'ready' });
    game.start();
    fromGame({ kind: 'state', ...sampleState, cache: { ...sampleState.cache, joined: true } });
    fromGame({ kind: 'state', ...sampleState, cache: { ...sampleState.cache, joined: true }, near: true });
    expect(hints.filter((h) => h.hintId === 'h_cache_join' && h.show)).toHaveLength(1);
    expect(hints.find((h) => h.hintId === 'h_cache_join')?.text).toBe(CACHE_JOIN_TEXT);
    expect(hints.some((h) => h.hintId === 'h_purify' && h.show)).toBe(true);
    vi.advanceTimersByTime(3600);
    expect(hints.some((h) => h.hintId === 'h_cache_join' && !h.show)).toBe(true);
    fromGame({ kind: 'end', win: true, kills: 15, wave: 3, hpLeft: 90 });
    expect(results).toHaveLength(1);
    expect(results[0]!.outcome).toBe('clear');
    expect(results[0]!.joinedCompanions).toEqual(['cache']);
    expect(results[0]!.rewards?.currency).toBe(40 + 15 * 3);
    game.destroy();
    vi.useRealTimers();
  });

  it('loads stage35 boss fight and maps boss HUD snapshot', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const game = createStage35Game(host, {
      ...options,
      stageId: 'stage_3_5',
      data: {
        skills: { tree: {} },
        stage: {
          rewards: { currency: 65, ap: 3, affection: { cache: 5 }, itemIds: [] },
          joinedCompanions: [],
        },
      },
    } as unknown as GameStartOptions);
    const iframe = host.querySelector('iframe')!;
    expect(iframe.src).toContain('stage35/index.html');
    vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(() => {});
    const huds: Array<{ boss?: { name: string; hp: number; hpMax: number; phase: number; groggy: boolean } | null }> = [];
    game.on('hud', (h) => huds.push(h as never));
    const fromGame = (data: object) =>
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { source: 'retronia-stage35', ...data },
          source: iframe.contentWindow,
        }),
      );
    fromGame({ kind: 'ready' });
    game.start();
    fromGame({
      kind: 'state',
      ...sampleState,
      progress: 0.5,
      boss: {
        hp: 4400,
        hpMax: 8800,
        phase: 2,
        groggy: true,
        x: 640,
        gimmick: { label: '청록 원본 페이지 해독!', progress: 0.5, urgent: false },
      },
    });
    expect(huds).toHaveLength(1);
    expect(huds[0]!.boss).toMatchObject({
      name: '봉인된 금서 버그',
      hp: 4400,
      hpMax: 8800,
      phase: 2,
      groggy: true,
    });
    game.destroy();
  });
});
