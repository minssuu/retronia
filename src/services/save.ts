import type { AvatarLoadout, CompanionId, StageResult } from '@/shared/game-interface';
import { DEFAULT_APPEARANCE_ID, normalizeAppearanceId } from './appearances';

export const SAVE_SCHEMA_VERSION = 2 as const;
export const GAME_SAVE_SLOT = 1 as const;
export const MAX_APPLIED_RESULT_IDS = 50;
export const DEFAULT_BGM_VOLUME = 40;
export const DEFAULT_SFX_VOLUME = 50;

export function normalizeBgmVolume(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_BGM_VOLUME;
  }
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function normalizeSfxVolume(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_SFX_VOLUME;
  }
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export const HEAL_PACK_ITEM_ID = 'healPack' as const;
export const SHIELD_CHIP_ITEM_ID = 'shieldChip' as const;
export const OVERCLOCK_AMPULE_ITEM_ID = 'overclockAmpule' as const;
export const HEAL_PACK_PRICE = 60;
export const HEAL_PACK_RATIO = 0.3;
export const HEAL_PACK_MAX_PER_BATTLE = 3;
export const HEAL_PACK_COOLDOWN_MS = 10_000;

export type SaveInventory = Record<string, number> & {
  healPack: number;
};

export interface CompanionGiftLog {
  /** 마지막으로 선물을 준 기기 로컬 날짜 (YYYY-MM-DD) */
  day: string;
  /** 해당 날짜에 호감도 변동을 일으킨 선물 횟수 */
  count: number;
  /** 이 동료에게 한 번 이상 줘 본 선물 ID 목록 (선물 수첩용) */
  tried: string[];
}

export type SaveGiftLog = Partial<Record<CompanionId, CompanionGiftLog>>;

export interface CompanionMarriageRecord {
  /** 결혼 이벤트 완료 시각 (ISO 8601) */
  at: string;
}

export type SaveMarriage = Partial<Record<CompanionId, CompanionMarriageRecord>>;

export type HomeIllustSelection = number | 'wedding';

export function normalizeInventoryCount(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return Math.floor(raw);
}

export function normalizeInventory(raw: unknown): SaveInventory {
  const result: SaveInventory = { healPack: 0 };
  if (!raw || typeof raw !== 'object') return result;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (key === HEAL_PACK_ITEM_ID) {
      result.healPack = normalizeInventoryCount(val);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      result[key] = Math.max(0, Math.floor(val));
    }
  }
  return result;
}

export function normalizeGiftLog(raw: unknown): SaveGiftLog {
  const result: SaveGiftLog = {};
  if (!raw || typeof raw !== 'object') return result;
  const allowed: readonly CompanionId[] = ['log', 'crack', 'cache', 'tilt'];
  for (const id of allowed) {
    const entry = (raw as Record<string, unknown>)[id];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const day = typeof obj.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.day) ? obj.day : '';
    const count =
      typeof obj.count === 'number' && Number.isFinite(obj.count) && obj.count > 0
        ? Math.floor(obj.count)
        : 0;
    const triedRaw = Array.isArray(obj.tried) ? obj.tried : [];
    const tried = Array.from(
      new Set(triedRaw.filter((item): item is string => typeof item === 'string' && item.length > 0)),
    );
    if (day || count > 0 || tried.length > 0) {
      result[id] = { day, count, tried };
    }
  }
  return result;
}

export function normalizeMarriage(raw: unknown): SaveMarriage {
  const result: SaveMarriage = {};
  if (!raw || typeof raw !== 'object') return result;
  const allowed: readonly CompanionId[] = ['log', 'crack', 'cache', 'tilt'];
  for (const id of allowed) {
    const entry = (raw as Record<string, unknown>)[id];
    if (!entry || typeof entry !== 'object') continue;
    const at = (entry as Record<string, unknown>).at;
    if (typeof at === 'string' && at.length > 0) {
      result[id] = { at };
    }
  }
  return result;
}

