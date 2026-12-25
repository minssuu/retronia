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

describe('Stage catalog, unlock rules, and stage 1-1 ~ 1-5 rewards', () => {
  it('loads stages 1-1 through 1-5 in order with titles, backgrounds, waves, and base rewards', () => {
    const ch1 = getStagesByChapter(1);
    expect(ch1.map((s) => s.stageId)).toEqual([
      'stage_1_1',
      'stage_1_2',
      'stage_1_3',
      'stage_1_4',
      'stage_1_5',
      'stage_1_6',
    ]);
    expect(getAllStages()).toHaveLength(25);
    expect(getStageById('stage_2_1')?.title).toBe('2-1 크랙의 아지트');
    expect(getStageById('stage_2_1')?.background).toBe('crack_hideout');
    expect(getStageById('stage_2_1')?.rewards.currency).toBe(30);
    expect(getStageById('stage_2_1')?.rewards.affection).toEqual({ crack: 5 });
    expect(getStageById('stage_2_1')?.joinedCompanions).toEqual(['crack']);
    // 2026-12-18 1구역 개편: stage_1_6 = 1-5 잠든 기사의 성 (보스), stage_1_1 = Intro. 보이는 번호는 label
    expect(getStageById('stage_1_6')?.shortLabel).toBe('1-5');
    expect(getStageById('stage_1_1')?.shortLabel).toBe('Intro');
    expect(getStageById('stage_1_1')?.title).toBe('Intro 무너지는 외벽');
    expect(getStageById('stage_1_5')?.shortLabel).toBe('1-4');
    expect(getStageById('stage_1_7')).toBeNull();

    expect(ch1.map((s) => s.rewards.currency)).toEqual([30, 35, 40, 45, 55, 55]);
    expect(ch1.map((s) => s.waveEnemyCounts)).toEqual([
      [1, 2, 3, 4],
      [3, 4, 5],
      [4, 5, 6],
      [4, 6, 6, 7],
      [5, 6, 7, 8],
      [],
    ]);
    expect(getStageById('stage_1_1')?.background).toBe('log_castle_approach');
    expect(getStageById('stage_1_2')?.title).toBe('1-1 눈 절벽');
    expect(getStageById('stage_1_2')?.background).toBe('log_snow_cliffs');
    expect(getStageById('stage_1_3')?.title).toBe('1-2 오로라 절벽');
    expect(getStageById('stage_1_3')?.background).toBe('log_aurora_cliffs');
    expect(getStageById('stage_1_4')?.title).toBe('1-3 고목의 숲');
    expect(getStageById('stage_1_4')?.background).toBe('log_deep_forest');
    expect(getStageById('stage_1_5')?.title).toBe('1-4 얼어붙은 동굴');
    expect(getStageById('stage_1_5')?.background).toBe('log_ice_cave');
    expect(getStageThumbnailUrl('log_ice_cave', '/')).toBe(
      '/assets/game/backgrounds/log_ice_cave.jpg',
    );
    expect(getStageThumbnailUrl('log_ice_cave', '/retronia/')).toBe(
      '/retronia/assets/game/backgrounds/log_ice_cave.jpg',
    );
  });

  it('enforces sequential unlock rules: 1-N unlocks after clearing 1-(N-1) and requires 1-1 cleared', () => {
    // Initially only 1-1 is open
    expect(isStageUnlocked('stage_1_1', [])).toBe(true);
    expect(isStageUnlocked('stage_1_2', [])).toBe(false);
    expect(isStageUnlocked('stage_1_5', [])).toBe(false);
    expect(isStageUnlocked('stage_1_6', ['stage_1_1', 'stage_1_4'])).toBe(false);
    expect(isStageUnlocked('stage_1_6', ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5'])).toBe(true);
    expect(isStageUnlocked('stage_1_7', ['stage_1_1', 'stage_1_6'])).toBe(false);

    // Clearing 1-1 opens 1-2 but not 1-3
    expect(isStageUnlocked('stage_1_2', ['stage_1_1'])).toBe(true);
    expect(isStageUnlocked('stage_1_3', ['stage_1_1'])).toBe(false);

    // Without 1-1 cleared, 1-5 stays locked even if 1-4 is somehow listed
    expect(isStageUnlocked('stage_1_5', ['stage_1_4'])).toBe(false);

    // Clearing 1-1 ~ 1-4 opens 1-5
    const clearedUpTo4 = ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4'];
    expect(isStageUnlocked('stage_1_5', clearedUpTo4)).toBe(true);
    expect(getNextStage('stage_1_4')?.stageId).toBe('stage_1_5');
    expect(getNextStage('stage_1_5')?.stageId).toBe('stage_1_6');
    expect(getNextStage('stage_1_6')?.stageId).toBe('stage_2_1');
    expect(getNextStage('stage_2_1')?.stageId).toBe('stage_2_2');
    expect(getNextStage('stage_2_5')?.stageId).toBe('stage_3_1');
    expect(getNextStage('stage_3_1')?.stageId).toBe('stage_3_2');
    expect(getNextStage('stage_3_3')?.stageId).toBe('stage_3_5');
    expect(getNextStage('stage_3_5')?.stageId).toBe('stage_4_1');
    expect(getNextStage('stage_4_5')?.stageId).toBe('stage_5_1');
    expect(getNextStage('stage_5_5')).toBeNull();
    expect(isStageUnlocked('stage_2_1', clearedUpTo4)).toBe(false);
    expect(isStageUnlocked('stage_2_1', [...clearedUpTo4, 'stage_1_5'])).toBe(false);
    expect(isStageUnlocked('stage_2_1', [...clearedUpTo4, 'stage_1_5', 'stage_1_6'])).toBe(true);

    // 3구역 정식 해금 규칙: 2-5 클리어 시 3-1 해금(2-1만으로는 불가), 3-N은 3-(N-1) 클리어 시 해금
    const clearedUpTo21 = [...clearedUpTo4, 'stage_1_5', 'stage_1_6', 'stage_2_1'];
    expect(isStageUnlocked('stage_3_1', clearedUpTo21)).toBe(false);
    const clearedUpTo25 = [...clearedUpTo21, 'stage_2_2', 'stage_2_3', 'stage_2_4', 'stage_2_5'];
    expect(isStageUnlocked('stage_3_1', clearedUpTo25)).toBe(true);
    expect(isStageUnlocked('stage_3_2', clearedUpTo25)).toBe(false);
    expect(isStageUnlocked('stage_3_2', [...clearedUpTo25, 'stage_3_1'])).toBe(true);
    expect(isStageUnlocked('stage_3_3', [...clearedUpTo25, 'stage_3_1'])).toBe(false);
    expect(isStageUnlocked('stage_3_3', [...clearedUpTo25, 'stage_3_1', 'stage_3_2'])).toBe(true);
    // 3-4 미구현 상태에서 3-3 클리어 시 3-5 금서고 해금, 3-5 클리어 시 4-1 해금
    expect(isStageUnlocked('stage_3_5', [...clearedUpTo25, 'stage_3_1', 'stage_3_2'])).toBe(false);
    expect(isStageUnlocked('stage_3_5', [...clearedUpTo25, 'stage_3_1', 'stage_3_2', 'stage_3_3'])).toBe(true);
    expect(isStageUnlocked('stage_4_1', [...clearedUpTo25, 'stage_3_1', 'stage_3_2', 'stage_3_3'])).toBe(false);
    expect(isStageUnlocked('stage_4_1', [...clearedUpTo25, 'stage_3_1', 'stage_3_2', 'stage_3_3', 'stage_3_5'])).toBe(true);
  });

  it('resolves companions: stage_1_1 uses log, stage_1_2+ uses save party.joined', () => {
    expect(resolveStageCompanions('stage_1_1', [])).toEqual(['log']);
    expect(resolveStageCompanions('stage_1_2', [])).toEqual([]);
    expect(resolveStageCompanions('stage_1_2', ['log'])).toEqual(['log']);
    expect(resolveStageCompanions('stage_1_5', ['log'])).toEqual(['log']);
  });

  it('applies first-clear full rewards and repeat-clear kill-only currency for stage 1-2 ~ 1-5', () => {
    const stage12 = getStageById('stage_1_2')!;
    const stage15 = getStageById('stage_1_5')!;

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

    // First clear vs repeat clear on 1-5 (base currency = 55)
    const first15 = applyStageResultToSave(
      repeatOutcome.save,
      {
        resultId: 'res_1_5_first',
        stageId: 'stage_1_5',
        outcome: 'clear',
        elapsedMs: 42_000,
        rewards: { currency: 80, ap: 1, affection: { log: 3 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      },
      stage15.rewards,
      '2026-12-14T10:03:00.000Z',
    );
    expect(first15.appliedRewards.currency).toBe(80);
    const repeat15 = applyStageResultToSave(
      first15.save,
      {
        resultId: 'res_1_5_repeat',
        stageId: 'stage_1_5',
        outcome: 'clear',
        elapsedMs: 39_000,
        rewards: { currency: 80, ap: 1, affection: { log: 3 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      },
      stage15.rewards,
      '2026-12-14T10:04:00.000Z',
    );
    expect(repeat15.appliedRewards.currency).toBe(25);
    expect(repeat15.appliedRewards.ap).toBe(0);
  });
});
