import { useCallback, useEffect, useState } from 'react';
import type { CreateGame, StageResult } from '@/shared/game-interface';
import {
  applyStageResultToSave,
  authService,
  exitFullscreenIfActive,
  parseRecoveryFromHash,
  saveService,
  setFullscreenPreference,
  type ApplyStageResultOutcome,
  type AuthService,
  type AuthSession,
  type RecoveryTokens,
  type SaveData,
  type SaveService,
  type SaveSyncState,
  type StageRewardBase,
} from '@/services';
import { OrientationGuard, ToastProvider } from '@/ui/components';
import { useHashRouter } from './router';
import { LoginScreen } from './screens/LoginScreen';
import { ResetPasswordScreen } from './screens/ResetPasswordScreen';
import { PrologueScreen } from './screens/PrologueScreen';
import { HomeScreen, StoryMapScreen, WardrobeScreen } from './screens/PlaceholderScreens';
import { BattleScreen } from './screens/BattleScreen';
import { DevPreviewScreen } from './screens/DevPreviewScreen';

export interface AppProps {
  service?: AuthService;
  saves?: SaveService;
  isDev?: boolean;
  createGameFn?: CreateGame;
}

export function App({
  service = authService,
  saves = saveService,
  isDev = import.meta.env.DEV,
  createGameFn,
}: AppProps) {
  const [recoveryTokens, setRecoveryTokens] = useState<RecoveryTokens | null>(() =>
    typeof window === 'undefined' ? null : parseRecoveryFromHash(window.location.hash),
  );
  const { route, navigate } = useHashRouter(isDev);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [saveData, setSaveData] = useState<SaveData | null>(() => saves.getCached());
  const [syncState, setSyncState] = useState<SaveSyncState>(() => saves.getSyncState());

  useEffect(() => {
    const unsubStatus = saves.subscribeStatus(setSyncState);
    const unsubData = saves.subscribeData(setSaveData);
    return () => {
      unsubStatus();
      unsubData();
    };
  }, [saves]);

  // 앱 부팅 시 세션 및 세이브 자동 복원 (새로고침 후 진행 유지)
  useEffect(() => {
    let mounted = true;
    void service.getSession().then(async (existing) => {
      if (!mounted || !existing) return;
      setSession(existing);
      const loaded = await saves.load(existing.user.id);
      if (!mounted) return;
      setSaveData(loaded);
      setFullscreenPreference(loaded.settings.fullscreen);
      if (route === '/login') {
        navigate(loaded.profile.prologueSeen ? '/home' : '/prologue');
      }
    });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, saves]);

  const handleAuthenticated = useCallback(
    async (nextSession: AuthSession, _isNewAccount: boolean) => {
      setSession(nextSession);
      const loaded = await saves.load(nextSession.user.id);
      setSaveData(loaded);
      setFullscreenPreference(loaded.settings.fullscreen);
      navigate(loaded.profile.prologueSeen ? '/home' : '/prologue');
    },
    [saves, navigate],
  );

  const handleUpdateRealName = useCallback(
    async (realName: string) => {
      if (!session) return;
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        profile: { ...cur.profile, realName },
      }));
    },
    [session, saves],
  );

  const handlePrologueComplete = useCallback(async () => {
    if (session) {
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        profile: { ...cur.profile, prologueSeen: true },
      }));
    }
    navigate('/battle');
  }, [session, saves, navigate]);

  const handleToggleFullscreen = useCallback(
    async (enabled: boolean) => {
      setFullscreenPreference(enabled);
      if (!session) return;
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        settings: { ...cur.settings, fullscreen: enabled },
      }));
    },
    [session, saves],
  );

  const handleStageResult = useCallback(
    (result: StageResult, stageBaseRewards: StageRewardBase): ApplyStageResultOutcome | void => {
      if (!session) return;
      const current = saves.getCached();
      const preview = current
        ? applyStageResultToSave(current, result, stageBaseRewards)
        : undefined;

      void saves.mutateAndSave(session.user.id, (cur) =>
        applyStageResultToSave(cur, result, stageBaseRewards).save,
      );

      return preview;
    },
    [session, saves],
  );

  const handleSignOut = useCallback(() => {
    void service.signOut();
    void exitFullscreenIfActive();
    saves.clearSession();
    setSession(null);
    setSaveData(null);
    navigate('/login');
  }, [service, saves, navigate]);

  const showSaveError =
    session !== null && (syncState.status === 'error' || syncState.status === 'retrying');

  return (
    <ToastProvider>
      <div className="rt-app-shell">
        {showSaveError && (
          <div className="rt-save-banner" role="status" data-testid="save-status-banner">
            <span className="rt-save-banner__text">
              {syncState.status === 'retrying'
                ? '자동저장 다시 시도 중…'
                : syncState.lastError || '자동저장 대기 중'}
            </span>
            <button
              type="button"
              className="rt-save-banner__retry"
              onClick={() => session && void saves.retryNow(session.user.id)}
            >
              재시도
            </button>
          </div>
        )}

        {route === '/login' && (
          <LoginScreen
            service={service}
            onAuthenticated={(sess, isNew) => {
              void handleAuthenticated(sess, isNew);
            }}
            onNavigate={navigate}
            isDev={isDev}
          />
        )}
        {route === '/reset-password' && (
          <ResetPasswordScreen
            service={service}
            recoveryTokens={recoveryTokens}
            onComplete={() => {
              setRecoveryTokens(null);
              navigate('/login');
            }}
            onNavigate={navigate}
          />
        )}
        {route === '/prologue' && (
          <PrologueScreen
            saveData={saveData}
            onSaveRealName={handleUpdateRealName}
            onComplete={handlePrologueComplete}
          />
        )}
        {route === '/home' && (
          <HomeScreen
            session={session}
            saveData={saveData}
            onNavigate={navigate}
            onUpdateRealName={handleUpdateRealName}
            onToggleFullscreen={handleToggleFullscreen}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/story' && (
          <StoryMapScreen
            session={session}
            saveData={saveData}
            onNavigate={navigate}
            onUpdateRealName={handleUpdateRealName}
            onToggleFullscreen={handleToggleFullscreen}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/battle' && (
          <BattleScreen
            saveData={saveData}
            onStageResult={handleStageResult}
            onNavigate={navigate}
            createGameFn={createGameFn}
          />
        )}
        {route === '/wardrobe' && (
          <WardrobeScreen
            session={session}
            saveData={saveData}
            onNavigate={navigate}
            onUpdateRealName={handleUpdateRealName}
            onToggleFullscreen={handleToggleFullscreen}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/dev/preview' && isDev && <DevPreviewScreen onNavigate={navigate} />}
      </div>
      <OrientationGuard />
    </ToastProvider>
  );
}
