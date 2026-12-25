import { describe, expect, it } from 'vitest';
import { createDefaultSaveData, applyStageResultToSave } from '@/services/save';
import { calculateTotalAp } from '@/app/upgrade/skillTree';
import { STAGE_STAR_RULES, computeStageStars, formatClock } from './stageStars';

describe('stage stars', () => {
  it('scores clear / hp / time independently', () => {
    expect(computeStageStars('stage_1_2', true, 0.72, 108_000).stars).toBe(3);
    expect(computeStageStars('stage_1_2', true, 0.31, 200_000).stars).toBe(2);
    expect(computeStageStars('stage_1_2', true, 0.2, 200_000).stars).toBe(1);
    expect(computeStageStars('stage_2_1', true, 0.39, 60_000)).toMatchObject({ stars: 2, hpOk: false, timeOk: true });
    expect(computeStageStars('stage_1_2', false, 1, 1000).stars).toBe(0);
    expect(formatClock(108_000)).toBe('1:48');
  });

  it('registers explicit boss star thresholds for 1-6, 2-5, 3-3, 3-5, and 4-5', () => {
    expect(STAGE_STAR_RULES.stage_1_6).toEqual({ hpRatio: 0.35, timeSec: 150 });
    expect(STAGE_STAR_RULES.stage_2_5).toEqual({ hpRatio: 0.35, timeSec: 160 });
    expect(STAGE_STAR_RULES.stage_3_3).toEqual({ hpRatio: 0.4, timeSec: 140 });
    expect(STAGE_STAR_RULES.stage_3_5).toEqual({ hpRatio: 0.35, timeSec: 170 });
    expect(STAGE_STAR_RULES.stage_4_5).toEqual({ hpRatio: 0.25, timeSec: 240 });

    expect(computeStageStars('stage_1_6', true, 0.35, 150_000).stars).toBe(3);
    expect(computeStageStars('stage_1_6', true, 0.34, 151_000).stars).toBe(1);
    expect(computeStageStars('stage_2_5', true, 0.35, 160_000).stars).toBe(3);
    expect(computeStageStars('stage_3_3', true, 0.4, 140_000).stars).toBe(3);
    expect(computeStageStars('stage_3_3', true, 0.4, 141_000).stars).toBe(2);
    expect(computeStageStars('stage_3_5', true, 0.35, 170_000).stars).toBe(3);
    expect(computeStageStars('stage_3_5', true, 0.34, 171_000).stars).toBe(1);
    expect(computeStageStars('stage_4_5', true, 0.25, 240_000).stars).toBe(3);
    expect(computeStageStars('stage_4_5', true, 0.24, 240_000).stars).toBe(2);
  });

  it('scores 5-5 by max open cracks (<=9 for 3★, <=12 for 2★) and optional hits (<=5)', () => {
    const at = (n?: number, clear = true, hits?: number) =>
      computeStageStars('stage_5_5', clear, 1, 260_000, n, hits).stars;
    expect([at(9), at(10), at(12), at(13)]).toEqual([3, 2, 2, 1]);
    expect(at(16, false)).toBe(0);
    expect(at(undefined)).toBe(3);

    // hits 전달 시 피격 <= 5 조건 함께 반영 (미전달 케이스는 하위 호환 유지)
    expect(computeStageStars('stage_5_5', true, 1, 180_000, 9, 5)).toMatchObject({
      stars: 3,
      hits: 5,
      hitsOk: true,
    });
    expect(computeStageStars('stage_5_5', true, 1, 180_000, 9, 6)).toMatchObject({
      stars: 2,
      hpOk: true,
      timeOk: false,
      hits: 6,
      hitsOk: false,
    });
    expect(at(12, true, 0)).toBe(2);
    expect(at(13, true, 0)).toBe(1);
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
