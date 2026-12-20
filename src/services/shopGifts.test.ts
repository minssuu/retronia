import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GIFT_DAILY_LIMIT,
  SHOP_GIFTS,
  SHOP_SUPPLIES,
  buyShopItemInSave,
  createDefaultSaveData,
  getDailyGiftRemaining,
  getGiftNotebookProgress,
  getKnownGiftReaction,
  getLocalDayKey,
  giveGiftInSave,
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
    expect(SHOP_GIFTS).toHaveLength(14);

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
    if (!loveRes.ok || loveRes.limited) throw new Error('expected gift reaction');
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
    if (!dislikeRes.ok || dislikeRes.limited) throw new Error('expected dislike reaction');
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
    if (!crackRes.ok || crackRes.limited) throw new Error('crack should not be limited');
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

    // 14종 모두 기록 시 complete = true
    const fullSave = makeTestSave({
      giftLog: {
        tilt: {
          day: '2026-12-20',
          count: 3,
          tried: SHOP_GIFTS.map((g) => g.id),
        },
      },
    });
    const prog = getGiftNotebookProgress(fullSave.giftLog, 'tilt');
    expect(prog.discovered).toBe(14);
    expect(prog.total).toBe(14);
    expect(prog.complete).toBe(true);
  });
});
