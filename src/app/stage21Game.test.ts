import { describe, expect, it, vi } from 'vitest';
import type { GameStartOptions } from '@/shared/game-interface';
import { createStage21Game, mapStage21StateToHud } from './stage21Game';

const options = {
  stageId: 'stage_2_1',
  companions: ['log', 'crack'],
  avatar: {},
  seenEventIds: [],
  data: {
    skills: { tree: { log: { log_atk_0: 3 }, crack: { crack_atk_0: 2 } } },
    stage: {
      rewards: { currency: 30, ap: 1, affection: { crack: 5 }, itemIds: [] },
      joinedCompanions: ['crack'],
    },
  },
  assetBaseUrl: '/assets/game/',
} as unknown as GameStartOptions;

function setup() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const game = createStage21Game(host, options);
  const iframe = host.querySelector('iframe')!;
  const sent: unknown[] = [];
  vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation((d: unknown) => sent.push(d));
  const fromGame = (data: object) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'retronia-stage21', ...data },
        source: iframe.contentWindow,
      }),
    );
  return { game, iframe, sent, fromGame };
}

const sampleState = {
  hp: 76,
  sp: 100,
  buff: 4.5,
  dash: 0.4,
  cd: [2.5, 1.5, 10, 5] as [number, number, number, number],
  nextSkill: true,
  px: 640,
  cam: 288,
  W: 704,
  world: 1280,
  enemies: [240, 1020],
  wave: 3,
  kills: 11,
};

