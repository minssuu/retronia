import { FakeAuthService, type AuthService } from './auth';
import { getPublicSupabaseEnv, type PublicSupabaseEnv } from './env';
import { LocalSaveBackend, SaveManager, type SaveService } from './save';
import { SupabaseAuthService } from './supabaseAuth';
import { SupabaseSaveBackend } from './supabaseSave';

export interface AppServices {
  mode: 'mock' | 'supabase';
  auth: AuthService;
  save: SaveService;
}

/**
 * 공개 환경변수(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)가 모두 있으면
 * 실제 Supabase REST 서비스를, 비어 있으면 모의 서비스를 자동 선택합니다.
 */
export function createAppServices(
  env: PublicSupabaseEnv = getPublicSupabaseEnv(),
  fetchFn?: typeof fetch,
): AppServices {
  if (env.isConfigured) {
    const auth = new SupabaseAuthService({
      url: env.url,
      anonKey: env.anonKey,
      fetchFn,
    });
    const save = new SaveManager(
      new SupabaseSaveBackend({
        url: env.url,
        anonKey: env.anonKey,
        auth,
        fetchFn,
      }),
    );
    return { mode: 'supabase', auth, save };
  }

  const auth = new FakeAuthService();
  const save = new SaveManager(new LocalSaveBackend());
  return { mode: 'mock', auth, save };
}

const defaultServices = createAppServices();

export const authService: AuthService = defaultServices.auth;
export const saveService: SaveService = defaultServices.save;