export function buyShopItemInSave(
  save: SaveData,
  itemId: string,
  unitPrice: number,
  quantity = 1,
  nowIso = new Date().toISOString(),
): { save: SaveData; ok: boolean } {
  if (!itemId || !Number.isFinite(unitPrice) || unitPrice < 0) {
    return { save, ok: false };
  }
  const safeQty = Math.floor(quantity);
  if (!Number.isFinite(safeQty) || safeQty < 1) {
    return { save, ok: false };
  }
  const totalCost = Math.floor(unitPrice) * safeQty;
  const currency = Math.max(0, Math.floor(save.wallet.currency));
  if (currency < totalCost) {
    return { save, ok: false };
  }
  const nextInventory = normalizeInventory(save.inventory);
  const currentOwned = normalizeInventoryCount(nextInventory[itemId]);
  nextInventory[itemId] = currentOwned + safeQty;
  return {
    ok: true,
    save: {
      ...save,
      wallet: {
        ...save.wallet,
        currency: currency - totalCost,
      },
      inventory: nextInventory,
      updatedAt: nowIso,
    },
  };
}

export function buyHealPackInSave(
  save: SaveData,
  nowIso = new Date().toISOString(),
): { save: SaveData; ok: boolean } {
  return buyShopItemInSave(save, HEAL_PACK_ITEM_ID, HEAL_PACK_PRICE, 1, nowIso);
}

export function consumeHealPackInSave(
  save: SaveData,
  nowIso = new Date().toISOString(),
): { save: SaveData; ok: boolean } {
  return consumeInventoryItemInSave(save, HEAL_PACK_ITEM_ID, nowIso);
}

/** 전투 보급품 1개 소모 (회복팩·방어 칩·오버클럭 앰플) */
export function consumeInventoryItemInSave(
  save: SaveData,
  itemId: string,
  nowIso = new Date().toISOString(),
): { save: SaveData; ok: boolean } {
  const currentOwned = normalizeInventoryCount(save.inventory?.[itemId]);
  if (currentOwned <= 0) {
    return { save, ok: false };
  }
  return {
    ok: true,
    save: {
      ...save,
      inventory: {
        ...normalizeInventory(save.inventory),
        [itemId]: currentOwned - 1,
      },
      updatedAt: nowIso,
    },
  };
}

/** 전투당 사용 제한 (상점 설명과 같음) */
export const BATTLE_ITEM_MAX_PER_BATTLE: Record<string, number> = {
  [HEAL_PACK_ITEM_ID]: 3,
  [SHIELD_CHIP_ITEM_ID]: 1,
  [OVERCLOCK_AMPULE_ITEM_ID]: 1,
};
export const SHIELD_CHIP_DURATION_MS = 6_000;

export const DEFAULT_AVATAR_LOADOUT: AvatarLoadout = {
  appearanceId: DEFAULT_APPEARANCE_ID,
};

