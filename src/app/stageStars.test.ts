import { describe, expect, it } from 'vitest';
import { createDefaultSaveData, applyStageResultToSave } from '@/services/save';
import { calculateTotalAp } from '@/app/upgrade/skillTree';
import { computeStageStars, formatClock } from './stageStars';

describe('stage stars', () => {
  it('scores clear / hp / time independently', () => {
    expect(computeStageStars('stage_1_2', true, 0.72, 108_000).stars).toBe(3);
    expect(computeStageStars('stage_1_2', true, 0.31, 200_000).stars).toBe(2);
    expect(computeStageStars('stage_1_2', true, 0.2, 200_000).stars).toBe(1);
    expect(computeStageStars('stage_2_1', true, 0.39, 60_000)).toMatchObject({ stars: 2, hpOk: false, timeOk: true });
    expect(computeStageStars('stage_1_2', false, 1, 1000).stars).toBe(0);
    expect(formatClock(108_000)).toBe('1:48');
  });

  it('scores 5-5 by the highest number of open cracks', () => {
    const at = (n?: number, clear = true) => computeStageStars('stage_5_5', clear, 1, 260_000, n).stars;
    expect([at(10), at(11), at(13), at(14)]).toEqual([3, 2, 2, 1]);
    expect(at(16, false)).toBe(0);
    expect(at(undefined)).toBe(3);
  });

  it('keeps best stars and grants bonus AP only on first 3 stars', () => {
    let save = createDefaultSaveData('2026-12-17T00:00:00.000Z');
    const base = { currency: 35, ap: 1 };
    const r = (id: string, stars: 0 | 1 | 2 | 3) => ({
      resultId: id, stageId: 'stage_1_2', outcome: 'clear' as const, elapsedMs: 1,
      rewards: { currency: 41, ap: 1, affection: {}, itemIds: [] }, seenEventIds: [], joinedCompanions: [], stars,
    });
    let out = applyStageResultToSave(save, r('a', 2), base);
    expect(out.bonusAp).toBe(0);
    expect(out.save.story.stars?.stage_1_2).toBe(2);
    save = out.save;
    out = applyStageResultToSave(save, r('b', 3), base);
    expect(out.bonusAp).toBe(1);
    expect(out.save.skills.ap).toBe(2);
    save = out.save;
    out = applyStageResultToSave(save, r('c', 3), base);
    expect(out.bonusAp).toBe(0);
    out = applyStageResultToSave(out.save, r('d', 1), base);
    expect(out.save.story.stars?.stage_1_2).toBe(3);
    expect(calculateTotalAp(out.save.story.clearedStages, out.save.story.stars)).toBe(2);
  });
});
