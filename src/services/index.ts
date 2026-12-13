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
  BATTLE_PAD_RATIO,
  BATTLE_STAGE_RATIO,
  calculateStageMetrics,
  DEFAULT_VIRTUAL_HEIGHT,
  MAX_GAME_DPR,
  type StageMetrics,
} from './viewport';