export interface HomeFurniturePlacement {
  itemId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface SaveData {
  version: 2;
  profile: {
    realName: string | null;
    prologueSeen: boolean;
  };
  flags: {
    trueEndingUnlocked: boolean;
  };
  settings: {
    fullscreen: boolean;
    sound: boolean;
    bgmVolume: number;
    sfxVolume: number;
  };
  story: {
    clearedStages: string[];
    seenEventIds: string[];
    appliedResultIds: string[];
    endings: string[];
    /** 스테이지별 최고 별점(0~3). 별 3개 첫 달성 시 보너스 AP +1 */
    stars?: Record<string, number>;
  };
  party: {
    joined: CompanionId[];
    featuredCompanion: CompanionId | null;
  };
  affection: Partial<Record<CompanionId, number>>;
  homeIllust: Partial<Record<CompanionId, HomeIllustSelection>>;
  skills: {
    ap: number;
    equipped: Record<string, string[]>;
    tree: Record<string, Record<string, number>>;
  };
  wallet: {
    currency: number;
  };
  inventory: SaveInventory;
  /** 동료별 선물 하루 제한(기기 자정) 및 선물 수첩 기록 */
  giftLog: SaveGiftLog;
  /** 동료별 결혼 기록 (결혼반지 1회 제한 및 웨딩 일러스트 해금) */
  marriage: SaveMarriage;
  /** 루시드 외형(여자 lucid_01 / 남자 lucid_m1). 프롤로그와 설정에서 고른다. 옛 lucid_02~05는 여자로 표시 */
  wardrobe: AvatarLoadout;
  homes: Record<string, { furniture: HomeFurniturePlacement[] }>;
  updatedAt: string;
}

export interface StageRewardBase {
  currency: number;
  ap: number;
  affection?: Partial<Record<CompanionId, number>>;
  itemIds?: string[];
}

export interface AppliedRewardsSummary {
  currency: number;
  ap: number;
  affection: Partial<Record<CompanionId, number>>;
  itemIds: string[];
}

export interface ApplyStageResultOutcome {
  save: SaveData;
  applied: boolean;
  isFirstClear: boolean;
  appliedRewards: AppliedRewardsSummary;
  /** 이번 결과 반영 후 최고 별점 */
  bestStars?: number;
  /** 별 3개 첫 달성 보너스 AP (0 또는 1) */
  bonusAp?: number;
}

/** 별 3개 첫 달성 보너스 AP */
export const STAR3_BONUS_AP = 1;

function normalizeStars(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(3, Math.floor(v)));
  }
  return out;
}

function mergeStars(save: SaveData, result: StageResult) {
  const prevStars = save.story.stars ?? {};
  const prev = prevStars[result.stageId] ?? 0;
  const got = result.outcome === 'clear' && typeof result.stars === 'number' ? result.stars : 0;
  const best = Math.max(prev, got);
  const bonusAp = prev < 3 && best >= 3 ? STAR3_BONUS_AP : 0;
  const stars = best !== prev ? { ...prevStars, [result.stageId]: best } : save.story.stars;
  return { best, bonusAp, stars };
}

export function createDefaultSaveData(nowIso = new Date().toISOString()): SaveData {
  return {
    version: SAVE_SCHEMA_VERSION,
    profile: {
      realName: null,
      prologueSeen: false,
    },
    flags: {
      trueEndingUnlocked: false,
    },
    settings: {
      fullscreen: true,
      sound: true,
      bgmVolume: DEFAULT_BGM_VOLUME,
      sfxVolume: DEFAULT_SFX_VOLUME,
    },
    story: {
      clearedStages: [],
      seenEventIds: [],
      appliedResultIds: [],
      endings: [],
    },
    party: {
      joined: [],
      featuredCompanion: null,
    },
    affection: {},
    homeIllust: {},
    skills: {
      ap: 0,
      equipped: {},
      tree: {},
    },
    wallet: {
      currency: 0,
    },
    inventory: { healPack: 0 },
    giftLog: {},
    marriage: {},
    wardrobe: { ...DEFAULT_AVATAR_LOADOUT },
    homes: {},
    updatedAt: nowIso,
  };
}

function uniqueStrings<T extends string>(items: T[]): T[] {
  return Array.from(new Set(items));
}

function normalizeHomeIllust(raw: unknown): Partial<Record<CompanionId, HomeIllustSelection>> {
  if (!raw || typeof raw !== 'object') return {};
  const allowed: readonly CompanionId[] = ['log', 'crack', 'cache', 'tilt'];
  const result: Partial<Record<CompanionId, HomeIllustSelection>> = {};
  for (const id of allowed) {
    const val = (raw as Record<string, unknown>)[id];
    if (val === 'wedding') {
      result[id] = 'wedding';
    } else if (typeof val === 'number' && Number.isInteger(val) && val >= 1 && val <= 4) {
      result[id] = val;
    }
  }
  return result;
}

/**
 * 서버 또는 로컬에서 읽은 JSON을 최신 v2 SaveData 구조로 정규화합니다.
 * - v1 파츠 조합 세이브(owned/equipped/presets)나 목록에 없는 appearanceId는 기본 외형('lucid_01')으로 이전합니다.
 */
