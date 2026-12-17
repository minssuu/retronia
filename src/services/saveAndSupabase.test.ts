import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StageResult } from '@/shared/game-interface';
import {
  applyStageResultToSave,
  buyHealPackInSave,
  consumeHealPackInSave,
  createAppServices,
  createDefaultSaveData,
  DEFAULT_APPEARANCE_ID,
  MAX_APPLIED_RESULT_IDS,
  migrateSaveData,
  parseRecoveryFromHash,
  SAVE_SCHEMA_VERSION,
  SaveBackendError,
  SaveManager,
  SupabaseAuthService,
  SupabaseSaveBackend,
  type SaveBackend,
  type SaveData,
} from '@/services';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === null ? '' : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('applyStageResultToSave (reward rules)', () => {
  const stageBaseRewards = { currency: 30, ap: 1, affection: { log: 5 }, itemIds: ['item_01'] };

  const makeClearResult = (resultId: string): StageResult => ({
    resultId,
    stageId: 'stage_1_1',
    outcome: 'clear',
    elapsedMs: 20_000,
    rewards: { currency: 60, ap: 1, affection: { log: 5 }, itemIds: ['item_01'] },
    seenEventIds: ['t_intro', 't_w1'],
    joinedCompanions: ['log'],
  });

  it('applies full rewards on first clear, only kill currency on repeat clear, and ignores duplicate resultId', () => {
    const initial = createDefaultSaveData('2026-12-14T00:00:00.000Z');

    // 1) First clear -> full rewards (currency 60, ap 1, affection log +5, item_01 +1, party log)
    const first = applyStageResultToSave(
      initial,
      makeClearResult('res_1'),
      stageBaseRewards,
      '2026-12-14T00:01:00.000Z',
    );
    expect(first.applied).toBe(true);
    expect(first.isFirstClear).toBe(true);
    expect(first.appliedRewards.currency).toBe(60);
    expect(first.appliedRewards.ap).toBe(1);
    expect(first.save.wallet.currency).toBe(60);
    expect(first.save.skills.ap).toBe(1);
    expect(first.save.affection.log).toBe(5);
    expect(first.save.inventory.item_01).toBe(1);
    expect(first.save.story.clearedStages).toEqual(['stage_1_1']);
    expect(first.save.party.joined).toEqual(['log']);
    expect(first.save.party.featuredCompanion).toBe('log');

    // 2) Duplicate resultId -> ignored completely
    const dup = applyStageResultToSave(
      first.save,
      makeClearResult('res_1'),
      stageBaseRewards,
      '2026-12-14T00:02:00.000Z',
    );
    expect(dup.applied).toBe(false);
    expect(dup.save.wallet.currency).toBe(60);

    // 3) Repeat clear with new resultId -> ONLY kill currency (60 - 30 = 30), no extra AP/affection/items
    const repeat = applyStageResultToSave(
      first.save,
      makeClearResult('res_2'),
      stageBaseRewards,
      '2026-12-14T00:03:00.000Z',
    );
    expect(repeat.applied).toBe(true);
    expect(repeat.isFirstClear).toBe(false);
    expect(repeat.appliedRewards.currency).toBe(30);
    expect(repeat.appliedRewards.ap).toBe(0);
    expect(repeat.save.wallet.currency).toBe(90);
    expect(repeat.save.skills.ap).toBe(1);
    expect(repeat.save.affection.log).toBe(5);
    expect(repeat.save.inventory.item_01).toBe(1);
    expect(repeat.save.story.appliedResultIds).toEqual(['res_1', 'res_2']);
  });

  it('caps appliedResultIds to the most recent 50 entries', () => {
    let save = createDefaultSaveData('2026-12-14T00:00:00.000Z');
    for (let i = 1; i <= 55; i++) {
      save = applyStageResultToSave(save, {
        resultId: `res_${i}`,
        stageId: 'stage_1_1',
        outcome: 'quit',
        elapsedMs: 1000,
        seenEventIds: [],
        joinedCompanions: [],
      }).save;
    }
    expect(save.story.appliedResultIds).toHaveLength(MAX_APPLIED_RESULT_IDS);
    expect(save.story.appliedResultIds[0]).toBe('res_6');
    expect(save.story.appliedResultIds[49]).toBe('res_55');
  });
});

