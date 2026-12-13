import { describe, expect, it } from 'vitest';
import type { StageResult } from '@/shared/game-interface';
import {
  applyStageResultToSave,
  createDefaultSaveData,
  getAllStages,
  getNextStage,
  getStageById,
  getStagesByChapter,
  getStageThumbnailUrl,
  isStageUnlocked,
  resolveStageCompanions,
} from './index';

describe('Stage catalog, unlock rules, and stage 1-2 ~ 1-7 rewards', () => {
  it('loads stages 1-1 through 1-7 in order with titles, backgrounds, and base rewards', () => {
    const ch1 = getStagesByChapter(1);
    expect(ch1.map((s) => s.stageId)).toEqual([
      'stage_1_1',
      'stage_1_2',
      'stage_1_3',
      'stage_1_4',
      'stage_1_5',
      'stage_1_6',
      'stage_1_7',
    ]);
    expect(getAllStages().length).toBeGreaterThanOrEqual(7);

    expect(ch1.map((s) => s.rewards.currency)).toEqual([30, 35, 40, 45, 50, 55, 70]);
    expect(getStageById('stage_1_7')?.title).toBe('1-7 로그의 성 대전당');
    expect(getStageById('stage_1_7')?.background).toBe('log_castle_hall');
    expect(getStageThumbnailUrl('log_castle_hall', '/')).toBe(
      '/assets/game/backgrounds/log_castle_hall.jpg',
    );
    expect(getStageThumbnailUrl('log_castle_hall', '/retronia/')).toBe(
      '/retronia/assets/game/backgrounds/log_castle_hall.jpg',
    );
  });

  it('enforces sequential unlock rules: 1-N unlocks after clearing 1-(N-1) and requires 1-1 cleared', () => {
    // Initially only 1-1 is open
    expect(isStageUnlocked('stage_1_1', [])).toBe(true);
    expect(isStageUnlocked('stage_1_2', [])).toBe(false);
    expect(isStageUnlocked('stage_1_7', [])).toBe(false);

    // Clearing 1-1 opens 1-2 but not 1-3
    expect(isStageUnlocked('stage_1_2', ['stage_1_1'])).toBe(true);
    expect(isStageUnlocked('stage_1_3', ['stage_1_1'])).toBe(false);

    // Without 1-1 cleared, 1-7 stays locked even if 1-6 is somehow listed
    expect(isStageUnlocked('stage_1_7', ['stage_1_6'])).toBe(false);

    // Clearing 1-1 ~ 1-6 opens 1-7
    const clearedUpTo6 = [
      'stage_1_1',
      'stage_1_2',
      'stage_1_3',
      'stage_1_4',
      'stage_1_5',
      'stage_1_6',
    ];
    expect(isStageUnlocked('stage_1_7', clearedUpTo6)).toBe(true);
    expect(getNextStage('stage_1_6')?.stageId).toBe('stage_1_7');
    expect(getNextStage('stage_1_7')).toBeNull();
  });

  it('resolves companions: stage_1_1 uses log, stage_1_2+ uses save party.joined', () => {
    expect(resolveStageCompanions('stage_1_1', [])).toEqual(['log']);
    expect(resolveStageCompanions('stage_1_2', [])).toEqual([]);
    expect(resolveStageCompanions('stage_1_2', ['log'])).toEqual(['log']);
    expect(resolveStageCompanions('stage_1_7', ['log'])).toEqual(['log']);
  });

  it('applies first-clear full rewards and repeat-clear kill-only currency for stage 1-2 ~ 1-7', () => {
    const stage12 = getStageById('stage_1_2')!;
    const stage17 = getStageById('stage_1_7')!;

    let save = createDefaultSaveData('2026-12-14T10:00:00.000Z');
    save = {
      ...save,
      story: { ...save.story, clearedStages: ['stage_1_1'] },
      party: { joined: ['log'], featuredCompanion: 'log' },
    };

    // First clear of 1-2: base 35 + kill 15 = 50 currency, AP 1, log affection +3
    const firstResult12: StageResult = {
      resultId: 'res_1_2_first',
      stageId: 'stage_1_2',
      outcome: 'clear',
      elapsedMs: 18_000,
      rewards: { currency: 50, ap: 1, affection: { log: 3 }, itemIds: [] },
      seenEventIds: [],
      joinedCompanions: [],
    };
    const firstOutcome = applyStageResultToSave(
      save,
      firstResult12,
      stage12.rewards,
      '2026-12-14T10:01:00.000Z',
    );
    expect(firstOutcome.applied).toBe(true);
    expect(firstOutcome.isFirstClear).toBe(true);
    expect(firstOutcome.appliedRewards.currency).toBe(50);
    expect(firstOutcome.appliedRewards.ap).toBe(1);
    expect(firstOutcome.appliedRewards.affection).toEqual({ log: 3 });
    expect(firstOutcome.save.wallet.currency).toBe(50);
    expect(firstOutcome.save.skills.ap).toBe(1);
    expect(firstOutcome.save.affection.log).toBe(3);
    expect(firstOutcome.save.story.clearedStages).toContain('stage_1_2');

    // Repeat clear of 1-2: subtracts stage_1_2 base (35), keeps kill currency (20) only
    const repeatResult12: StageResult = {
      resultId: 'res_1_2_repeat',
      stageId: 'stage_1_2',
      outcome: 'clear',
      elapsedMs: 15_000,
      rewards: { currency: 55, ap: 1, affection: { log: 3 }, itemIds: [] },
      seenEventIds: [],
      joinedCompanions: [],
    };
    const repeatOutcome = applyStageResultToSave(
      firstOutcome.save,
      repeatResult12,
      stage12.rewards,
      '2026-12-14T10:02:00.000Z',
    );
    expect(repeatOutcome.applied).toBe(true);
    expect(repeatOutcome.isFirstClear).toBe(false);
    expect(repeatOutcome.appliedRewards.currency).toBe(20);
    expect(repeatOutcome.appliedRewards.ap).toBe(0);
    expect(repeatOutcome.appliedRewards.affection).toEqual({});
    expect(repeatOutcome.save.wallet.currency).toBe(70);
    expect(repeatOutcome.save.skills.ap).toBe(1);

    // First clear vs repeat clear on 1-7 (base currency = 70)
    const first17 = applyStageResultToSave(
      repeatOutcome.save,
      {
        resultId: 'res_1_7_first',
        stageId: 'stage_1_7',
        outcome: 'clear',
        elapsedMs: 42_000,
        rewards: { currency: 95, ap: 1, affection: { log: 3 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      },
      stage17.rewards,
      '2026-12-14T10:03:00.000Z',
    );
    expect(first17.appliedRewards.currency).toBe(95);
    const repeat17 = applyStageResultToSave(
      first17.save,
      {
        resultId: 'res_1_7_repeat',
        stageId: 'stage_1_7',
        outcome: 'clear',
        elapsedMs: 39_000,
        rewards: { currency: 95, ap: 1, affection: { log: 3 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      },
      stage17.rewards,
      '2026-12-14T10:04:00.000Z',
    );
    expect(repeat17.appliedRewards.currency).toBe(25);
    expect(repeat17.appliedRewards.ap).toBe(0);
  });
});