export function migrateSaveData(raw: unknown): SaveData {
  const base = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<SaveData> & {
    wardrobe?: { appearanceId?: unknown };
  };

  const appearanceId = normalizeAppearanceId(obj.wardrobe?.appearanceId);

  return {
    version: SAVE_SCHEMA_VERSION,
    profile: {
      realName: typeof obj.profile?.realName === 'string' ? obj.profile.realName : null,
      prologueSeen: Boolean(obj.profile?.prologueSeen),
    },
    flags: {
      trueEndingUnlocked: Boolean(obj.flags?.trueEndingUnlocked),
    },
    settings: {
      fullscreen:
        typeof obj.settings?.fullscreen === 'boolean'
          ? obj.settings.fullscreen
          : base.settings.fullscreen,
      sound: typeof obj.settings?.sound === 'boolean' ? obj.settings.sound : base.settings.sound,
      bgmVolume: normalizeBgmVolume(obj.settings?.bgmVolume),
      sfxVolume: normalizeSfxVolume(obj.settings?.sfxVolume),
    },
    story: {
      clearedStages: Array.isArray(obj.story?.clearedStages)
        ? uniqueStrings(obj.story.clearedStages)
        : [],
      seenEventIds: Array.isArray(obj.story?.seenEventIds)
        ? uniqueStrings(obj.story.seenEventIds)
        : [],
      appliedResultIds: Array.isArray(obj.story?.appliedResultIds)
        ? uniqueStrings(obj.story.appliedResultIds).slice(-MAX_APPLIED_RESULT_IDS)
        : [],
      endings: Array.isArray(obj.story?.endings) ? uniqueStrings(obj.story.endings) : [],
      ...(obj.story?.stars ? { stars: normalizeStars(obj.story.stars) } : {}),
    },
    party: {
      joined: Array.isArray(obj.party?.joined) ? uniqueStrings(obj.party.joined) : [],
      featuredCompanion: obj.party?.featuredCompanion ?? null,
    },
    affection: obj.affection && typeof obj.affection === 'object' ? { ...obj.affection } : {},
    homeIllust: normalizeHomeIllust(obj.homeIllust),
    skills: {
      ap: typeof obj.skills?.ap === 'number' && obj.skills.ap >= 0 ? Math.floor(obj.skills.ap) : 0,
      equipped:
        obj.skills?.equipped && typeof obj.skills.equipped === 'object'
          ? { ...obj.skills.equipped }
          : {},
      tree: obj.skills?.tree && typeof obj.skills.tree === 'object' ? { ...obj.skills.tree } : {},
    },
    wallet: {
      currency:
        typeof obj.wallet?.currency === 'number' && obj.wallet.currency >= 0
          ? Math.floor(obj.wallet.currency)
          : 0,
    },
    inventory: normalizeInventory(obj.inventory),
    giftLog: normalizeGiftLog(obj.giftLog),
    marriage: normalizeMarriage(obj.marriage),
    wardrobe: { appearanceId },
    homes: obj.homes && typeof obj.homes === 'object' ? { ...obj.homes } : {},
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : base.updatedAt,
  };
}

/**
 * 스테이지 결과 반영 규칙 (docs/04_stages/1-1/spec.md §5):
 * 1. resultId가 appliedResultIds에 있으면 무시.
 * 2. 이미 clearedStages에 있으면 기본 보상(stageBaseRewards)을 제외한 처치 재화만 반영.
 * 3. 첫 클리어면 전체 보상 + clearedStages 추가 + joinedCompanions 합침.
 * 4. seenEventIds 합침, appliedResultIds는 최근 50개 유지.
 */
