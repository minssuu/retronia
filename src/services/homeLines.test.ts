import { describe, expect, it } from 'vitest';
import {
  getAffectionUnlockStatus,
  getHomeIllustrationUrl,
  getNextAdventureStage,
  pickHomeLine,
} from './homeLines';

describe('homeLines service', () => {
  it('computes affection bar blocks and next personal story unlock thresholds', () => {
    expect(getAffectionUnlockStatus(0)).toEqual({
      value: 0,
      filledBlocks: 0,
      hasPartialBlock: false,
      nextStoryNumber: 1,
      remainingToNext: 25,
      allUnlocked: false,
      statusText: '개인 스토리 #1 해금까지 ♥ 25',
    });

    expect(getAffectionUnlockStatus(42)).toEqual({
      value: 42,
      filledBlocks: 8,
      hasPartialBlock: true,
      nextStoryNumber: 2,
      remainingToNext: 8,
      allUnlocked: false,
      statusText: '개인 스토리 #2 해금까지 ♥ 8',
    });

    expect(getAffectionUnlockStatus(100)).toEqual({
      value: 100,
      filledBlocks: 20,
      hasPartialBlock: false,
      nextStoryNumber: null,
      remainingToNext: 0,
      allUnlocked: true,
      statusText: '모든 개인 스토리 해금',
    });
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
  });

  it('builds home illustration URL from base path and computes next adventure stage', () => {
    expect(getHomeIllustrationUrl('log', '/')).toBe('/assets/ui/home/log.png');
    expect(getHomeIllustrationUrl('crack', '/retronia/')).toBe('/retronia/assets/ui/home/crack.png');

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
    ).toBe('stage_1_7');
  });
});
