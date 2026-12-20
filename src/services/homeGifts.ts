import giftsJson from '@data/home/gifts.json';
import type { CompanionId } from '@/shared/game-interface';
import {
  normalizeGiftLog,
  normalizeInventory,
  normalizeInventoryCount,
  type CompanionGiftLog,
  type SaveData,
  type SaveGiftLog,
} from './save';
import { getShopIconUrl, SHOP_GIFTS } from './shopCatalog';

export type GiftReactionTier = 'love' | 'like' | 'neutral' | 'dislike';

interface CompanionGiftLinesJson {
  love: Record<string, string>;
  like: string[];
  neutral: string[];
  dislike: Record<string, string>;
  limit: string[];
}

interface RawHomeGiftsJson {
  version: string;
  deltas: Record<GiftReactionTier, number>;
  dailyLimit: number;
  reactions: Record<CompanionId, Record<string, GiftReactionTier>>;
  lines: Record<CompanionId, CompanionGiftLinesJson>;
}

const rawGifts = giftsJson as RawHomeGiftsJson;

export const GIFT_DAILY_LIMIT = rawGifts.dailyLimit;
export const GIFT_REACTION_DELTAS: Readonly<Record<GiftReactionTier, number>> = rawGifts.deltas;

/** 기기 로컬 자정 기준 YYYY-MM-DD 날짜 문자열을 반환합니다. */
export function getLocalDayKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCompanionGiftLog(
  giftLog: SaveGiftLog | undefined,
  companionId: CompanionId,
): CompanionGiftLog {
  const entry = giftLog?.[companionId];
  return {
    day: entry?.day ?? '',
    count: entry?.count ?? 0,
    tried: entry?.tried ? [...entry.tried] : [],
  };
}

export function getDailyGiftUsed(
  giftLog: SaveGiftLog | undefined,
  companionId: CompanionId,
  now: Date = new Date(),
): number {
  const entry = giftLog?.[companionId];
  if (!entry) return 0;
  const today = getLocalDayKey(now);
  if (entry.day !== today) return 0;
  return Math.max(0, Math.floor(entry.count));
}

export function getDailyGiftRemaining(
  giftLog: SaveGiftLog | undefined,
  companionId: CompanionId,
  now: Date = new Date(),
): number {
  const used = getDailyGiftUsed(giftLog, companionId, now);
  return Math.max(0, GIFT_DAILY_LIMIT - used);
}

/**
 * 플레이어가 해당 동료에게 실제로 줘 본 선물에 한해서만 반응 단계를 반환합니다.
 * 아직 줘 보지 않은 선물은 반드시 null을 반환해 수첩·선물 시트에 힌트가 새지 않게 합니다.
 */
export function getKnownGiftReaction(
  giftLog: SaveGiftLog | undefined,
  companionId: CompanionId,
  giftId: string,
): GiftReactionTier | null {
  const tried = giftLog?.[companionId]?.tried;
  if (!tried || !tried.includes(giftId)) {
    return null;
  }
  return rawGifts.reactions[companionId]?.[giftId] ?? 'neutral';
}

export function getGiftStampUrl(tier: GiftReactionTier): string {
  return getShopIconUrl(`stamp_${tier}.png`);
}

function pickRandomLine(lines: readonly string[], rng: () => number): string {
  if (lines.length === 0) return '…';
  const idx = Math.min(lines.length - 1, Math.max(0, Math.floor(rng() * lines.length)));
  return lines[idx] ?? lines[0]!;
}

export function pickGiftReactionLine(
  companionId: CompanionId,
  kind: GiftReactionTier | 'limit',
  giftId?: string,
  rng: () => number = Math.random,
): string {
  const compLines = rawGifts.lines[companionId];
  if (!compLines) return '…';

  if (kind === 'limit') {
    return pickRandomLine(compLines.limit, rng);
  }
  if (kind === 'love') {
    if (giftId && compLines.love[giftId]) {
      return compLines.love[giftId]!;
    }
    const fallbackValues = Object.values(compLines.love);
    return pickRandomLine(fallbackValues.length > 0 ? fallbackValues : compLines.like, rng);
  }
  if (kind === 'dislike') {
    if (giftId && compLines.dislike[giftId]) {
      return compLines.dislike[giftId]!;
    }
    const fallbackValues = Object.values(compLines.dislike);
    return pickRandomLine(fallbackValues.length > 0 ? fallbackValues : compLines.neutral, rng);
  }
  if (kind === 'like') {
    return pickRandomLine(compLines.like, rng);
  }
  return pickRandomLine(compLines.neutral, rng);
}

export interface NotebookProgress {
  discovered: number;
  total: number;
  complete: boolean;
  triedIds: readonly string[];
}