describe('2-1 본편 연결', () => {
  it('stage21 페이지를 띄우고 ready 뒤 start, pause, resume 를 보낸다', () => {
    const { game, iframe, sent, fromGame } = setup();
    expect(iframe.src).toContain('stage21/index.html');
    const ready = vi.fn();
    const paused = vi.fn();
    const resumed = vi.fn();
    game.on('ready', ready);
    game.on('paused', paused);
    game.on('resumed', resumed);

    fromGame({ kind: 'ready' });
    expect(ready).toHaveBeenCalledWith({ stageId: 'stage_2_1' });
    expect(sent).toContainEqual({
      source: 'retronia-host',
      kind: 'upgrades',
      tree: { log: { log_atk_0: 3 }, crack: { crack_atk_0: 2 } },
    });

    game.start();
    expect(sent.at(-1)).toMatchObject({ source: 'retronia-host', kind: 'start' });

    game.pause('user');
    expect(sent.at(-1)).toMatchObject({ source: 'retronia-host', kind: 'pause' });
    expect(paused).toHaveBeenCalledWith({ reason: 'user' });

    game.resume();
    expect(sent.at(-1)).toMatchObject({ source: 'retronia-host', kind: 'resume' });
    expect(resumed).toHaveBeenCalledTimes(1);

    game.destroy();
  });

  it('상태 메시지를 HUD 로 변환한다(합동기 열림, 웨이브 진행률, 미니맵 적 위치만)', () => {
    const snapCrack = mapStage21StateToHud(sampleState);
    expect(snapCrack.lucid).toEqual({ hp: 76, hpMax: 100 });
    expect(snapCrack.sp).toEqual({ value: 100, max: 100, ultimateReady: true });
    expect(snapCrack.buff).toEqual({ remainingMs: 4500, totalMs: 8000 });
    expect(snapCrack.cooldowns.dash).toEqual({ remainingMs: 400, totalMs: 1200 });
    expect(snapCrack.cooldowns.skill1).toEqual({ remainingMs: 2500, totalMs: 4000 });
    expect(snapCrack.cooldowns.skill2).toEqual({ remainingMs: 1500, totalMs: 3000 });
    expect(snapCrack.cooldowns.buff).toEqual({ remainingMs: 10000, totalMs: 20000 });
    expect(snapCrack.cooldowns.skill3).toEqual({ remainingMs: 5000, totalMs: 8000 });
    expect(snapCrack.disabledButtons).toEqual([]);
    expect(snapCrack.lockedButtons).toEqual([]);
    expect(snapCrack.activeCompanion).toBe('crack');
    expect(snapCrack.currencyGained).toBe(33);
    expect(snapCrack.stageProgress).toBeCloseTo(3 / 5);
    expect(snapCrack.minimap).toEqual({
      length: 1280,
      lucidX: 640,
      view: { left: 288, right: 992 },
      companionX: null,
      enemies: [240, 1020],
      markers: [],
    });

    // 다음 A/S 담당이 로그(nextSkill=false)일 때는 로그 쿨타임 기준(6s/4s)과 activeCompanion='log'
    const snapLog = mapStage21StateToHud({ ...sampleState, nextSkill: false });
    expect(snapLog.activeCompanion).toBe('log');
    expect(snapLog.cooldowns.skill1).toEqual({ remainingMs: 2500, totalMs: 6000 });
    expect(snapLog.cooldowns.skill2).toEqual({ remainingMs: 1500, totalMs: 4000 });
  });

  it('이동 축과 모든 버튼(A/S/D/Q/F 포함)을 iframe 으로 전달한다', () => {
    const { game, sent, fromGame } = setup();
    const hud = vi.fn();
    game.on('hud', hud);
    fromGame({ kind: 'ready' });
    game.start();

    // SP 부족 시 ultimate press 는 차단
    fromGame({ kind: 'state', ...sampleState, sp: 40 });
    const beforeUltBlocked = sent.length;
    game.input({ kind: 'button', button: 'ultimate', phase: 'press' });
    expect(sent.length).toBe(beforeUltBlocked);

    // 축 입력 + skill1/skill2/skill3(합동)/buff/attack 전달
    game.input({ kind: 'axis', x: 0.8, y: 0 });
    expect(sent.at(-1)).toMatchObject({ source: 'retronia-host', kind: 'axis', x: 0.8, y: 0 });

    for (const button of ['attack', 'skill1', 'skill2', 'skill3', 'buff', 'jump', 'dash'] as const) {
      game.input({ kind: 'button', button, phase: 'press' });
      expect(sent.at(-1)).toMatchObject({
        source: 'retronia-host',
        kind: 'button',
        button,
        phase: 'press',
      });
    }

    // SP 100 도달 후 ultimate press 통과
    fromGame({ kind: 'state', ...sampleState, sp: 100 });
    game.input({ kind: 'button', button: 'ultimate', phase: 'press' });
    expect(sent.at(-1)).toMatchObject({
      source: 'retronia-host',
      kind: 'button',
      button: 'ultimate',
      phase: 'press',
    });

    // 다른 source(예: legacy retronia-adventure) 메시지는 무시
    const hudCountBefore = hud.mock.calls.length;
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'retronia-adventure', kind: 'clear', stage: '2-1' },
      }),
    );
    expect(hud.mock.calls.length).toBe(hudCountBefore);

    game.destroy();
  });

  it('승리는 기본 보상(30) + 처치*3 과 크랙 합류를, 패배는 보상 없이 한 번만 보낸다', () => {
    const win = setup();
    const result = vi.fn();
    win.game.on('result', result);
    win.fromGame({ kind: 'ready' });
    win.game.start();
    win.fromGame({ kind: 'end', win: true, kills: 36, wave: 5, hpLeft: 64 });
    win.fromGame({ kind: 'end', win: true, kills: 36, wave: 5, hpLeft: 64 });
    expect(result).toHaveBeenCalledTimes(1);
    expect(result.mock.calls[0]?.[0]).toMatchObject({
      stageId: 'stage_2_1',
      outcome: 'clear',
      rewards: { currency: 30 + 36 * 3, ap: 1, affection: { crack: 5 }, itemIds: [] },
      joinedCompanions: ['crack'],
    });
    win.game.destroy();

    const lose = setup();
    const lost = vi.fn();
    lose.game.on('result', lost);
    lose.fromGame({ kind: 'ready' });
    lose.game.start();
    lose.fromGame({ kind: 'end', win: false, kills: 7, wave: 2, hpLeft: 0 });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(lost.mock.calls[0]?.[0]).toMatchObject({
      stageId: 'stage_2_1',
      outcome: 'fail',
      joinedCompanions: [],
    });
    expect(lost.mock.calls[0]?.[0].rewards).toBeUndefined();
    lose.game.destroy();
  });

  it('루시드 최대 체력은 넘겨받은 값(2-1 = 115)을 쓴다', () => {
    const snap = mapStage21StateToHud({ ...sampleState, hp: 90 }, 115);
    expect(snap.lucid).toEqual({ hp: 90, hpMax: 115 });
  });
});

describe('2-1 HUD 강화 반영', () => {
  it('본편이 알려 준 최대 체력·재사용 대기 배율·버프 추가 시간을 쓴다', () => {
    const hud = mapStage21StateToHud(
      {
        hp: 150,
        hpMax: 173,
        up: { cdLog: 0.85, cdCrack: 0.85, buff: 1.5 },
        sp: 0,
        buff: 5,
        dash: 0,
        cd: [1, 1, 0, 0],
        nextSkill: true,
        px: 0,
        cam: 0,
        W: 1280,
        world: 1280,
        enemies: [],
        wave: 1,
        kills: 0,
      },
      173,
    );
    expect(hud.lucid.hpMax).toBe(173);
    expect(hud.cooldowns.skill1.totalMs).toBe(3400);
    expect(hud.buff?.totalMs).toBe(9500);
  });
});
