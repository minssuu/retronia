import type { AvatarLoadout, CompanionId, StageResult } from '@/shared/game-interface';

export const SAVE_SCHEMA_VERSION = 1 as const;
export const GAME_SAVE_SLOT = 1 as const;
export const MAX_APPLIED_RESULT_IDS = 50;

export const DEFAULT_AVATAR_LOADOUT: AvatarLoadout = {
  hair: 'hair_bob_black',
  eyes: 'eyes_black',
  top: null,
  bottom: null,
  onepiece: 'onepiece_white',
  shoes: null,
  headAccessory: null,
  handProp: null,
};

export interface HomeFurniturePlacement {
  itemId: string;
  x: number;
  y: number;
  rotation: number;
}

export interface SaveData {
  version: 1;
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
  };
  story: {
    clearedStages: string[];
    seenEventIds: string[];
    appliedResultIds: string[];
    endings: string[];
  };
  party: {
    joined: CompanionId[];
    featuredCompanion: CompanionId | null;
  };
  affection: Partial<Record<CompanionId, number>>;
  skills: {
    ap: number;
    equipped: Record<string, string[]>;
    tree: Record<string, Record<string, number>>;
  };
  wallet: {
    currency: number;
  };
  inventory: Record<string, number>;
  wardrobe: {
    owned: string[];
    equipped: AvatarLoadout;
    presets: Array<{ name: string; loadout: AvatarLoadout }>;
  };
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
    skills: {
      ap: 0,
      equipped: {},
      tree: {},
    },
    wallet: {
      currency: 0,
    },
    inventory: {},
    wardrobe: {
      owned: ['hair_bob_black', 'eyes_black', 'onepiece_white'],
      equipped: { ...DEFAULT_AVATAR_LOADOUT },
      presets: [],
    },
    homes: {},
    updatedAt: nowIso,
  };
}

function uniqueStrings<T extends string>(items: T[]): T[] {
  return Array.from(new Set(items));
}

/**
 * 서버 또는 로컬에서 읽은 JSON을 최신 v1 SaveData 구조로 정규화합니다.
 */
export function migrateSaveData(raw: unknown): SaveData {
  const base = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<SaveData>;

  const equippedRaw = obj.wardrobe?.equipped;
  const equipped: AvatarLoadout = {
    hair: equippedRaw?.hair ?? base.wardrobe.equipped.hair,
    eyes: equippedRaw?.eyes ?? base.wardrobe.equipped.eyes,
    top: equippedRaw?.top ?? null,
    bottom: equippedRaw?.bottom ?? null,
    onepiece: equippedRaw?.onepiece ?? base.wardrobe.equipped.onepiece,
    shoes: equippedRaw?.shoes ?? null,
    headAccessory: equippedRaw?.headAccessory ?? null,
    handProp: equippedRaw?.handProp ?? null,
  };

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
    },
    party: {
      joined: Array.isArray(obj.party?.joined) ? uniqueStrings(obj.party.joined) : [],
      featuredCompanion: obj.party?.featuredCompanion ?? null,
    },
    affection: obj.affection && typeof obj.affection === 'object' ? { ...obj.affection } : {},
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
    inventory: obj.inventory && typeof obj.inventory === 'object' ? { ...obj.inventory } : {},
    wardrobe: {
      owned: Array.isArray(obj.wardrobe?.owned)
        ? uniqueStrings(obj.wardrobe.owned)
        : base.wardrobe.owned,
      equipped,
      presets: Array.isArray(obj.wardrobe?.presets) ? [...obj.wardrobe.presets] : [],
    },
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

  if (alreadyCleared) {
    // 재클리어: 기본 스테이지 보상(재화·AP·호감도·아이템) 제외, 처치 재화만 반영
    const baseCurrency = stageBaseRewards?.currency ?? 0;
    const killCurrency = Math.max(0, (rawRewards?.currency ?? 0) - baseCurrency);

    return {
      save: {
        ...save,
        story: {
          ...save.story,
          seenEventIds: nextSeenEventIds,
          appliedResultIds: nextAppliedResultIds,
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

  const nextInventory: Record<string, number> = { ...save.inventory };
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
        ap: save.skills.ap + gainAp,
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