export function getGiftNotebookProgress(
  giftLog: SaveGiftLog | undefined,
  companionId: CompanionId,
): NotebookProgress {
  const validGiftIds = new Set(SHOP_GIFTS.map((g) => g.id));
  const rawTried = giftLog?.[companionId]?.tried ?? [];
  const triedIds = Array.from(new Set(rawTried.filter((id) => validGiftIds.has(id))));
  const total = SHOP_GIFTS.length;
  return {
    discovered: triedIds.length,
    total,
    complete: triedIds.length >= total,
    triedIds,
  };
}

export interface GiveGiftOptions {
  now?: Date;
  nowIso?: string;
  rng?: () => number;
}

export type GiveGiftOutcome =
  | {
      ok: false;
      reason: 'not_owned' | 'unknown_gift';
      save: SaveData;
    }
  | {
      ok: true;
      limited: true;
      save: SaveData;
      companionId: CompanionId;
      giftId: string;
      line: string;
      delta: 0;
      affectionBefore: number;
      affectionAfter: number;
      remainingToday: 0;
      newlyRecorded: false;
    }
  | {
      ok: true;
      limited: false;
      save: SaveData;
      companionId: CompanionId;
      giftId: string;
      tier: GiftReactionTier;
      delta: number;
      line: string;
      affectionBefore: number;
      affectionAfter: number;
      remainingToday: number;
      newlyRecorded: boolean;
    };

/**
 * 홈에서 대표 동료에게 선물을 1개 건네고 세이브를 갱신합니다.
 * - 하루 제한(동료당 기기 자정 기준 3회) 초과 시: 선물 미소모, 호감도 변동 없음, limit 대사 반환.
 * - 제한 이내 시: 보유량 -1, 호감도 0~100 클램프 반영, giftLog(day/count/tried) 기록.
 */
export function giveGiftInSave(
  save: SaveData,
  companionId: CompanionId,
  giftId: string,
  options?: GiveGiftOptions,
): GiveGiftOutcome {
  const knownGift = SHOP_GIFTS.some((item) => item.id === giftId);
  if (!knownGift) {
    return { ok: false, reason: 'unknown_gift', save };
  }

  const owned = normalizeInventoryCount(save.inventory?.[giftId]);
  if (owned <= 0) {
    return { ok: false, reason: 'not_owned', save };
  }

  const now = options?.now ?? new Date();
  const nowIso = options?.nowIso ?? now.toISOString();
  const rng = options?.rng ?? Math.random;
  const today = getLocalDayKey(now);

  const normalizedLog = normalizeGiftLog(save.giftLog);
  const prevEntry = normalizedLog[companionId];
  const usedToday = prevEntry && prevEntry.day === today ? prevEntry.count : 0;
  const affectionBefore = Math.max(0, Math.min(100, Math.floor(save.affection[companionId] ?? 0)));

  // 하루 제한 초과: 선물 소모 없음, 호감도 변화 없음, limit 대사만 출력
  if (usedToday >= GIFT_DAILY_LIMIT) {
    return {
      ok: true,
      limited: true,
      save,
      companionId,
      giftId,
      line: pickGiftReactionLine(companionId, 'limit', undefined, rng),
      delta: 0,
      affectionBefore,
      affectionAfter: affectionBefore,
      remainingToday: 0,
      newlyRecorded: false,
    };
  }

  const tier: GiftReactionTier = rawGifts.reactions[companionId]?.[giftId] ?? 'neutral';
  const delta = GIFT_REACTION_DELTAS[tier] ?? 0;
  const affectionAfter = Math.max(0, Math.min(100, affectionBefore + delta));

  const prevTried = prevEntry?.tried ?? [];
  const newlyRecorded = !prevTried.includes(giftId);
  const nextTried = newlyRecorded ? [...prevTried, giftId] : prevTried;
  const nextCount = usedToday + 1;
  const remainingToday = Math.max(0, GIFT_DAILY_LIMIT - nextCount);

  const nextInventory = normalizeInventory(save.inventory);
  nextInventory[giftId] = owned - 1;

  const nextSave: SaveData = {
    ...save,
    affection: {
      ...save.affection,
      [companionId]: affectionAfter,
    },
    inventory: nextInventory,
    giftLog: {
      ...normalizedLog,
      [companionId]: {
        day: today,
        count: nextCount,
        tried: nextTried,
      },
    },
    updatedAt: nowIso,
  };

  return {
    ok: true,
    limited: false,
    save: nextSave,
    companionId,
    giftId,
    tier,
    delta,
    line: pickGiftReactionLine(companionId, tier, giftId, rng),
    affectionBefore,
    affectionAfter,
    remainingToday,
    newlyRecorded,
  };
}