export {
  buildSmoothSvgPath,
  getAllStageMaps,
  getDefaultActiveZoneId,
  getStageMapByZoneId,
  getStageMapImageUrl,
  isZoneUnlocked,
  MAP_SVG_REF_SIZE,
  normalizeMapPoint,
  resolveStageMap,
  ZONE1_STAGE_MAP,
  ZONE2_STAGE_MAP,
  ZONE3_STAGE_MAP,
  ZONE4_STAGE_MAP,
  type ResolvedStageMap,
  type ResolvedStageMapNode,
  type ResolvedStageMapPath,
  type StageMapBaseNode,
  type StageMapDefinition,
  type StageMapNodeSpec,
  type StageMapPathSpec,
  type StageNodeVisualState,
  type StagePathVisualState,
} from './stageMap';
export {
  DEFAULT_APPEARANCE_ID,
  getAllAppearances,
  getAppearanceById,
  getAppearanceFaceUrl,
  getAppearanceStandingUrl,
  getLucidBody,
  getSelectableAppearances,
  isValidAppearanceId,
  normalizeAppearanceId,
  type AppearanceDefinition,
  type LucidBody,
} from './appearances';
export {
  FakeAuthService,
  MIN_PASSWORD_LENGTH,
  parseRecoveryFromHash,
  validateEmail,
  validatePassword,
  type AuthError,
  type AuthErrorCode,
  type AuthResult,
  type AuthService,
  type AuthSession,
  type AuthUser,
  type RecoveryTokens,
} from './auth';
export { getPublicSupabaseEnv, type PublicSupabaseEnv } from './env';
export {
  AFFECTION_CHECKPOINTS,
  HOME_ILLUST_STAGES,
  HOME_ILLUSTRATION_AVAILABILITY,
  TEST_OPEN_COMPANIONS,
  TEST_UNLOCK_ALL_ILLUST,
  canSelectHomeIllustration,
  getAffectionStage,
  getAffectionUnlockStatus,
  getCompanionIllustStageCards,
  getHomeIllustrationUrl,
  getNextAdventureStage,
  getStageRequiredAffection,
  getWeddingIllustrationUrl,
  hasHomeIllustration,
  isHomeIllustrationUnlocked,
  pickHomeLine,
  resolveSelectedHomeIllustStage,
  type AffectionUnlockStatus,
  type HomeIllustStage,
  type HomeIllustStageCard,
} from './homeLines';
export {
  exitFullscreenIfActive,
  getFullscreenPreference,
  isFullscreenSupported,
  isIosDevice,
  setFullscreenPreference,
  tryEnterFullscreen,
} from './fullscreen';
export {
  CENSORED_REAL_NAME,
  formatStoryLineText,
  REAL_NAME_MAX_LEN,
  REAL_NAME_MIN_LEN,
  replaceRealNameToken,
  validateRealName,
} from './profile';
export {
  applyStageResultToSave,
  buyHealPackInSave,
  buyShopItemInSave,
  consumeHealPackInSave,
  consumeInventoryItemInSave,
  BATTLE_ITEM_MAX_PER_BATTLE,
  SHIELD_CHIP_DURATION_MS,
  createDefaultSaveData,
  DEFAULT_AVATAR_LOADOUT,
  DEFAULT_BGM_VOLUME,
  DEFAULT_SFX_VOLUME,
  GAME_SAVE_SLOT,
  HEAL_PACK_COOLDOWN_MS,
  HEAL_PACK_ITEM_ID,
  HEAL_PACK_MAX_PER_BATTLE,
  HEAL_PACK_PRICE,
  HEAL_PACK_RATIO,
  LocalSaveBackend,
  MAX_APPLIED_RESULT_IDS,
  migrateSaveData,
  normalizeBgmVolume,
  normalizeGiftLog,
  normalizeInventory,
  normalizeInventoryCount,
  normalizeMarriage,
  normalizeSfxVolume,
  OVERCLOCK_AMPULE_ITEM_ID,
  SAVE_SCHEMA_VERSION,
  SaveBackendError,
  SaveManager,
  SHIELD_CHIP_ITEM_ID,
  type AppliedRewardsSummary,
  type ApplyStageResultOutcome,
  type CompanionGiftLog,
  type CompanionMarriageRecord,
  type HomeFurniturePlacement,
  type HomeIllustSelection,
  type SaveBackend,
  type SaveData,
  type SaveGiftLog,
  type SaveInventory,
  type SaveManagerOptions,
  type SaveMarriage,
  type SaveMutator,
  type SaveService,
  type SaveSyncState,
  type SaveSyncStatus,
  type StageRewardBase,
} from './save';
export {
  getShopGiftById,
  getShopIconUrl,
  getShopItemById,
  getShopSupplyById,
  isRingPurchaseUnlocked,
  LUNCHBOX_ITEM_ID,
  RING_ITEM_ID,
  RING_REQUIRED_AFFECTION,
  SHOP_ALL_ITEMS,
  SHOP_GIFT_BOT_LINES,
  SHOP_GIFT_GRID_SLOTS,
  SHOP_GIFT_MAX_BUY_QTY,
  SHOP_GIFTS,
  SHOP_SUPPLIES,
  type ShopCatalogChip,
  type ShopCatalogItem,
  type ShopGiftItem,
  type ShopSupplyId,
  type ShopSupplyItem,
} from './shopCatalog';
export {
  checkRingGiveStatus,
  getCompanionGiftLog,
  getDailyGiftRemaining,
  getDailyGiftUsed,
  getGiftNotebookProgress,
  getGiftStampUrl,
  getKnownGiftReaction,
  getLocalDayKey,
  getRingRefuseLine,
  GIFT_DAILY_LIMIT,
  GIFT_REACTION_DELTAS,
  giveGiftInSave,
  isCompanionMarried,
  pickGiftReactionLine,
  type GiftReactionTier,
  type GiveGiftOptions,
  type GiveGiftOutcome,
  type NotebookProgress,
  type RingGiveStatus,
} from './homeGifts';
export {
  DEFAULT_STAGE_ID,
  getAllStages,
  getNextStage,
  getPreviousStageId,
  getStageById,
  getStagesByChapter,
  getStageThumbnailUrl,
  isStageUnlocked,
  resolveStageCompanions,
  type RawStageJson,
  type StageDefinition,
} from './stages';
export {
  getPrologueScript,
  getSpeakerMeta,
  getSpeakerPortraitUrl,
  getSpeakerStandeeUrl,
  getStoryScript,
  getWeddingScript,
  type SpeakerDisplayMeta,
  type StoryEffect,
  type StoryExpression,
  type StoryInputKind,
  type StoryLine,
  type StoryScript,
  type StorySpeaker,
} from './story';
export { SupabaseAuthService, type SupabaseAuthConfig } from './supabaseAuth';
export { SupabaseSaveBackend, type SupabaseSaveConfig } from './supabaseSave';
export {
  BATTLE_PAD_RATIO,
  BATTLE_STAGE_RATIO,
  calculateStageMetrics,
  DEFAULT_VIRTUAL_HEIGHT,
  MAX_GAME_DPR,
  type StageMetrics,
} from './viewport';
