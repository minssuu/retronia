import giftsJson from '@data/home/gifts.json';
import type { CompanionId } from '@/shared/game-interface';
import {
  normalizeGiftLog,
  normalizeInventory,
  normalizeInventoryCount,
  normalizeMarriage,
  type CompanionGiftLog,
  type SaveData,
  type SaveGiftLog,
  type SaveMarriage,
} from './save';
import {
  getShopIconUrl,
  RING_ITEM_ID,
  RING_REQUIRED_AFFECTION,
  SHOP_GIFTS,
} from './shopCatalog';

export type GiftReactionTier = 'love' | 'like' | 'neutral' | 'dislike';

interface CompanionGiftLinesJson {
  love: Record<string, string>;
  like: string[];
  neutral: string[];
  dislike: Record<string, string>;
  limit: string[];
  ringRefuse?: string;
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

export function isCompanionMarried(
  marriage: SaveMarriage | undefined,
  companionId: CompanionId,
): boolean {
  return Boolean(marriage?.[companionId]?.at);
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
 * 결혼반지(g_ring)는 별도로 결혼 도장(`isCompanionMarried`)으로 표시하므로 여기서는 null.
 */
export function getKnownGiftReaction(
  giftLog: SaveGiftLog | undefined,
  companionId: CompanionId,
  giftId: string,
): GiftReactionTier | null {
  if (giftId === RING_ITEM_ID) {
    return null;
  }
  const tried = giftLog?.[companionId]?.tried;
  if (!tried || !tried.includes(giftId)) {
    return null;
  }
  return rawGifts.reactions[companionId]?.[giftId] ?? 'neutral';
}

export function getGiftStampUrl(tier: GiftReactionTier): string {
  return getShopIconUrl(`stamp_${tier}.png`);
}

export function getRingRefuseLine(companionId: CompanionId): string {
  return rawGifts.lines[companionId]?.ringRefuse ?? '…아직은 조금 이른 것 같아.';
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
  marriage?: SaveMarriage,
): NotebookProgress {
  const validGiftIds = new Set(SHOP_GIFTS.map((g) => g.id));
  const rawTried = giftLog?.[companionId]?.tried ?? [];
  const merged = new Set(rawTried.filter((id) => validGiftIds.has(id)));
  if (isCompanionMarried(marriage, companionId) && validGiftIds.has(RING_ITEM_ID)) {
    merged.add(RING_ITEM_ID);
  }
  const triedIds = Array.from(merged);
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
      reason: 'not_owned' | 'unknown_gift' | 'already_married';
      save: SaveData;
    }
  | {
      ok: true;
      limited: true;
      refused?: false;
      married?: false;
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
      refused: true;
      married?: false;
      save: SaveData;
      companionId: CompanionId;
      giftId: string;
      line: string;
      delta: 0;
      affectionBefore: number;
      affectionAfter: number;
      remainingToday: number;
      newlyRecorded: false;
    }
  | {
      ok: true;
      limited: false;
      refused?: false;
      married: true;
      weddingScriptId: string;
      save: SaveData;
      companionId: CompanionId;
      giftId: string;
      tier: 'love';
      delta: 0;
      line: string;
      affectionBefore: number;
      affectionAfter: number;
      remainingToday: number;
      newlyRecorded: boolean;
    }
  | {
      ok: true;
      limited: false;
      refused?: false;
      married?: false;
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

export type RingGiveStatus = 'ready' | 'not_owned' | 'already_married' | 'affection_low';

export function checkRingGiveStatus(
  save: SaveData | null | undefined,
  companionId: CompanionId,
): RingGiveStatus {
  if (!save || normalizeInventoryCount(save.inventory?.[RING_ITEM_ID]) <= 0) {
    return 'not_owned';
  }
  if (isCompanionMarried(save.marriage, companionId)) {
    return 'already_married';
  }
  const aff = Math.max(0, Math.min(100, Math.floor(save.affection[companionId] ?? 0)));
  if (aff < RING_REQUIRED_AFFECTION) {
    return 'affection_low';
  }
  return 'ready';
}

/**
 * 홈에서 대표 동료에게 선물을 1개 건네고 세이브를 갱신합니다.
 * - 결혼반지(g_ring):
 *   - 이미 결혼한 동료: 거부(`already_married`, 미소모)
 *   - 호감도 100 미만: `ringRefuse` 대사로 거절(반지 미소모, 하루 횟수 미소모)
 *   - 호감도 100: 하루 제한 무관, 반지 -1, `marriage[id]={at}` 기록, 수첩 기록
 * - 일반 선물:
 *   - 하루 제한(동료당 기기 자정 기준 3회) 초과 시: 선물 미소모, 호감도 변동 없음, limit 대사 반환.
 *   - 제한 이내 시: 보유량 -1, 호감도 0~100 클램프 반영, giftLog(day/count/tried) 기록.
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
  const normalizedMarriage = normalizeMarriage(save.marriage);
  const prevEntry = normalizedLog[companionId];
  const usedToday = prevEntry && prevEntry.day === today ? prevEntry.count : 0;
  const remainingToday = Math.max(0, GIFT_DAILY_LIMIT - usedToday);
  const affectionBefore = Math.max(0, Math.min(100, Math.floor(save.affection[companionId] ?? 0)));

  // 결혼반지 전용 규칙
  if (giftId === RING_ITEM_ID) {
    if (isCompanionMarried(normalizedMarriage, companionId)) {
      return { ok: false, reason: 'already_married', save };
    }
    if (affectionBefore < RING_REQUIRED_AFFECTION) {
      return {
        ok: true,
        limited: false,
        refused: true,
        save,
        companionId,
        giftId,
        line: getRingRefuseLine(companionId),
        delta: 0,
        affectionBefore,
        affectionAfter: affectionBefore,
        remainingToday,
        newlyRecorded: false,
      };
    }

    const prevTried = prevEntry?.tried ?? [];
    const newlyRecorded = !prevTried.includes(RING_ITEM_ID);
    const nextTried = newlyRecorded ? [...prevTried, RING_ITEM_ID] : prevTried;
    const nextInventory = normalizeInventory(save.inventory);
    nextInventory[RING_ITEM_ID] = owned - 1;

    // 하루 제한(count)은 건드리지 않고 기존 day/count를 보존한다.
    const nextSave: SaveData = {
      ...save,
      inventory: nextInventory,
      giftLog: {
        ...normalizedLog,
        [companionId]: {
          day: prevEntry?.day ?? '',
          count: prevEntry?.count ?? 0,
          tried: nextTried,
        },
      },
      marriage: {
        ...normalizedMarriage,
        [companionId]: { at: nowIso },
      },
      updatedAt: nowIso,
    };

    return {
      ok: true,
      limited: false,
      married: true,
      weddingScriptId: `wedding_${companionId}`,
      save: nextSave,
      companionId,
      giftId,
      tier: 'love',
      delta: 0,
      line: '…평생 함께하자.',
      affectionBefore,
      affectionAfter: affectionBefore,
      remainingToday,
      newlyRecorded,
    };
  }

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
  const nextRemainingToday = Math.max(0, GIFT_DAILY_LIMIT - nextCount);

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
    remainingToday: nextRemainingToday,
    newlyRecorded,
  };
}
