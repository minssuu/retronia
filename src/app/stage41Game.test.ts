import { describe, expect, it } from 'vitest';
import { mapStage31StateToHud } from './stage31Game';
import { extendZone4Hud } from './stage41Game';

const raw = {
  hp: 120, hpMax: 152, sp: 40, buff: 0, dash: 0, cd: [0, 0, 12.5, 0] as [number, number, number, number],
  px: 300, cam: 0, W: 1280, world: 1280, enemies: [500], wave: 0, kills: 3, progress: 0.33,
  room: 'hall',
  rooms: [{ id: 'hall', col: 1, row: 0, done: true, remaining: 0 }, { id: 'racing', col: 0, row: 0, done: false, remaining: 4 }],
  portals: { near: 'racing' },
  quest: { kind: 'clearRooms' as const, cur: 1, goal: 3 },
  questLost: 0,
  tilt: { joined: true, buff: 'speed' as const, buffLeft: 5200, cd: 12500 },
};

describe('4구역 HUD 연결', () => {
  it('방·포탈·퀘스트·틸트 버프를 HUD로 넘기고 버프 버튼 대기시간을 틸트 값으로 쓴다', () => {
    const hud = extendZone4Hud('41', mapStage31StateToHud(raw, 152, true), raw);
    expect(hud.room).toBe('hall');
    expect(hud.rooms).toHaveLength(2);
    expect(hud.portals?.near).toBe('racing');
    expect(hud.quest).toEqual({ kind: 'clearRooms', cur: 1, goal: 3 });
    expect(hud.tilt).toEqual({ joined: true, buff: 'speed', buffLeft: 5200, cd: 12500 });
    expect(hud.buff).toEqual({ remainingMs: 5200, totalMs: 8000 });
    expect(hud.cooldowns.buff).toEqual({ remainingMs: 12500, totalMs: 20000 });
    expect(hud.boss ?? null).toBeNull();
  });

  it('4-5는 보스 「게임 오버」 체력과 3단계 페이즈를 보인다', () => {
    const hud = extendZone4Hud('45', mapStage31StateToHud(raw, 152, true), {
      ...raw,
      boss: { hp: 5000, hpMax: 11379, phase: 2 },
    });
    expect(hud.boss?.name).toBe('게임 오버');
    expect(hud.boss?.phaseCount).toBe(3);
    expect(hud.boss?.phase).toBe(2);
  });
});