describe('SaveManager LWW conflict resolution & retry queue', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('merges pending mutations onto newer server save instead of blindly overwriting (LWW)', async () => {
    let serverSave: SaveData = {
      ...createDefaultSaveData('2026-12-14T01:00:00.000Z'),
      wallet: { currency: 10 },
    };

    const backend: SaveBackend = {
      mode: 'supabase',
      fetchSave: vi.fn(async () => serverSave),
      upsertSave: vi.fn(async (_uid, data) => {
        serverSave = data;
        return data;
      }),
    };

    const manager = new SaveManager(backend, {
      nowFn: () => Date.parse('2026-12-14T02:00:00.000Z'),
    });

    await manager.load('u1');

    // Another device writes a newer save with realName="인선" and currency=100
    serverSave = {
      ...serverSave,
      profile: { realName: '인선', prologueSeen: true },
      wallet: { currency: 100 },
      updatedAt: '2026-12-14T01:30:00.000Z',
    };

    // This device toggles fullscreen; manager must fetch newer server save and preserve server's realName & currency!
    const merged = await manager.mutateAndSave('u1', (cur) => ({
      ...cur,
      settings: { ...cur.settings, fullscreen: false },
    }));

    expect(merged.profile.realName).toBe('인선');
    expect(merged.wallet.currency).toBe(100);
    expect(merged.settings.fullscreen).toBe(false);
    expect(serverSave.profile.realName).toBe('인선');
    expect(serverSave.settings.fullscreen).toBe(false);
  });

  it('queues failed saves and retries with exponential backoff and immediately on online event', async () => {
    vi.useFakeTimers();
    let failCount = 2;
    let stored: SaveData | null = createDefaultSaveData('2026-12-14T00:00:00.000Z');

    const backend: SaveBackend = {
      mode: 'supabase',
      fetchSave: vi.fn(async () => stored),
      upsertSave: vi.fn(async (_uid, data) => {
        if (failCount > 0) {
          failCount -= 1;
          throw new SaveBackendError('저장 권한 오류(HTTP 403)', { status: 403 });
        }
        stored = data;
        return data;
      }),
    };

    const manager = new SaveManager(backend, { baseRetryDelayMs: 500, maxRetryDelayMs: 4000 });
    await manager.load('u1');

    await manager.mutateAndSave('u1', (cur) => ({
      ...cur,
      profile: { ...cur.profile, realName: '별이' },
    }));

    expect(manager.getSyncState().status).toBe('error');
    expect(manager.getSyncState().lastErrorStatus).toBe(403);
    expect(manager.getSyncState().pendingCount).toBe(1);

    // First backoff tick (500ms) -> still fails once (failCount 1 -> 0)
    await vi.advanceTimersByTimeAsync(500);
    expect(manager.getSyncState().status).toBe('error');

    // Online reconnect triggers immediate flush -> succeeds!
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(10);

    expect(manager.getSyncState().status).toBe('saved');
    expect(manager.getSyncState().pendingCount).toBe(0);
    expect(stored?.profile.realName).toBe('별이');
  });

  it('normalizes missing or invalid homeIllust fields in migrateSaveData while preserving schema v2', () => {
    const legacy = migrateSaveData({
      version: 2,
      profile: { realName: '루시', prologueSeen: true },
      affection: { log: 35 },
    });
    expect(legacy.version).toBe(2);
    expect(legacy.homeIllust).toEqual({});

    const cleaned = migrateSaveData({
      version: 2,
      homeIllust: {
        log: 2,
        crack: 3,
        cache: 0,
        tilt: 5,
        unknown: 1,
      },
    });
    expect(cleaned.homeIllust).toEqual({ log: 2, crack: 3 });
  });

  it('normalizes settings.bgmVolume (missing -> 40, out-of-range clamped, invalid -> 40) while preserving sound flag', () => {
    const legacyWithoutVolume = migrateSaveData({
      version: 2,
      settings: { fullscreen: false, sound: false },
    });
    expect(legacyWithoutVolume.settings.sound).toBe(false);
    expect(legacyWithoutVolume.settings.fullscreen).toBe(false);
    expect(legacyWithoutVolume.settings.bgmVolume).toBe(40);

    const tooLow = migrateSaveData({
      version: 2,
      settings: { fullscreen: true, sound: true, bgmVolume: -25 },
    });
    expect(tooLow.settings.bgmVolume).toBe(0);

    const tooHigh = migrateSaveData({
      version: 2,
      settings: { fullscreen: true, sound: true, bgmVolume: 180 },
    });
    expect(tooHigh.settings.bgmVolume).toBe(100);

    const fractional = migrateSaveData({
      version: 2,
      settings: { fullscreen: true, sound: true, bgmVolume: 62.7 },
    });
    expect(fractional.settings.bgmVolume).toBe(63);

    const invalidType = migrateSaveData({
      version: 2,
      settings: { fullscreen: true, sound: true, bgmVolume: Number.NaN },
    });
    expect(invalidType.settings.bgmVolume).toBe(40);
  });

  it('normalizes settings.sfxVolume (missing -> 50, out-of-range clamped, invalid -> 50)', () => {
    const legacyWithoutSfx = migrateSaveData({
      version: 2,
      settings: { fullscreen: true, sound: true, bgmVolume: 35 },
    });
    expect(legacyWithoutSfx.settings.sfxVolume).toBe(50);
    expect(legacyWithoutSfx.settings.bgmVolume).toBe(35);

    expect(
      migrateSaveData({
        version: 2,
        settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: -10 },
      }).settings.sfxVolume,
    ).toBe(0);

    expect(
      migrateSaveData({
        version: 2,
        settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: 145 },
      }).settings.sfxVolume,
    ).toBe(100);

    expect(
      migrateSaveData({
        version: 2,
        settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: 64.4 },
      }).settings.sfxVolume,
    ).toBe(64);

    expect(
      migrateSaveData({
        version: 2,
        settings: { fullscreen: true, sound: true, bgmVolume: 40, sfxVolume: Number.NaN },
      }).settings.sfxVolume,
    ).toBe(50);
  });
});

