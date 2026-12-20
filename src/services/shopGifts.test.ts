import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GIFT_DAILY_LIMIT,
  LUNCHBOX_ITEM_ID,
  RING_ITEM_ID,
  SHOP_GIFTS,
  SHOP_SUPPLIES,
  buyShopItemInSave,
  canSelectHomeIllustration,
  createDefaultSaveData,
  getDailyGiftRemaining,
  getGiftNotebookProgress,
  getKnownGiftReaction,
  getLocalDayKey,
  giveGiftInSave,
  isCompanionMarried,
  isRingPurchaseUnlocked,
  migrateSaveData,
  type SaveData,
} from './index';

function makeTestSave(overrides?: Partial<SaveData>): SaveData {
  const base = createDefaultSaveData('2026-12-20T00:00:00.000Z');
  return {
    ...base,
    profile: { realName: '홍길동', prologueSeen: true },
    party: { joined: ['log', 'crack', 'cache', 'tilt'], featuredCompanion: 'log' },
    wallet: { currency: 500 },
    ...overrides,
  };
}

describe('상점 카탈로그 & 숨은 반응 격리', () => {
  it('catalog.json은 전투 보급 3종과 선물 14종만 담고 숨은 반응표 키를 포함하지 않는다', () => {
    expect(SHOP_SUPPLIES.map((s) => s.id)).toEqual(['healPack', 'shieldChip', 'overclockAmpule']);
    expect(SHOP_GIFTS).toHaveLength(16);

    const rawCatalogText = fs.readFileSync(
      path.resolve(process.cwd(), 'data/shop/catalog.json'),
      'utf-8',
    );
    expect(rawCatalogText).not.toMatch(/reactions|deltas|love|dislike|dailyLimit/);
    expect(rawCatalogText).not.toMatch(/로그|크랙|캐시|틸트/);
  });

  it('상점 코드(shopCatalog.ts, ShopScreen.tsx)는 data/home/gifts.json이나 homeGifts를 절대 import하지 않는다', () => {
    const shopCatalogSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/shopCatalog.ts'),
      'utf-8',
    );
    const shopScreenSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/screens/ShopScreen.tsx'),
      'utf-8',
    );

    for (const src of [shopCatalogSrc, shopScreenSrc]) {
      expect(src).not.toMatch(/gifts\.json/);
      expect(src).not.toMatch(/homeGifts/);
      expect(src).not.toMatch(/getKnownGiftReaction|GIFT_REACTION_DELTAS|giveGiftInSave/);
    }
  });
});

