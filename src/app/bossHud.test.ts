import { describe, expect, it } from 'vitest';
import { getBossHudExtras, mapBossHud } from '@/app/bossHud';

describe('mapBossHud', () => {
  it('maps 1-5 frost knight with a 50% phase tick', () => {
    expect(mapBossHud('16', { hp: 600.4, hpMax: 1200, phase: 2, groggy: true })).toEqual({
      name: '서리 기사',
      hp: 600,
      hpMax: 1200,
      phase: 2,
      phaseCount: 2,
      phaseAt: [0.5],
      groggy: true,
    });
  });

  it('maps 2-5 server golem with a 40% rage tick', () => {
    const b = mapBossHud('25', { hp: 900, hpMax: 1000, phase: 1 });
    expect(b?.name).toBe('서버 골렘');
    expect(b?.phaseAt).toEqual([0.4]);
    expect(b?.groggy).toBe(false);
  });

  it('maps 3-5 sealed grimoire bug with a 50% phase tick, gimmick, and telegraph', () => {
    expect(
      mapBossHud('35', {
        hp: 4400,
        hpMax: 8800,
        phase: 2,
        groggy: false,
        gimmick: { label: '2층 사슬 앵커 파괴 1/2', progress: 0.6, urgent: false },
        telegraph: { label: '사슬 내려찍기', hint: 'dash' },
      }),
    ).toEqual({
      name: '봉인된 금서 버그',
      hp: 4400,
      hpMax: 8800,
      phase: 2,
      phaseCount: 2,
      phaseAt: [0.5],
      groggy: false,
      gimmick: { label: '2층 사슬 앵커 파괴 1/2', progress: 0.6 },
      telegraph: { label: '사슬 내려찍기', hint: 'dash' },
    });
  });

  it('maps optional overheat, gimmick, and telegraph fields safely', () => {
    const mapped = mapBossHud('25', {
      hp: 4500,
      hpMax: 7400,
      phase: 2,
      overheat: 1.4,
      gimmick: { label: '  냉각 밸브 개방 1/2  ', progress: 0.5, urgent: true },
      telegraph: { label: '고압 증기 분출', hint: 'jump' },
    });
    expect(mapped).toEqual({
      name: '서버 골렘',
      hp: 4500,
      hpMax: 7400,
      phase: 2,
      phaseCount: 2,
      phaseAt: [0.4],
      groggy: false,
      overheat: 1,
      gimmick: { label: '냉각 밸브 개방 1/2', progress: 0.5, urgent: true },
      telegraph: { label: '고압 증기 분출', hint: 'jump' },
    });

    expect(getBossHudExtras(mapped)).toEqual({
      overheat: 1,
      gimmick: { label: '냉각 밸브 개방 1/2', progress: 0.5, urgent: true },
      telegraph: { label: '고압 증기 분출', hint: 'jump' },
    });

    const sanitized = mapBossHud('45', {
      hp: 5000,
      hpMax: 10500,
      overheat: -0.2,
      gimmick: { label: '   ' },
      telegraph: { label: 'CONTINUE? 7s', hint: 'invalid' as never },
    });
    expect(sanitized?.overheat).toBe(0);
    expect(sanitized?.gimmick).toBeUndefined();
    expect(sanitized?.telegraph).toEqual({ label: 'CONTINUE? 7s' });
  });

  it('returns null for non-boss stages or missing data', () => {
    expect(mapBossHud('12', { hp: 1, hpMax: 2 })).toBeNull();
    expect(mapBossHud('16', null)).toBeNull();
    expect(mapBossHud('16', { hp: 1, hpMax: 0 })).toBeNull();
  });
});
