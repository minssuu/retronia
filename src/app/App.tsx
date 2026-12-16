import { useCallback, useEffect, useState } from 'react';
import type {
  CompanionId,
  CreateGame,
  GameEventMap,
  GameEventName,
  StageResult,
} from '@/shared/game-interface';
import {
  applyStageResultToSave,
  authService,
  canSelectHomeIllustration,
  createDefaultSaveData,
  DEFAULT_STAGE_ID,
  exitFullscreenIfActive,
  isStageUnlocked,
  normalizeAppearanceId,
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
import { ToastProvider } from '@/ui/components';
import { useHashRouter } from './router';
import { LoginScreen } from './screens/LoginScreen';
import { ResetPasswordScreen } from './screens/ResetPasswordScreen';
import { PrologueScreen } from './screens/PrologueScreen';
import { HomeScreen, StoryMapScreen } from './screens/PlaceholderScreens';
import { FieldMapScreen } from './screens/FieldMapScreen';
import { WardrobeScreen } from './screens/WardrobeScreen';
import { BattleScreen } from './screens/BattleScreen';
import { createPrototypeGame } from './prototypeGame';
import { createStage11Game } from './stage11Game';

/** 임시(2026-12-14): 전투 화면(4번 영역)은 이전 프로토타입 게임. 새 게임 모듈은 localStorage 'retronia.engine'='v2' 일 때만. */
function isNewEngine() {
  try {
    return localStorage.getItem('retronia.engine') === 'v2';
  } catch {
    return false;
  }
}
import { DevPreviewScreen } from './screens/DevPreviewScreen';

const createDevHudPreviewGame: CreateGame = (container) => {
  const listeners = new Map<GameEventName, Set<(event: unknown) => void>>();
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.appendChild(canvas);

  const emit = <K extends GameEventName>(name: K, payload: GameEventMap[K]) => {
    for (const fn of listeners.get(name) ?? []) fn(payload);
  };

  const drawScene = () => {
    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = rect.height;
    ctx.fillStyle = '#0d162c';
    ctx.fillRect(0, 0, w, h);
    const gy = Math.round(h * 0.8);
    ctx.fillStyle = '#243456';
    ctx.fillRect(0, gy, w, h - gy);
    ctx.fillStyle = '#63f7ff';
    ctx.fillRect(0, gy, w, 2);
    // Log & Lucid silhouettes
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(w * 0.24, gy - 54, 20, 54);
    ctx.fillStyle = '#3df2ff';
    ctx.fillRect(w * 0.36, gy - 54, 20, 54);
    ctx.fillStyle = '#ff5d7a';
    ctx.fillRect(w * 0.68, gy - 30, 26, 30);
    ctx.fillRect(w * 0.78, gy - 30, 26, 30);
  };

  queueMicrotask(() => {
    drawScene();
    emit('ready', { stageId: 'stage_1_1' });
    emit('hud', {
      lucid: { hp: 78, hpMax: 100 },
      companions: [{ id: 'log', hp: 100, hpMax: 100, onField: true }],
      cooldowns: {
        jump: { remainingMs: 0, totalMs: 0 },
        dash: { remainingMs: 0, totalMs: 1200 },
        attack: { remainingMs: 0, totalMs: 0 },
        skill1: { remainingMs: 2400, totalMs: 6000 },
        skill2: { remainingMs: 0, totalMs: 4000 },
        skill3: { remainingMs: 0, totalMs: 15000 },
        buff: { remainingMs: 11200, totalMs: 20000 },
      },
      disabledButtons: ['skill3'],
      lockedButtons: ['skill3'],
      buff: { remainingMs: 5600, totalMs: 8000 },
      sp: { value: 100, max: 100, ultimateReady: true },
      statusEffects: [
        { id: 'buff_power', kind: 'buff', remainingMs: 5600, totalMs: 8000 },
        { id: 'debuff_slow', kind: 'debuff', remainingMs: 2100, totalMs: 4000 },
      ],
      minimap: {
        length: 2600,
        lucidX: 980,
        view: { left: 780, right: 1220 },
        companionX: 930,
        enemies: [1120, 1180],
        markers: [
          { x: 800, kind: 'wave', cleared: true },
          { x: 1200, kind: 'wave', cleared: false },
          { x: 1560, kind: 'gate', cleared: false },
          { x: 2100, kind: 'wave', cleared: false },
          { x: 2540, kind: 'goal', cleared: false },
        ],
      },
      currencyGained: 24,
      activeCompanion: 'log',
      stageProgress: 0.38,
    });
  });

  return {
    start: () => drawScene(),
    pause: (reason) => emit('paused', { reason }),
    resume: () => emit('resumed', {}),
    resize: () => drawScene(),
    input: () => {},
    dialogueDone: () => {},
    destroy: () => {
      canvas.remove();
      listeners.clear();
    },
    on(name, handler) {
      const set = listeners.get(name) ?? new Set();
      set.add(handler as (event: unknown) => void);
      listeners.set(name, set);
      return () => set.delete(handler as (event: unknown) => void);
    },
  };
};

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
  const { route, stageId: routeStageId, navigate } = useHashRouter(isDev);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionRestored, setSessionRestored] = useState(false);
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
    void service
      .getSession()
      .then(async (existing) => {
        if (!mounted || !existing) return;
        setSession(existing);
        const loaded = await saves.load(existing.user.id);
        if (!mounted) return;
        setSaveData(loaded);
        setFullscreenPreference(loaded.settings.fullscreen);
        if (route === '/login') {
          navigate(loaded.profile.prologueSeen ? '/home' : '/prologue');
        }
      })
      .finally(() => {
        if (mounted) {
          setSessionRestored(true);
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

  const handleSelectAppearance = useCallback(
    async (rawAppearanceId: string) => {
      const appearanceId = normalizeAppearanceId(rawAppearanceId);
      if (!session) {
        setSaveData((cur) => ({
          ...(cur ?? createDefaultSaveData()),
          wardrobe: { appearanceId },
        }));
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        wardrobe: { appearanceId },
      }));
    },
    [session, saves],
  );

  const handleSelectFeaturedCompanion = useCallback(
    async (companionId: CompanionId) => {
      if (!session) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return {
            ...base,
            party: { ...base.party, featuredCompanion: companionId },
          };
        });
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        party: { ...cur.party, featuredCompanion: companionId },
      }));
    },
    [session, saves],
  );

  const handleSelectHomeIllust = useCallback(
    async (companionId: CompanionId, stage: number) => {
      if (!session) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          if (!canSelectHomeIllustration(companionId, base.affection[companionId], stage)) {
            return base;
          }
          return {
            ...base,
            homeIllust: { ...base.homeIllust, [companionId]: stage },
          };
        });
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => {
        if (!canSelectHomeIllustration(companionId, cur.affection[companionId], stage)) {
          return cur;
        }
        return {
          ...cur,
          homeIllust: { ...cur.homeIllust, [companionId]: stage },
        };
      });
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

  const handleSelectStage = useCallback(
    (nextStageId: string) => {
      const currentCleared =
        saves.getCached()?.story.clearedStages ?? saveData?.story.clearedStages ?? [];
      if (!isStageUnlocked(nextStageId, currentCleared)) {
        return;
      }
      navigate('/battle', { stageId: nextStageId });
    },
    [saves, saveData, navigate],
  );

  const requestedBattleStageId = routeStageId ?? DEFAULT_STAGE_ID;
  const clearedStages = saveData?.story.clearedStages ?? [];
  const isRequestedBattleUnlocked = isStageUnlocked(requestedBattleStageId, clearedStages);

  useEffect(() => {
    if (route !== '/battle') return;
    if (requestedBattleStageId === DEFAULT_STAGE_ID) return;
    if (!sessionRestored && saveData === null) return;
    if (!isRequestedBattleUnlocked) {
      navigate('/story');
    }
  }, [
    route,
    requestedBattleStageId,
    sessionRestored,
    saveData,
    isRequestedBattleUnlocked,
    navigate,
  ]);

  const canMountBattle =
    requestedBattleStageId === DEFAULT_STAGE_ID || isRequestedBattleUnlocked;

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
            onSelectStage={handleSelectStage}
            onSelectFeaturedCompanion={handleSelectFeaturedCompanion}
            onSelectHomeIllust={handleSelectHomeIllust}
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
            onSelectStage={handleSelectStage}
            onUpdateRealName={handleUpdateRealName}
            onToggleFullscreen={handleToggleFullscreen}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/field' && (
          <FieldMapScreen
            session={session}
            saveData={saveData}
            onNavigate={navigate}
            onSelectStage={handleSelectStage}
            onUpdateRealName={handleUpdateRealName}
            onToggleFullscreen={handleToggleFullscreen}
            onSignOut={handleSignOut}
            isDev={isDev}
          />
        )}
        {route === '/battle' && canMountBattle && (
          <BattleScreen
            stageId={requestedBattleStageId}
            saveData={saveData}
            onStageResult={handleStageResult}
            onNavigate={navigate}
            onSelectStage={handleSelectStage}
            createGameFn={
              createGameFn ??
              (isNewEngine()
                ? undefined
                : requestedBattleStageId === 'stage_1_1'
                  ? createStage11Game
                  : createPrototypeGame)
            }
          />
        )}
        {route === '/wardrobe' && (
          <WardrobeScreen
            saveData={saveData}
            onSelectAppearance={handleSelectAppearance}
            onNavigate={navigate}
          />
        )}
        {route === '/dev/preview' && isDev && <DevPreviewScreen onNavigate={navigate} />}
        {route === '/dev/battle-hud' && isDev && (
          <BattleScreen
            saveData={saveData}
            onNavigate={navigate}
            createGameFn={createDevHudPreviewGame}
          />
        )}
      </div>
    </ToastProvider>
  );
}
