export {
  authService,
  FakeAuthService,
  MIN_PASSWORD_LENGTH,
  validateEmail,
  validatePassword,
  type AuthError,
  type AuthErrorCode,
  type AuthResult,
  type AuthService,
  type AuthSession,
  type AuthUser,
} from './auth';
export { getPublicSupabaseEnv, type PublicSupabaseEnv } from './env';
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
  LocalProfileStore,
  profileStore,
  REAL_NAME_MAX_LEN,
  REAL_NAME_MIN_LEN,
  replaceRealNameToken,
  validateRealName,
  type ProfileStore,
  type UserProfile,
} from './profile';
export {
  getPrologueScript,
  getSpeakerMeta,
  getStoryScript,
  type SpeakerDisplayMeta,
  type StoryEffect,
  type StoryExpression,
  type StoryInputKind,
  type StoryLine,
  type StoryScript,
  type StorySpeaker,
} from './story';
export {
  BATTLE_PAD_RATIO,
  BATTLE_STAGE_RATIO,
  calculateStageMetrics,
  DEFAULT_VIRTUAL_HEIGHT,
  MAX_GAME_DPR,
  type StageMetrics,
} from './viewport';
