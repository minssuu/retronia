import { describe, expect, it } from 'vitest';
import {
  AFFECTION_CHECKPOINTS,
  TEST_UNLOCK_ALL_ILLUST,
  canSelectHomeIllustration,
  getAffectionStage,
  getAffectionUnlockStatus,
  getCompanionIllustStageCards,
  getHomeIllustrationUrl,
  getNextAdventureStage,
  isHomeIllustrationUnlocked,
  pickHomeLine,
  resolveSelectedHomeIllustStage,
} from './homeLines';

describe('homeLines service', () => {
  it('computes 4-stage affection checkpoints (0/30/60/100) and unlock status text', () => {
    expect(AFFECTION_CHECKPOINTS).toEqual([0, 30, 60, 100]);
    expect(getAffectionStage(0)).toBe(1);
    expect(getAffectionStage(29)).toBe(1);
    expect(getAffectionStage(30)).toBe(2);
    expect(getAffectionStage(59)).toBe(2);
    expect(getAffectionStage(60)).toBe(3);
    expect(getAffectionStage(99)).toBe(3);
    expect(getAffectionStage(100)).toBe(4);

    expect(getAffectionUnlockStatus(0)).toEqual({
      value: 0,
      filledBlocks: 0,
      hasPartialBlock: false,
      currentStage: 1,
      nextStageNumber: 2,
      remainingToNext: 30,
      allUnlocked: false,
      statusText: '2단계 해금까지 ♥ 30',
    });

    expect(getAffectionUnlockStatus(29)).toEqual({
      value: 29,
      filledBlocks: 5,
      hasPartialBlock: true,
      currentStage: 1,
      nextStageNumber: 2,
      remainingToNext: 1,
      allUnlocked: false,
      statusText: '2단계 해금까지 ♥ 1',
    });

    expect(getAffectionUnlockStatus(42)).toEqual({
      value: 42,
      filledBlocks: 8,
      hasPartialBlock: true,
      currentStage: 2,
      nextStageNumber: 3,
      remainingToNext: 18,
      allUnlocked: false,
      statusText: '3단계 해금까지 ♥ 18',
    });

    expect(getAffectionUnlockStatus(60)).toEqual({
      value: 60,
      filledBlocks: 12,
      hasPartialBlock: false,
      currentStage: 3,
      nextStageNumber: 4,
      remainingToNext: 40,
      allUnlocked: false,
      statusText: '4단계 해금까지 ♥ 40',
    });

    expect(getAffectionUnlockStatus(100)).toEqual({
      value: 100,
      filledBlocks: 20,
      hasPartialBlock: false,
      currentStage: 4,
      nextStageNumber: null,
      remainingToNext: 0,
      allUnlocked: true,
      statusText: '모든 단계 해금',
    });
  });

  it('enforces formal unlock/art rules when TEST_UNLOCK_ALL_ILLUST is false and falls back to stage 1', () => {
    // Stage 1 unlocks at affection 0; stage 2 requires 30; stage 3 requires 60
    expect(isHomeIllustrationUnlocked('log', 0, 1, false)).toBe(true);
    expect(isHomeIllustrationUnlocked('log', 29, 2, false)).toBe(false);
    expect(isHomeIllustrationUnlocked('log', 30, 2, false)).toBe(true);
    expect(isHomeIllustrationUnlocked('log', 59, 3, false)).toBe(false);
    expect(isHomeIllustrationUnlocked('log', 60, 3, false)).toBe(true);
    expect(isHomeIllustrationUnlocked('log', 100, 4, false)).toBe(true);

    // Locked stage cannot be selected
    expect(canSelectHomeIllustration('log', 29, 2, false)).toBe(false);
    expect(canSelectHomeIllustration('crack', 59, 3, false)).toBe(false);
    expect(canSelectHomeIllustration('log', 30, 2, false)).toBe(true);

    // Missing artwork (stage 4 of log/crack) cannot be selected even at affection 100
    expect(canSelectHomeIllustration('log', 100, 4, false)).toBe(false);
    expect(canSelectHomeIllustration('crack', 100, 4, false)).toBe(false);
    expect(canSelectHomeIllustration('tilt', 99, 4, false)).toBe(false);
    expect(canSelectHomeIllustration('tilt', 100, 4, false)).toBe(true);
    expect(canSelectHomeIllustration('cache', 99, 4, false)).toBe(false);
    expect(canSelectHomeIllustration('cache', 100, 4, false)).toBe(true);

    // Selected stage fallback: missing or locked -> stage 1 (NOT highest unlocked stage)
    expect(resolveSelectedHomeIllustStage('log', 75, undefined, false)).toBe(1);
    expect(resolveSelectedHomeIllustStage('log', 45, 3, false)).toBe(1);
    expect(resolveSelectedHomeIllustStage('log', 100, 4, false)).toBe(1);
    expect(resolveSelectedHomeIllustStage('log', 60, 3, false)).toBe(3);
    expect(resolveSelectedHomeIllustStage('tilt', 60, 3, false)).toBe(3);
  });

  it('opens stages 1~3 for log and crack when TEST_UNLOCK_ALL_ILLUST is true while keeping stage 4 WIP', () => {
    expect(TEST_UNLOCK_ALL_ILLUST).toBe(true);

    const logCardsAtZero = getCompanionIllustStageCards('log', 0, undefined, true, '/');
    expect(logCardsAtZero.map((c) => [c.stage, c.unlocked, c.hasArt, c.selectable, c.selected])).toEqual([
      [1, true, true, true, true],
      [2, true, true, true, false],
      [3, true, true, true, false],
      [4, false, false, false, false],
    ]);

    expect(canSelectHomeIllustration('crack', 0, 3, true)).toBe(true);
    expect(canSelectHomeIllustration('crack', 100, 4, true)).toBe(false);
    expect(canSelectHomeIllustration('cache', 0, 4, true)).toBe(true);
    expect(canSelectHomeIllustration('tilt', 0, 4, true)).toBe(true);
  });

  it('picks a line from the highest matching tier, replaces {name} with 루시드, and avoids immediate repeat', () => {
    const first = pickHomeLine('log', 30, null, () => 0);
    expect(first.length).toBeGreaterThan(0);
    expect(first).not.toContain('{name}');

    // Next pick avoids repeating first line
    const second = pickHomeLine('log', 30, first, () => 0);
    expect(second).not.toBe(first);
    expect(second).not.toContain('{name}');

    // Tier 60+ uses higher affection lines
    const high = pickHomeLine('log', 75, null, () => 0);
    expect(high.length).toBeGreaterThan(0);
    expect(high).not.toContain('{name}');

    // Crack has its own tiers (0/30/60/100)
    expect(pickHomeLine('crack', 0, null, () => 0)).toContain('루시드');
    expect(pickHomeLine('crack', 100, null, () => 0)).toContain('유일본');

    // Every companion has its own lines at each affection stage, never the generic fallback
    for (const id of ['log', 'crack', 'cache', 'tilt'] as const) {
      const seen = AFFECTION_CHECKPOINTS.map((aff) => pickHomeLine(id, aff, null, () => 0));
      expect(new Set(seen).size, id).toBe(4);
      expect(seen.join(' '), id).not.toContain('다음 모험을 준비해 볼까요?');
    }
  });

  it('builds WebP home illustration URL by companion and stage, returning null when art is absent', () => {
    expect(getHomeIllustrationUrl('log', 1, '/')).toBe('/assets/ui/home/log_1.webp');
    expect(getHomeIllustrationUrl('log', 3, '/')).toBe('/assets/ui/home/log_3.webp');
    expect(getHomeIllustrationUrl('crack', 2, '/retronia/')).toBe(
      '/retronia/assets/ui/home/crack_2.webp',
    );
    expect(getHomeIllustrationUrl('log', 4, '/')).toBeNull();
    expect(getHomeIllustrationUrl('cache', 4, '/')).toBe('/assets/ui/home/cache_4.webp');
    expect(getHomeIllustrationUrl('tilt', 1, '/')).toBe('/assets/ui/home/tilt_1.webp');

    expect(getNextAdventureStage([]).stageId).toBe('stage_1_1');
    expect(getNextAdventureStage(['stage_1_1', 'stage_1_2']).stageId).toBe('stage_1_3');
    expect(
      getNextAdventureStage([
        'stage_1_1',
        'stage_1_2',
        'stage_1_3',
        'stage_1_4',
        'stage_1_5',
        'stage_1_6',
        'stage_1_7',
      ]).stageId,
    ).toBe('stage_2_1');
    expect(
      getNextAdventureStage([
        'stage_1_1',
        'stage_1_2',
        'stage_1_3',
        'stage_1_4',
        'stage_1_5',
        'stage_1_6',
        'stage_2_1',
      ]).stageId,
    ).toBe('stage_2_2');
  });
});