export function applyStageResultToSave(
  save: SaveData,
  result: StageResult,
  stageBaseRewards?: StageRewardBase,
  nowIso = new Date().toISOString(),
): ApplyStageResultOutcome {
  const emptyRewards: AppliedRewardsSummary = {
    currency: 0,
    ap: 0,
    affection: {},
    itemIds: [],
  };

  if (save.story.appliedResultIds.includes(result.resultId)) {
    return {
      save,
      applied: false,
      isFirstClear: false,
      appliedRewards: emptyRewards,
    };
  }

  const nextAppliedResultIds = [...save.story.appliedResultIds, result.resultId].slice(
    -MAX_APPLIED_RESULT_IDS,
  );
  const nextSeenEventIds = uniqueStrings([...save.story.seenEventIds, ...result.seenEventIds]);

  if (result.outcome !== 'clear') {
    return {
      save: {
        ...save,
        story: {
          ...save.story,
          seenEventIds: nextSeenEventIds,
          appliedResultIds: nextAppliedResultIds,
        },
        updatedAt: nowIso,
      },
      applied: true,
      isFirstClear: false,
      appliedRewards: emptyRewards,
    };
  }

  const alreadyCleared = save.story.clearedStages.includes(result.stageId);
  const rawRewards = result.rewards;
  const starMerge = mergeStars(save, result);
  const starStory = starMerge.stars ? { stars: starMerge.stars } : {};

  if (alreadyCleared) {
    // 재클리어: 기본 스테이지 보상(재화·AP·호감도·아이템) 제외, 처치 재화만 반영
    const baseCurrency = stageBaseRewards?.currency ?? 0;
    const killCurrency = Math.max(0, (rawRewards?.currency ?? 0) - baseCurrency);

    return {
      save: {
        ...save,
        story: {
          ...save.story,
          ...starStory,
          seenEventIds: nextSeenEventIds,
          appliedResultIds: nextAppliedResultIds,
        },
        skills: {
          ...save.skills,
          ap: save.skills.ap + starMerge.bonusAp,
        },
        wallet: {
          ...save.wallet,
          currency: save.wallet.currency + killCurrency,
        },
        updatedAt: nowIso,
      },
      applied: true,
      isFirstClear: false,
      appliedRewards: {
        currency: killCurrency,
        ap: 0,
        affection: {},
        itemIds: [],
      },
      bestStars: starMerge.best,
      bonusAp: starMerge.bonusAp,
    };
  }

  // 첫 클리어: 전체 보상 + clearedStages + joinedCompanions 반영
  const gainCurrency = Math.max(0, rawRewards?.currency ?? 0);
  const gainAp = Math.max(0, rawRewards?.ap ?? 0);
  const gainAffection = rawRewards?.affection ?? {};
  const gainItems = rawRewards?.itemIds ?? [];

  const nextAffection: Partial<Record<CompanionId, number>> = { ...save.affection };
  for (const [compId, delta] of Object.entries(gainAffection) as Array<
    [CompanionId, number | undefined]
  >) {
    if (typeof delta === 'number' && delta !== 0) {
      const prevVal = nextAffection[compId] ?? 0;
      nextAffection[compId] = Math.max(0, Math.min(100, prevVal + delta));
    }
  }

  const nextInventory: SaveInventory = normalizeInventory(save.inventory);
  for (const itemId of gainItems) {
    nextInventory[itemId] = (nextInventory[itemId] ?? 0) + 1;
  }

  const nextJoined = uniqueStrings([...save.party.joined, ...result.joinedCompanions]);
  const nextFeatured = save.party.featuredCompanion ?? nextJoined[0] ?? null;

  return {
    save: {
      ...save,
      story: {
        ...save.story,
        ...starStory,
        clearedStages: uniqueStrings([...save.story.clearedStages, result.stageId]),
        seenEventIds: nextSeenEventIds,
        appliedResultIds: nextAppliedResultIds,
      },
      party: {
        joined: nextJoined,
        featuredCompanion: nextFeatured,
      },
      affection: nextAffection,
      skills: {
        ...save.skills,
        ap: save.skills.ap + gainAp + starMerge.bonusAp,
      },
      wallet: {
        ...save.wallet,
        currency: save.wallet.currency + gainCurrency,
      },
      inventory: nextInventory,
      updatedAt: nowIso,
    },
    applied: true,
    isFirstClear: true,
    appliedRewards: {
      currency: gainCurrency,
      ap: gainAp,
      affection: gainAffection,
      itemIds: gainItems,
    },
    bestStars: starMerge.best,
    bonusAp: starMerge.bonusAp,
  };
}

