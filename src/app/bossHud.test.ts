import { describe, expect, it } from 'vitest';
import { mapBossHud } from '@/app/bossHud';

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

  it('returns null for non-boss stages or missing data', () => {
    expect(mapBossHud('12', { hp: 1, hpMax: 2 })).toBeNull();
    expect(mapBossHud('16', null)).toBeNull();
    expect(mapBossHud('16', { hp: 1, hpMax: 0 })).toBeNull();
  });
});