describe('상점 구매 & 선물 주기 규칙 (하루 3회 · 기기 자정 · 수첩 · 호감도 클램프)', () => {
  it('보급품과 선물 다수 구매 시 코인을 차감하고 inventory에 반영한다', () => {
    const start = makeTestSave({ wallet: { currency: 200 } });

    const boughtChip = buyShopItemInSave(start, 'shieldChip', 80, 1);
    expect(boughtChip.ok).toBe(true);
    expect(boughtChip.save.wallet.currency).toBe(120);
    expect(boughtChip.save.inventory.shieldChip).toBe(1);

    const boughtGifts = buyShopItemInSave(boughtChip.save, 'g_coffee', 20, 3);
    expect(boughtGifts.ok).toBe(true);
    expect(boughtGifts.save.wallet.currency).toBe(60);
    expect(boughtGifts.save.inventory.g_coffee).toBe(3);

    const failOver = buyShopItemInSave(boughtGifts.save, 'overclockAmpule', 90, 1);
    expect(failOver.ok).toBe(false);
    expect(failOver.save.wallet.currency).toBe(60);
    expect(failOver.save.inventory.overclockAmpule ?? 0).toBe(0);
  });

  it('선물 반응(아주 좋아함 +10 / 좋아함 +5 / 보통 +2 / 싫어함 -5)을 반영하고 호감도를 0~100으로 클램프한다', () => {
    const day = new Date(2026, 11, 20, 14, 0, 0);

    // 로그: 고양이 인형(love +10), 95 -> 100 클램프
    const highSave = makeTestSave({
      affection: { log: 95 },
      inventory: { healPack: 0, g_plush: 1 },
    });
    const loveRes = giveGiftInSave(highSave, 'log', 'g_plush', { now: day, rng: () => 0 });
    expect(loveRes.ok).toBe(true);
    if (!loveRes.ok || loveRes.limited || loveRes.refused) throw new Error('expected gift reaction');
    expect(loveRes.tier).toBe('love');
    expect(loveRes.delta).toBe(10);
    expect(loveRes.affectionAfter).toBe(100);
    expect(loveRes.newlyRecorded).toBe(true);
    expect(loveRes.line).toBe('…이건 왜. …아니, 돌려주진 않는다.');
    expect(loveRes.save.inventory.g_plush).toBe(0);

    // 로그: 파티 폭죽(dislike -5), 2 -> 0 클램프
    const lowSave = makeTestSave({
      affection: { log: 2 },
      inventory: { healPack: 0, g_popper: 1 },
    });
    const dislikeRes = giveGiftInSave(lowSave, 'log', 'g_popper', { now: day, rng: () => 0 });
    expect(dislikeRes.ok).toBe(true);
    if (!dislikeRes.ok || dislikeRes.limited || dislikeRes.refused)
      throw new Error('expected dislike reaction');
    expect(dislikeRes.tier).toBe('dislike');
    expect(dislikeRes.delta).toBe(-5);
    expect(dislikeRes.affectionAfter).toBe(0);
    expect(dislikeRes.line).toBe('시끄럽다. 다신 당기지 마라.');
  });

  it('동료당 하루 3회까지 호감도가 변하고 4회째는 선물 미소모 + limit 대사, 기기 자정 이후 다시 3회로 초기화된다', () => {
    const lateNight = new Date(2026, 11, 20, 23, 59, 50);
    const nextMidnight = new Date(2026, 11, 21, 0, 0, 5);
    expect(getLocalDayKey(lateNight)).toBe('2026-12-20');
    expect(getLocalDayKey(nextMidnight)).toBe('2026-12-21');

    let cur = makeTestSave({
      affection: { log: 10, crack: 10 },
      inventory: { healPack: 0, g_coffee: 5, g_energy: 2 },
    });

    // 1~3회: 모두 정상 소비 & 호감도 +5씩 (10 -> 25)
    for (let i = 1; i <= GIFT_DAILY_LIMIT; i++) {
      const res = giveGiftInSave(cur, 'log', 'g_coffee', { now: lateNight, rng: () => 0 });
      expect(res.ok).toBe(true);
      if (!res.ok || res.limited) throw new Error('should not be limited yet');
      expect(res.newlyRecorded).toBe(i === 1);
      expect(res.remainingToday).toBe(GIFT_DAILY_LIMIT - i);
      cur = res.save;
    }
    expect(cur.affection.log).toBe(25);
    expect(cur.inventory.g_coffee).toBe(2);
    expect(getDailyGiftRemaining(cur.giftLog, 'log', lateNight)).toBe(0);

    // 4회째 (같은 날): 선물 소모 없음, 호감도 변동 없음, limit 대사
    const fourth = giveGiftInSave(cur, 'log', 'g_coffee', { now: lateNight, rng: () => 0 });
    expect(fourth.ok).toBe(true);
    if (!fourth.ok) throw new Error('expected ok');
    expect(fourth.limited).toBe(true);
    expect(fourth.delta).toBe(0);
    expect(fourth.save.inventory.g_coffee).toBe(2);
    expect(fourth.save.affection.log).toBe(25);
    expect(fourth.line).toContain('충분');

    // 다른 동료(크랙)는 같은 날에도 아직 3회 남음
    expect(getDailyGiftRemaining(cur.giftLog, 'crack', lateNight)).toBe(3);
    const crackRes = giveGiftInSave(cur, 'crack', 'g_energy', { now: lateNight, rng: () => 0 });
    expect(crackRes.ok).toBe(true);
    if (!crackRes.ok || crackRes.limited || crackRes.refused)
      throw new Error('crack should not be limited');
    expect(crackRes.tier).toBe('love');
    expect(crackRes.affectionAfter).toBe(20);
    cur = crackRes.save;

    // 기기 자정 이후: 로그 남은 횟수 3으로 초기화, 수첩 기록(g_coffee)은 유지
    expect(getDailyGiftRemaining(cur.giftLog, 'log', nextMidnight)).toBe(3);
    const afterMidnight = giveGiftInSave(cur, 'log', 'g_coffee', {
      now: nextMidnight,
      rng: () => 0,
    });
    expect(afterMidnight.ok).toBe(true);
    if (!afterMidnight.ok || afterMidnight.limited) throw new Error('should reset after midnight');
    expect(afterMidnight.remainingToday).toBe(2);
    expect(afterMidnight.newlyRecorded).toBe(false);
    expect(afterMidnight.affectionAfter).toBe(30);
    expect(getKnownGiftReaction(afterMidnight.save.giftLog, 'log', 'g_coffee')).toBe('like');
    expect(getKnownGiftReaction(afterMidnight.save.giftLog, 'log', 'g_plush')).toBeNull();
  });

  it('선물 수첩 진행도(0/14 -> 14/14 완성)와 구버전 세이브 giftLog 마이그레이션을 정상 처리한다', () => {
    // 구버전 세이브(giftLog 누락) -> {}
    const migratedEmpty = migrateSaveData({ version: 2 });
    expect(migratedEmpty.giftLog).toEqual({});

    // 잘못된 값 정제
    const migratedDirty = migrateSaveData({
      version: 2,
      giftLog: {
        log: { day: 'bad-date', count: -3, tried: ['g_coffee', 'g_coffee', 123] },
        unknownNpc: { day: '2026-12-20', count: 1, tried: ['g_coffee'] },
      },
    });
    expect(migratedDirty.giftLog).toEqual({
      log: { day: '', count: 0, tried: ['g_coffee'] },
    });

    // 16종 모두 기록 시 complete = true
    const fullSave = makeTestSave({
      giftLog: {
        tilt: {
          day: '2026-12-20',
          count: 3,
          tried: SHOP_GIFTS.map((g) => g.id),
        },
      },
      marriage: {
        tilt: { at: '2026-12-20T10:00:00.000Z' },
      },
    });
    const prog = getGiftNotebookProgress(fullSave.giftLog, 'tilt', fullSave.marriage);
    expect(prog.discovered).toBe(16);
    expect(prog.total).toBe(16);
    expect(prog.complete).toBe(true);
  });

  it('수제 도시락(g_lunchbox)은 4명 모두 아주 좋아함(+10)과 전용 대사를 반환한다', () => {
    const day = new Date(2026, 11, 20, 12, 0, 0);
    for (const comp of ['log', 'crack', 'cache', 'tilt'] as const) {
      const save = makeTestSave({
        affection: { [comp]: 20 },
        inventory: { healPack: 0, [LUNCHBOX_ITEM_ID]: 1 },
      });
      const res = giveGiftInSave(save, comp, LUNCHBOX_ITEM_ID, { now: day });
      expect(res.ok).toBe(true);
      if (!res.ok || res.limited || res.refused) throw new Error('expected lunchbox love');
      expect(res.tier).toBe('love');
      expect(res.delta).toBe(10);
      expect(res.affectionAfter).toBe(30);
      expect(res.line.length).toBeGreaterThan(5);
    }
  });

  it('결혼반지 구매 조건(합류 동료 중 1명 이상 호감도 100), 거절(미소모), 1회 제한(하루 제한 무관), 웨딩 해금을 검증한다', () => {
    // 합류 동료 중 100이 없으면 잠김 (미합류 동료가 100이어도 잠김)
    expect(
      isRingPurchaseUnlocked(
        makeTestSave({ party: { joined: ['log'], featuredCompanion: 'log' }, affection: { log: 99, crack: 100 } }),
      ),
    ).toBe(false);
    expect(
      isRingPurchaseUnlocked(
        makeTestSave({ party: { joined: ['log'], featuredCompanion: 'log' }, affection: { log: 100 } }),
      ),
    ).toBe(true);

    const day = new Date(2026, 11, 20, 15, 0, 0);
    const todayKey = getLocalDayKey(day);

    // 호감도 100 미만 동료에게 반지 주기 -> ringRefuse 거절, 반지·하루 횟수 미소모
    const lowAffSave = makeTestSave({
      affection: { log: 100, crack: 80 },
      inventory: { healPack: 0, [RING_ITEM_ID]: 2 },
      giftLog: { log: { day: todayKey, count: 3, tried: ['g_coffee'] } },
    });
    const refused = giveGiftInSave(lowAffSave, 'crack', RING_ITEM_ID, { now: day });
    expect(refused.ok).toBe(true);
    if (!refused.ok) throw new Error('expected refusal outcome');
    expect(refused.refused).toBe(true);
    expect(refused.line).toContain('친해지고');
    expect(refused.save.inventory[RING_ITEM_ID]).toBe(2);
    expect(getDailyGiftRemaining(refused.save.giftLog, 'crack', day)).toBe(3);

    // 호감도 100 동료(하루 3회 이미 소진)에게 반지 주기 -> 하루 제한 무관 성공, marriage 저장 & 웨딩 해금
    const married = giveGiftInSave(lowAffSave, 'log', RING_ITEM_ID, {
      now: day,
      nowIso: '2026-12-20T06:00:00.000Z',
    });
    expect(married.ok).toBe(true);
    if (!married.ok || !married.married) throw new Error('expected married outcome');
    expect(married.weddingScriptId).toBe('wedding_log');
    expect(married.save.inventory[RING_ITEM_ID]).toBe(1);
    expect(isCompanionMarried(married.save.marriage, 'log')).toBe(true);
    expect(married.save.marriage.log?.at).toBe('2026-12-20T06:00:00.000Z');
    // 하루 선물 횟수는 변하지 않음(3 유지)
    expect(married.save.giftLog.log?.count).toBe(3);
    // 웨딩 일러스트 선택 가능 해금
    expect(canSelectHomeIllustration('log', 100, 'wedding', false, false)).toBe(false);
    expect(canSelectHomeIllustration('log', 100, 'wedding', false, true)).toBe(true);

    // 이미 결혼한 동료에게는 다시 못 줌 (반지 미소모)
    const repeat = giveGiftInSave(married.save, 'log', RING_ITEM_ID, { now: day });
    expect(repeat.ok).toBe(false);
    if (repeat.ok) throw new Error('expected already_married error');
    expect(repeat.reason).toBe('already_married');
    expect(repeat.save.inventory[RING_ITEM_ID]).toBe(1);

    // 마이그레이션 시 marriage 및 homeIllust 'wedding' 보존
    const migrated = migrateSaveData({
      ...married.save,
      homeIllust: { log: 'wedding' },
    });
    expect(migrated.marriage.log?.at).toBe('2026-12-20T06:00:00.000Z');
    expect(migrated.homeIllust.log).toBe('wedding');
  });
});