export class SaveBackendError extends Error {
  readonly status?: number;
  readonly retryable: boolean;

  constructor(message: string, options?: { status?: number; retryable?: boolean }) {
    super(message);
    this.name = 'SaveBackendError';
    this.status = options?.status;
    this.retryable = options?.retryable ?? true;
  }
}

export interface SaveBackend {
  readonly mode: 'mock' | 'supabase';
  fetchSave(userId: string): Promise<SaveData | null>;
  upsertSave(userId: string, data: SaveData): Promise<SaveData>;
}

export type SaveSyncStatus = 'idle' | 'saving' | 'saved' | 'retrying' | 'error';

export interface SaveSyncState {
  status: SaveSyncStatus;
  pendingCount: number;
  lastError: string | null;
  lastErrorStatus?: number;
  lastSavedAt: string | null;
}

export type SaveMutator = (current: SaveData) => SaveData;

export interface SaveService {
  readonly mode: 'mock' | 'supabase';
  load(userId: string): Promise<SaveData>;
  getCached(): SaveData | null;
  getSyncState(): SaveSyncState;
  mutateAndSave(userId: string, mutator: SaveMutator): Promise<SaveData>;
  retryNow(userId: string): Promise<boolean>;
  subscribeStatus(listener: (state: SaveSyncState) => void): () => void;
  subscribeData(listener: (data: SaveData | null) => void): () => void;
  clearSession(): void;
}

export interface SaveManagerOptions {
  baseRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  nowFn?: () => number;
}

/**
 * 자동저장 매니저:
 * - 다중 기기 충돌 처리(LWW): 저장 직전 서버 updatedAt을 확인해 서버가 더 최신이면 서버 데이터를 받아 pending mutator를 재적용한 뒤 저장
 * - 저장 실패 대기열 + 지수 백오프 재시도 + 브라우저 online 복귀 시 즉시 재시도
 */
export class SaveManager implements SaveService {
  readonly mode: 'mock' | 'supabase';
  private backend: SaveBackend;
  private baseRetryDelayMs: number;
  private maxRetryDelayMs: number;
  private nowFn: () => number;

  private cachedData: SaveData | null = null;
  private activeUserId: string | null = null;
  private lastSyncedUpdatedAtMs = 0;
  private pendingMutators: SaveMutator[] = [];
  private flushing = false;
  private retryAttempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private onlineListenerBound = false;

  private syncState: SaveSyncState = {
    status: 'idle',
    pendingCount: 0,
    lastError: null,
    lastSavedAt: null,
  };

  private statusListeners = new Set<(state: SaveSyncState) => void>();
  private dataListeners = new Set<(data: SaveData | null) => void>();