describe('SupabaseAuthService, SupabaseSaveBackend, and auto service selection (mock fetch)', () => {
  it('auto-selects mock vs supabase services from env', () => {
    const mockSet = createAppServices({ url: '', anonKey: '', isConfigured: false });
    expect(mockSet.mode).toBe('mock');
    expect(mockSet.auth.mode).toBe('mock');
    expect(mockSet.save.mode).toBe('mock');

    const supaSet = createAppServices({
      url: 'https://example.supabase.co',
      anonKey: 'public_anon_placeholder',
      isConfigured: true,
    });
    expect(supaSet.mode).toBe('supabase');
    expect(supaSet.auth.mode).toBe('supabase');
    expect(supaSet.save.mode).toBe('supabase');
  });

  it('calls GoTrue REST endpoints, handles 429 rate limit, parses recovery hash, and refreshes expiring token', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const auth = new SupabaseAuthService({
      url: 'https://example.supabase.co',
      anonKey: 'anon_key_test',
      fetchFn: fetchMock,
      storageKey: 'test_supa_sess_1',
    });

    // Sign in
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        access_token: 'acc_1',
        refresh_token: 'ref_1',
        expires_in: 3600,
        user: { id: 'uuid-1', email: 'a@b.com', created_at: '2026-12-14T00:00:00Z' },
      }),
    );
    const loginRes = await auth.signIn('a@b.com', 'password123');
    expect(loginRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.supabase.co/auth/v1/token?grant_type=password',
      expect.objectContaining({ method: 'POST' }),
    );

    // Password reset 429 rate-limit -> user-friendly Korean message
    fetchMock.mockResolvedValueOnce(jsonResponse({ msg: 'rate limit exceeded' }, 429));
    const resetRes = await auth.requestPasswordReset('a@b.com');
    expect(resetRes.ok).toBe(false);
    if (!resetRes.ok) {
      expect(resetRes.error.code).toBe('RATE_LIMITED');
      expect(resetRes.error.message).toContain('잠시 후 다시 시도');
    }

    // Parse recovery hash & updatePassword
    const tokens = parseRecoveryFromHash('#access_token=rec_999&refresh_token=r2&type=recovery');
    expect(tokens?.accessToken).toBe('rec_999');

    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'uuid-1' }, 200));
    const updRes = await auth.updatePassword('newpassword123', tokens?.accessToken);
    expect(updRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://example.supabase.co/auth/v1/user',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ Authorization: 'Bearer rec_999' }),
      }),
    );

    // Save backend GET & POST (slot_num = 1) + 403 permission error surfacing status code
    const saveBackend = new SupabaseSaveBackend({
      url: 'https://example.supabase.co',
      anonKey: 'anon_key_test',
      auth,
      fetchFn: fetchMock,
    });

    fetchMock.mockResolvedValueOnce(jsonResponse([], 200));
    expect(await saveBackend.fetchSave('uuid-1')).toBeNull();

    const sampleSave = createDefaultSaveData('2026-12-14T05:00:00.000Z');
    fetchMock.mockResolvedValueOnce(jsonResponse([{ save_data: sampleSave }], 201));
    const upserted = await saveBackend.upsertSave('uuid-1', sampleSave);
    expect(upserted.version).toBe(SAVE_SCHEMA_VERSION);
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://example.supabase.co/rest/v1/game_saves?on_conflict=user_id,slot_num',
      expect.objectContaining({ method: 'POST' }),
    );

    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'permission denied' }, 403));
    await expect(saveBackend.fetchSave('uuid-1')).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe('SaveData v2 wardrobe migration', () => {
  it('migrates legacy v1 parts wardrobe and unknown appearanceId to lucid_01 while preserving valid appearanceId', () => {
    const legacyV1 = {
      version: 1,
      profile: { realName: '인선', prologueSeen: true },
      wallet: { currency: 120 },
      wardrobe: {
        owned: ['legacy_item'],
        equipped: { hair: 'legacy_hair', eyes: 'legacy_eyes', onepiece: 'legacy_dress' },
        presets: [{ name: 'p1', loadout: {} }],
      },
      updatedAt: '2026-12-14T00:00:00.000Z',
    };

    const migrated = migrateSaveData(legacyV1);
    expect(migrated.version).toBe(2);
    expect(migrated.wardrobe).toEqual({ appearanceId: DEFAULT_APPEARANCE_ID });
    expect(migrated.profile.realName).toBe('인선');
    expect(migrated.wallet.currency).toBe(120);

    const unknownId = migrateSaveData({
      version: 2,
      wardrobe: { appearanceId: 'lucid_99' },
    });
    expect(unknownId.wardrobe).toEqual({ appearanceId: 'lucid_01' });

    const validId = migrateSaveData({
      version: 2,
      wardrobe: { appearanceId: 'lucid_04' },
    });
    expect(validId.wardrobe).toEqual({ appearanceId: 'lucid_04' });
  });

  it('migrates inventory.healPack to non-negative integer (default 0) and handles buy/consume without clashing with stage results', () => {
    // 누락·음수·소수·비숫자 -> 0 이상 정수
    expect(migrateSaveData({ version: 2 }).inventory.healPack).toBe(0);
    expect(migrateSaveData({ version: 2, inventory: { healPack: -5 } }).inventory.healPack).toBe(0);
    expect(migrateSaveData({ version: 2, inventory: { healPack: 2.9 } }).inventory.healPack).toBe(2);
    expect(migrateSaveData({ version: 2, inventory: { healPack: 'bad' } }).inventory.healPack).toBe(0);

    // 구매: 60코인 미만 실패, 60코인 이상 성공 (-60코인, +1보유)
    const poor = { ...createDefaultSaveData(), wallet: { currency: 59 } };
    const failBuy = buyHealPackInSave(poor);
    expect(failBuy.ok).toBe(false);
    expect(failBuy.save.wallet.currency).toBe(59);
    expect(failBuy.save.inventory.healPack).toBe(0);

    const rich = { ...createDefaultSaveData(), wallet: { currency: 130 } };
    const bought1 = buyHealPackInSave(rich);
    expect(bought1.ok).toBe(true);
    expect(bought1.save.wallet.currency).toBe(70);
    expect(bought1.save.inventory.healPack).toBe(1);

    const bought2 = buyHealPackInSave(bought1.save);
    expect(bought2.ok).toBe(true);
    expect(bought2.save.wallet.currency).toBe(10);
    expect(bought2.save.inventory.healPack).toBe(2);

    // 소비 후 스테이지 결과 반영 시 회복팩 개수가 그대로 유지됨
    const consumed = consumeHealPackInSave(bought2.save);
    expect(consumed.ok).toBe(true);
    expect(consumed.save.inventory.healPack).toBe(1);

    const afterClear = applyStageResultToSave(
      consumed.save,
      {
        resultId: 'res_heal_conflict_1',
        stageId: 'stage_1_1',
        outcome: 'clear',
        elapsedMs: 12_000,
        rewards: { currency: 40, ap: 1, affection: { log: 5 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: ['log'],
      },
      { currency: 30, ap: 1, affection: { log: 5 }, itemIds: [] },
    );
    expect(afterClear.save.inventory.healPack).toBe(1);
    expect(afterClear.save.wallet.currency).toBe(50);
  });
});