  constructor(backend: SaveBackend, options?: SaveManagerOptions) {
    this.backend = backend;
    this.mode = backend.mode;
    this.baseRetryDelayMs = options?.baseRetryDelayMs ?? 1000;
    this.maxRetryDelayMs = options?.maxRetryDelayMs ?? 30_000;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  private handleOnline = () => {
    if (this.activeUserId && this.pendingMutators.length > 0) {
      this.clearRetryTimer();
      this.retryAttempt = 0;
      void this.flush(this.activeUserId);
    }
  };

  private ensureOnlineListener(): void {
    if (this.onlineListenerBound || typeof window === 'undefined') return;
    window.addEventListener('online', this.handleOnline);
    this.onlineListenerBound = true;
  }

  private removeOnlineListener(): void {
    if (!this.onlineListenerBound || typeof window === 'undefined') return;
    window.removeEventListener('online', this.handleOnline);
    this.onlineListenerBound = false;
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private setSyncState(partial: Partial<SaveSyncState>): void {
    this.syncState = {
      ...this.syncState,
      ...partial,
      pendingCount: this.pendingMutators.length,
    };
    for (const listener of this.statusListeners) {
      listener(this.syncState);
    }
  }

  private setCachedData(data: SaveData | null): void {
    this.cachedData = data;
    for (const listener of this.dataListeners) {
      listener(data);
    }
  }

  private parseTimeMs(iso: string | null | undefined): number {
    if (!iso) return 0;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? 0 : ms;
  }

  async load(userId: string): Promise<SaveData> {
    this.activeUserId = userId;
    this.ensureOnlineListener();

    try {
      const existing = await this.backend.fetchSave(userId);
      if (existing) {
        const normalized = migrateSaveData(existing);
        this.lastSyncedUpdatedAtMs = this.parseTimeMs(normalized.updatedAt);
        this.setCachedData(normalized);
        this.setSyncState({
          status: 'saved',
          lastError: null,
          lastErrorStatus: undefined,
          lastSavedAt: normalized.updatedAt,
        });
        return normalized;
      }

      // 신규 계정: 기본 세이브 생성 후 1회 저장
      const initial = createDefaultSaveData(new Date(this.nowFn()).toISOString());
      this.setCachedData(initial);
      this.pendingMutators.push((d) => d);
      await this.flush(userId);
      return this.cachedData ?? initial;
    } catch (err) {
      // 불러오기 실패 시 기본 세이브로 진입하고 오류 상태 표시
      const fallback = this.cachedData ?? createDefaultSaveData(new Date(this.nowFn()).toISOString());
      const message =
        err instanceof Error ? err.message : '세이브를 불러오지 못했어요. 다시 시도해 주세요.';
      const status = err instanceof SaveBackendError ? err.status : undefined;
      this.setCachedData(fallback);
      this.setSyncState({
        status: 'error',
        lastError: message,
        lastErrorStatus: status,
      });
      return fallback;
    }
  }

  getCached(): SaveData | null {
    return this.cachedData;
  }

  getSyncState(): SaveSyncState {
    return this.syncState;
  }

  async mutateAndSave(userId: string, mutator: SaveMutator): Promise<SaveData> {
    this.activeUserId = userId;
    this.ensureOnlineListener();

    const base = this.cachedData ?? createDefaultSaveData(new Date(this.nowFn()).toISOString());
    const optimistic = mutator(base);
    const stamped: SaveData = {
      ...optimistic,
      updatedAt: new Date(
        Math.max(this.nowFn(), this.parseTimeMs(base.updatedAt) + 1),
      ).toISOString(),
    };

    this.setCachedData(stamped);
    this.pendingMutators.push(mutator);
    await this.flush(userId);
    return this.cachedData ?? stamped;
  }

  async retryNow(userId: string): Promise<boolean> {
    this.clearRetryTimer();
    this.retryAttempt = 0;
    return this.flush(userId);
  }

  private scheduleRetry(userId: string): void {
    this.clearRetryTimer();
    this.retryAttempt += 1;
    const delay = Math.min(
      this.maxRetryDelayMs,
      this.baseRetryDelayMs * Math.pow(2, this.retryAttempt - 1),
    );
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.activeUserId === userId && this.pendingMutators.length > 0) {
        void this.flush(userId);
      }
    }, delay);
  }

  private async flush(userId: string): Promise<boolean> {
    if (this.flushing || this.pendingMutators.length === 0) {
      return this.pendingMutators.length === 0;
    }

    this.flushing = true;
    const batchCount = this.pendingMutators.length;
    const batch = this.pendingMutators.slice(0, batchCount);
    this.setSyncState({
      status: this.retryAttempt > 0 ? 'retrying' : 'saving',
    });

    try {
      // LWW 충돌 검사: 저장 직전 서버 updatedAt 확인
      const serverSave = await this.backend.fetchSave(userId);
      const serverTimeMs = this.parseTimeMs(serverSave?.updatedAt);

      let toWrite: SaveData;
      if (serverSave && serverTimeMs > this.lastSyncedUpdatedAtMs) {
        // 서버가 내 마지막 동기화보다 최신 → 서버 데이터를 기준으로 pending mutator를 재적용
        let merged = migrateSaveData(serverSave);
        for (const mutate of batch) {
          merged = mutate(merged);
        }
        toWrite = {
          ...merged,
          updatedAt: new Date(Math.max(this.nowFn(), serverTimeMs + 1)).toISOString(),
        };
      } else {
        const current =
          this.cachedData ?? createDefaultSaveData(new Date(this.nowFn()).toISOString());
        toWrite = {
          ...current,
          updatedAt: new Date(
            Math.max(this.nowFn(), this.parseTimeMs(current.updatedAt), serverTimeMs + 1),
          ).toISOString(),
        };
      }

      const persisted = migrateSaveData(await this.backend.upsertSave(userId, toWrite));

      // 이번 배치에서 처리한 mutator 제거
      this.pendingMutators.splice(0, batchCount);
      this.lastSyncedUpdatedAtMs = this.parseTimeMs(persisted.updatedAt);
      this.retryAttempt = 0;
      this.clearRetryTimer();

      // 배치 전송 중 새로 추가된 mutator가 있으면 그 위에 반영
      let finalLocal = persisted;
      for (const extra of this.pendingMutators) {
        finalLocal = extra(finalLocal);
      }
      this.setCachedData(finalLocal);

      this.flushing = false;

      if (this.pendingMutators.length > 0) {
        return this.flush(userId);
      }

      this.setSyncState({
        status: 'saved',
        lastError: null,
        lastErrorStatus: undefined,
        lastSavedAt: persisted.updatedAt,
      });
      return true;
    } catch (err) {
      this.flushing = false;
      const message =
        err instanceof Error ? err.message : '자동저장에 실패했어요. 잠시 후 다시 시도해요.';
      const status = err instanceof SaveBackendError ? err.status : undefined;

      this.setSyncState({
        status: 'error',
        lastError: message,
        lastErrorStatus: status,
      });
      this.scheduleRetry(userId);
      return false;
    }
  }

  subscribeStatus(listener: (state: SaveSyncState) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.syncState);
    return () => this.statusListeners.delete(listener);
  }

  subscribeData(listener: (data: SaveData | null) => void): () => void {
    this.dataListeners.add(listener);
    listener(this.cachedData);
    return () => this.dataListeners.delete(listener);
  }

  clearSession(): void {
    this.clearRetryTimer();
    this.removeOnlineListener();
    this.activeUserId = null;
    this.pendingMutators = [];
    this.flushing = false;
    this.retryAttempt = 0;
    this.lastSyncedUpdatedAtMs = 0;
    this.setCachedData(null);
    this.setSyncState({
      status: 'idle',
      lastError: null,
      lastErrorStatus: undefined,
      lastSavedAt: null,
    });
  }
}

const MOCK_SAVE_PREFIX = 'retronia_mock_save_v1:';

/**
 * 환경변수 미설정 시 사용되는 로컬 모의 저장 백엔드(localStorage + 메모리 폴백).
 */
export class LocalSaveBackend implements SaveBackend {
  readonly mode = 'mock' as const;
  private memory = new Map<string, SaveData>();

  async fetchSave(userId: string): Promise<SaveData | null> {
    const inMem = this.memory.get(userId);
    if (inMem) return migrateSaveData(inMem);
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(`${MOCK_SAVE_PREFIX}${userId}`);
      if (!raw) return null;
      const parsed = migrateSaveData(JSON.parse(raw));
      this.memory.set(userId, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  async upsertSave(userId: string, data: SaveData): Promise<SaveData> {
    const normalized = migrateSaveData(data);
    this.memory.set(userId, normalized);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`${MOCK_SAVE_PREFIX}${userId}`, JSON.stringify(normalized));
      }
    } catch {
      // Ignore storage quota errors
    }
    return normalized;
  }

  clearUser(userId: string): void {
    this.memory.delete(userId);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`${MOCK_SAVE_PREFIX}${userId}`);
      }
    } catch {
      // ignore
    }
  }
}
