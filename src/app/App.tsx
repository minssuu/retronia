import { useCallback, useEffect, useRef, useState } from 'react';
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
  buyHealPackInSave,
  buyShopItemInSave,
  canSelectHomeIllustration,
  consumeHealPackInSave,
  consumeInventoryItemInSave,
  createDefaultSaveData,
  DEFAULT_BGM_VOLUME,
  DEFAULT_SFX_VOLUME,
  DEFAULT_STAGE_ID,
  exitFullscreenIfActive,
  getDefaultActiveZoneId,
  getShopItemById,
  giveGiftInSave,
  isCompanionMarried,
  isRingPurchaseUnlocked,
  isStageUnlocked,
  normalizeAppearanceId,
  normalizeBgmVolume,
  normalizeSfxVolume,
  parseRecoveryFromHash,
  RING_ITEM_ID,
  saveService,
  setFullscreenPreference,
  tryEnterFullscreen,
  type ApplyStageResultOutcome,
  type AuthService,
  type AuthSession,
  type GiveGiftOutcome,
  type HomeIllustSelection,
  type RecoveryTokens,
  type SaveData,
  type SaveService,
  type SaveSyncState,
  type StageRewardBase,
} from '@/services';
import { ToastProvider } from '@/ui/components';
import { calculateTotalAp, type SavedSkillTree } from '@/app/upgrade/skillTree';
import { usePcBattleMode } from '@/app/pcBattleMode';
import {
  BGM_CROSSFADE_MS,
  BgmPlayer,
  SfxSynth,
  getActiveFileSfxPlayer,
  playUiSfx,
  resolveBgmTrack,
  resolveLoginSuccessSfx,
  resolveTransitionSfx,
  setActiveUiSfxSynth,
  sharedSfxSynth,
  type BgmTrackId,
  type SfxId,
} from './audio';
import {
  GRID_CLOSE_MS,
  TransitionLayer,
  useTransitionNavigation,
  type RouteLocation,
} from './transitions';
import { LoginScreen } from './screens/LoginScreen';
import { ResetPasswordScreen } from './screens/ResetPasswordScreen';
import { SelectAppearanceContext } from './lucidAppearance';
import { PrologueScreen } from './screens/PrologueScreen';
import { HomeScreen } from './screens/PlaceholderScreens';
import { WorldScreen, type RestrictedBgmMode } from './screens/WorldScreen';
import type { WeddingBgmHandler, WeddingBgmPhase } from './wedding';
import { FieldMapScreen } from './screens/FieldMapScreen';
import { ShopScreen } from './screens/ShopScreen';
import { UpgradeScreen } from './screens/UpgradeScreen';
import { BattleScreen } from './screens/BattleScreen';
import { createPrototypeGame } from './prototypeGame';
import { createStage11Game } from './stage11Game';
import {
  createStage12Game,
  createStage13Game,
  createStage14Game,
  createStage15Game,
  createStage16Game,
} from './stage12Game';
import {
  createStage21Game,
  createStage22Game,
  createStage23Game,
  createStage24Game,
  createStage25Game,
} from './stage21Game';
import {
  createStage31Game,
  createStage32Game,
  createStage33Game,
  createStage35Game,
} from './stage31Game';
import {
  createStage41Game,
  createStage42Game,
  createStage43Game,
  createStage44Game,
  createStage45Game,
} from './stage41Game';
import {
  createStage51Game,
  createStage52Game,
  createStage53Game,
  createStage54Game,
  createStage55Game,
} from './stage51Game';

/** 임시(2026-12-14): 전투 화면(4번 영역)은 이전 프로토타입 게임. 새 게임 모듈은 localStorage 'retronia.engine'='v2' 일 때만. */
function isNewEngine() {
  try {
    return localStorage.getItem('retronia.engine') === 'v2';
  } catch {
    return false;
  }
}
import { DevPreviewScreen } from './screens/DevPreviewScreen';
import { Zone4DevPreviewScreen } from './screens/Zone4DevPreviewScreen';
import { PcBackdrop } from './PcBackdrop';

/** 웨딩 컷씬에서 홈 곡이 잦아드는 시간 / 공개와 함께 곡이 들어오는 시간 */
const WEDDING_BGM_OUT_MS = 1500;
const WEDDING_BGM_SKIP_IN_MS = 300;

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
      // 보스 체력 바 미리보기 (?boss=groggy 로 그로기 모양)
      boss: {
        name: '서리 기사',
        hp: 470,
        hpMax: 1200,
        phase: 2,
        phaseCount: 2,
        phaseAt: [0.5],
        groggy: typeof window !== 'undefined' && window.location.search.includes('boss=groggy'),
      },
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
  disableTransitions?: boolean;
  bgmPlayer?: BgmPlayer;
  sfxSynth?: SfxSynth;
}

export function App({
  service = authService,
  saves = saveService,
  isDev = import.meta.env.DEV,
  createGameFn,
  disableTransitions = false,
  bgmPlayer: externalBgmPlayer,
  sfxSynth: externalSfxSynth,
}: AppProps) {
  const [recoveryTokens, setRecoveryTokens] = useState<RecoveryTokens | null>(() =>
    typeof window === 'undefined' ? null : parseRecoveryFromHash(window.location.hash),
  );
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [sessionRestored, setSessionRestored] = useState(false);
  const [saveData, setSaveData] = useState<SaveData | null>(() => saves.getCached());
  const isGuestRef = useRef(isGuest);
  isGuestRef.current = isGuest;
  const saveDataRef = useRef(saveData);
  saveDataRef.current = saveData;
  const [syncState, setSyncState] = useState<SaveSyncState>(() => saves.getSyncState());
  const [activeFieldZoneId, setActiveFieldZoneId] = useState<string | null>(null);
  /** 마지막으로 들어간 전투 스테이지. 필드로 나오면 그 스테이지의 구역 지도를 연다. */
  const [lastBattleStageId, setLastBattleStageId] = useState<string | null>(null);
  const [bgmPreviewVolume, setBgmPreviewVolume] = useState<number | null>(null);
  const [sfxPreviewVolume, setSfxPreviewVolume] = useState<number | null>(null);
  const [currentBgmTrack, setCurrentBgmTrack] = useState<BgmTrackId | null>(null);
  const [worldBgmSuppressed, setWorldBgmSuppressed] = useState(false);
  const preRestrictedBgmRef = useRef<BgmTrackId | null>(null);
  const [weddingBgmPhase, setWeddingBgmPhase] = useState<Exclude<WeddingBgmPhase, 'prepare'>>('off');
  const clearedStages = saveData?.story.clearedStages ?? [];

  const ownedBgmRef = useRef<BgmPlayer | null>(null);
  if (!externalBgmPlayer && !ownedBgmRef.current) {
    ownedBgmRef.current = new BgmPlayer();
  }
  const bgm = externalBgmPlayer ?? ownedBgmRef.current!;
  const sfx = externalSfxSynth ?? sharedSfxSynth;

  const shellRef = useRef<HTMLDivElement | null>(null);
  const lastTransitionSfxKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setActiveUiSfxSynth(sfx);
    return () => {
      if (externalSfxSynth) {
        setActiveUiSfxSynth(sharedSfxSynth);
      }
    };
  }, [sfx, externalSfxSynth]);

  useEffect(() => {
    return () => {
      if (ownedBgmRef.current) {
        ownedBgmRef.current.destroy();
        ownedBgmRef.current = null;
      }
    };
  }, []);

  const transition = useTransitionNavigation({
    isDev,
    disableTransitions,
  });
  const { route, stageId: routeStageId, navigate } = transition;
  useEffect(() => {
    if (route === '/battle' && routeStageId) setLastBattleStageId(routeStageId);
    // 전투에서 바로 필드로 나온 때만 그 구역을 열고, 다른 화면을 거치면 대륙 지도부터 보여 준다
    else if (route !== '/battle' && route !== '/field') setLastBattleStageId(null);
  }, [route, routeStageId]);

  useEffect(() => {
    const unsubStatus = saves.subscribeStatus(setSyncState);
    const unsubData = saves.subscribeData((next) => {
      if (!isGuestRef.current) {
        setSaveData(next);
      }
    });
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
          navigate(loaded.profile.prologueSeen ? '/home' : '/prologue', {
            source: 'session-restore',
          });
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
      setIsGuest(false);
      setSession(nextSession);
      const loaded = await saves.load(nextSession.user.id);
      setSaveData(loaded);
      setFullscreenPreference(loaded.settings.fullscreen);
      sfx.setMuted(!loaded.settings.sound);
      sfx.setMasterVolume(loaded.settings.sfxVolume);
      const enterSfx = resolveLoginSuccessSfx('login');
      if (enterSfx) {
        sfx.play(enterSfx);
      }
      navigate(loaded.profile.prologueSeen ? '/home' : '/prologue', { source: 'login' });
    },
    [saves, sfx, navigate],
  );

  // 게스트 시작: 서버·Supabase·localStorage 저장 없이 메모리 전용 새 세이브로 프롤로그부터 시작
  const handleStartGuest = useCallback(() => {
    const fresh = createDefaultSaveData();
    setIsGuest(true);
    setSession(null);
    setSaveData(fresh);
    sfx.setMuted(!fresh.settings.sound);
    sfx.setMasterVolume(fresh.settings.sfxVolume);
    const enterSfx = resolveLoginSuccessSfx('login');
    if (enterSfx) {
      sfx.play(enterSfx);
    }
    navigate('/prologue', { source: 'login' });
  }, [sfx, navigate]);

  const handleUpdateRealName = useCallback(
    async (realName: string) => {
      if (isGuest) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return { ...base, profile: { ...base.profile, realName } };
        });
        return;
      }
      if (!session) return;
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        profile: { ...cur.profile, realName },
      }));
    },
    [isGuest, session, saves],
  );

  const handleSelectAppearance = useCallback(
    async (appearanceId: string) => {
      const next = { appearanceId: normalizeAppearanceId(appearanceId) };
      if (isGuest) {
        setSaveData((cur) => ({ ...(cur ?? createDefaultSaveData()), wardrobe: next }));
        return;
      }
      if (!session) return;
      await saves.mutateAndSave(session.user.id, (cur) => ({ ...cur, wardrobe: next }));
    },
    [isGuest, session, saves],
  );

  const handlePrologueComplete = useCallback(async () => {
    if (isGuest) {
      setSaveData((cur) => {
        const base = cur ?? createDefaultSaveData();
        return { ...base, profile: { ...base.profile, prologueSeen: true } };
      });
      navigate('/battle');
      return;
    }
    if (session) {
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        profile: { ...cur.profile, prologueSeen: true },
      }));
    }
    navigate('/battle');
  }, [isGuest, session, saves, navigate]);

  const handleToggleFullscreen = useCallback(
    async (enabled: boolean) => {
      setFullscreenPreference(enabled);
      sfx.play('toggle', { toggleState: enabled ? 'on' : 'off' });
      // 버튼을 누른 그 순간(사용자 동작) 바로 전체화면을 켜고 끈다
      if (enabled) void tryEnterFullscreen();
      else void exitFullscreenIfActive();
      if (isGuest) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return { ...base, settings: { ...base.settings, fullscreen: enabled } };
        });
        return;
      }
      if (!session) return;
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        settings: { ...cur.settings, fullscreen: enabled },
      }));
    },
    [sfx, isGuest, session, saves],
  );

  const handleToggleSound = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        // 음소거 직전 꺼짐(하강) 토글음 재생 후 음소거 적용
        sfx.play('toggle', { toggleState: 'off' });
        sfx.setMuted(true);
      } else {
        sfx.setMuted(false);
        sfx.play('toggle', { toggleState: 'on' });
      }
      bgm.setSettings({ sound: enabled });
      if (!session) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return {
            ...base,
            settings: { ...base.settings, sound: enabled },
          };
        });
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        settings: { ...cur.settings, sound: enabled },
      }));
    },
    [bgm, sfx, session, saves],
  );

  const handlePreviewBgmVolume = useCallback(
    (rawVolume: number) => {
      const volume = normalizeBgmVolume(rawVolume);
      setBgmPreviewVolume(volume);
      bgm.setSettings({ bgmVolume: volume });
    },
    [bgm],
  );

  const handleCommitBgmVolume = useCallback(
    async (rawVolume: number) => {
      const volume = normalizeBgmVolume(rawVolume);
      setBgmPreviewVolume(null);
      bgm.setSettings({ bgmVolume: volume });
      if (!session) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return {
            ...base,
            settings: { ...base.settings, bgmVolume: volume },
          };
        });
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        settings: { ...cur.settings, bgmVolume: volume },
      }));
    },
    [bgm, session, saves],
  );

  const handlePreviewSfxVolume = useCallback(
    (rawVolume: number) => {
      const volume = normalizeSfxVolume(rawVolume);
      setSfxPreviewVolume(volume);
      sfx.setMasterVolume(volume);
    },
    [sfx],
  );

  const handleCommitSfxVolume = useCallback(
    async (rawVolume: number) => {
      const volume = normalizeSfxVolume(rawVolume);
      setSfxPreviewVolume(null);
      sfx.setMasterVolume(volume);
      // 손 떼면 크기 확인용 tap 1회 재생
      sfx.play('tap', { volume });
      if (!session) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return {
            ...base,
            settings: { ...base.settings, sfxVolume: volume },
          };
        });
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        settings: { ...cur.settings, sfxVolume: volume },
      }));
    },
    [sfx, session, saves],
  );

  const [battleResult, setBattleResult] = useState<'clear' | 'fail' | null>(null);
  const handleBattleResultChange = useCallback((outcome: 'clear' | 'fail' | null) => {
    setBattleResult(outcome);
  }, []);

  const handleBattlePauseMenuChange = useCallback(
    (open: boolean) => {
      bgm.setDucked(open);
    },
    [bgm],
  );

  const handleWeddingBgmPhase = useCallback<WeddingBgmHandler>(
    (phase, songSec = 0) => {
      if (phase === 'prepare') {
        bgm.prepareTrack('wedding');
        return;
      }
      if (phase === 'song') {
        // 처음부터면 피아노 첫 음을 그대로, 건너뛰어 중간부터면 짧게 부풀려 튼다
        bgm.playTrack('wedding', {
          startAtSec: songSec,
          crossfadeMs: songSec > 0.5 ? WEDDING_BGM_SKIP_IN_MS : 0,
        });
      }
      setWeddingBgmPhase(phase);
    },
    [bgm],
  );

  const handleRestrictedBgmChange = useCallback(
    (mode: RestrictedBgmMode) => {
      if (mode === 'start-restricted') {
        const playing = bgm.getCurrentTrack();
        if (playing && playing !== 'restricted') {
          preRestrictedBgmRef.current = playing;
        }
        setWorldBgmSuppressed(true);
        bgm.setExtraScale(1);
        bgm.playTrack('restricted', { crossfadeMs: 0 });
        setCurrentBgmTrack('restricted');
        return;
      }
      if (mode === 'duck-restricted') {
        bgm.setExtraScale(0.4);
        return;
      }
      if (mode === 'unduck-restricted') {
        bgm.setExtraScale(1);
        return;
      }
      if (mode === 'fadeout') {
        const playing = bgm.getCurrentTrack();
        if (playing && playing !== 'restricted') {
          preRestrictedBgmRef.current = playing;
        }
        setWorldBgmSuppressed(true);
        bgm.setExtraScale(1);
        bgm.fadeOut(BGM_CROSSFADE_MS);
        setCurrentBgmTrack(null);
        return;
      }
      if (mode === 'silent') {
        setWorldBgmSuppressed(true);
        bgm.fadeOut(0);
        setCurrentBgmTrack(null);
        return;
      }
      setWorldBgmSuppressed(false);
      bgm.setExtraScale(1);
      const restoreTrack = preRestrictedBgmRef.current;
      preRestrictedBgmRef.current = null;
      if (restoreTrack) {
        bgm.playTrack(restoreTrack, { crossfadeMs: BGM_CROSSFADE_MS });
        setCurrentBgmTrack(restoreTrack);
      } else {
        bgm.fadeOut(BGM_CROSSFADE_MS);
        setCurrentBgmTrack(null);
      }
    },
    [bgm],
  );

  const soundEnabled = saveData?.settings.sound ?? true;
  const savedBgmVolume = saveData?.settings.bgmVolume ?? DEFAULT_BGM_VOLUME;
  const savedSfxVolume = saveData?.settings.sfxVolume ?? DEFAULT_SFX_VOLUME;
  const effectiveBgmVolume = bgmPreviewVolume ?? savedBgmVolume;
  const effectiveSfxVolume = sfxPreviewVolume ?? savedSfxVolume;

  useEffect(() => {
    bgm.setSettings({ sound: soundEnabled, bgmVolume: effectiveBgmVolume });
  }, [bgm, soundEnabled, effectiveBgmVolume]);

  useEffect(() => {
    sfx.setMuted(!soundEnabled);
    sfx.setMasterVolume(effectiveSfxVolume);
    const fileSfx = getActiveFileSfxPlayer();
    fileSfx.setMuted(!soundEnabled);
    fileSfx.setVolume(effectiveSfxVolume);
  }, [sfx, soundEnabled, effectiveSfxVolume]);

  const featuredCompanion =
    saveData?.party.featuredCompanion ?? saveData?.party.joined[0] ?? 'log';
  // 필드가 열리기 전: 전투에서 돌아오면 구역 지도, 그 외에는 대륙 지도부터 뜬다
  const resolvedFieldZoneId =
    activeFieldZoneId ?? (lastBattleStageId ? getDefaultActiveZoneId(clearedStages) : 'world');
  const gridActive = transition.active?.plan.kind === 'grid' ? transition.active : null;
  const gridPhase = gridActive?.gridPhase ?? null;
  const gridTargetRoute = gridActive?.to.route ?? null;
  const gridTargetStageId = gridActive?.to.stageId ?? null;

  // 화면 전환 연출 효과음 연동 (스캔 · 그리드 닫힘/READY/열림 · 부트 / 페이드 무음)
  useEffect(() => {
    const active = transition.active;
    if (!active) {
      lastTransitionSfxKeyRef.current = null;
      return;
    }
    const kind = active.plan.kind;
    const phaseKey =
      kind === 'grid' ? `${active.id}:${kind}:${active.gridPhase ?? ''}` : `${active.id}:${kind}`;
    if (lastTransitionSfxKeyRef.current === phaseKey) return;
    lastTransitionSfxKeyRef.current = phaseKey;

    const sfxId = resolveTransitionSfx(kind, active.gridPhase);
    if (sfxId) {
      sfx.play(sfxId);
    }
  }, [sfx, transition.active]);

  // 공용 UI 클릭 효과음 위임 (.rt-press, 탭, 도트, 대화창 등 — 전투 조작 영역 및 <Button>은 제외)
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const handleDelegatedClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      // 전투 화면 조작(게임 화면, 패드, 게이지, 상단바, 미니맵, iframe)은 UI 효과음 제외
      if (
        target.closest(
          '.rt-battle-stage, .rt-battle-pad-zone, .rt-battle-gauge-strip, .rt-battle-topbar, .rt-battle-minimap, iframe',
        )
      ) {
        return;
      }
      if (target.closest('[data-sfx-handled="true"], [data-sfx="none"]')) {
        return;
      }

      const explicitEl = target.closest<HTMLElement>('[data-sfx]');
      if (explicitEl) {
        const sfxName = explicitEl.dataset.sfx;
        if (sfxName && sfxName !== 'none') {
          playUiSfx(sfxName as SfxId);
        }
        return;
      }

      const clickable = target.closest<HTMLElement>(
        '.rt-press, .rt-auth-tab, .rt-dialog',
      );
      if (!clickable) return;
      if (
        clickable instanceof HTMLButtonElement &&
        (clickable.disabled || clickable.getAttribute('aria-disabled') === 'true')
      ) {
        return;
      }
      playUiSfx('tap');
    };

    shell.addEventListener('click', handleDelegatedClick);
    return () => shell.removeEventListener('click', handleDelegatedClick);
  }, []);

  useEffect(() => {
    if (route !== '/field' && gridTargetRoute !== '/field') {
      setActiveFieldZoneId(null);
    }
    if (route !== '/world') {
      setWorldBgmSuppressed(false);
      preRestrictedBgmRef.current = null;
      bgm.setExtraScale(1);
    }
  }, [bgm, route, gridTargetRoute]);

  useEffect(() => {
    if (route === '/world' && worldBgmSuppressed) {
      return;
    }

    if (gridPhase === 'closing' && gridTargetRoute !== null) {
      const destTrack = resolveBgmTrack({
        route: gridTargetRoute,
        featuredCompanion,
        activeFieldZoneId: resolvedFieldZoneId,
        stageId: gridTargetStageId,
        previousTrack: bgm.getCurrentTrack(),
      });
      if (destTrack !== bgm.getCurrentTrack()) {
        bgm.fadeOut(GRID_CLOSE_MS);
        setCurrentBgmTrack(null);
      }
      return;
    }

    if (gridPhase === 'holding' || gridPhase === 'ready') {
      return;
    }

    // 웨딩 컷씬: 암전에서 홈 곡이 잦아들고, 웨딩 곡은 handleWeddingBgmPhase 가 시간에 맞춰 튼다
    if (route === '/home' && weddingBgmPhase === 'silent') {
      bgm.fadeOut(WEDDING_BGM_OUT_MS);
      setCurrentBgmTrack(null);
      return;
    }
    if (route === '/home' && weddingBgmPhase === 'song') {
      setCurrentBgmTrack('wedding');
      return;
    }

    const targetTrack = resolveBgmTrack({
      route,
      featuredCompanion,
      activeFieldZoneId: resolvedFieldZoneId,
      stageId: routeStageId,
      previousTrack: bgm.getCurrentTrack(),
      battleResult: route === '/battle' ? battleResult : null,
    });
    bgm.playTrack(targetTrack, { crossfadeMs: BGM_CROSSFADE_MS });
    setCurrentBgmTrack(targetTrack);
  }, [
    bgm,
    route,
    routeStageId,
    featuredCompanion,
    resolvedFieldZoneId,
    gridPhase,
    gridTargetRoute,
    gridTargetStageId,
    worldBgmSuppressed,
    battleResult,
    weddingBgmPhase,
  ]);

  const handleBuyHealPack = useCallback(async (): Promise<boolean> => {
    if (isGuest || !session) {
      const current = saveDataRef.current ?? createDefaultSaveData();
      const outcome = buyHealPackInSave(current);
      if (!outcome.ok) return false;
      saveDataRef.current = outcome.save;
      setSaveData(outcome.save);
      return true;
    }
    let purchased = false;
    await saves.mutateAndSave(session.user.id, (cur) => {
      const outcome = buyHealPackInSave(cur);
      purchased = outcome.ok;
      return outcome.save;
    });
    return purchased;
  }, [isGuest, session, saves]);

  const handleBuyShopItem = useCallback(
    async (itemId: string, quantity: number): Promise<boolean> => {
      const item = getShopItemById(itemId);
      if (!item) return false;
      if (isGuest || !session) {
        const current = saveDataRef.current ?? createDefaultSaveData();
        if (item.id === RING_ITEM_ID && !isRingPurchaseUnlocked(current)) {
          return false;
        }
        const outcome = buyShopItemInSave(current, item.id, item.price, quantity);
        if (!outcome.ok) return false;
        saveDataRef.current = outcome.save;
        setSaveData(outcome.save);
        return true;
      }
      let purchased = false;
      await saves.mutateAndSave(session.user.id, (cur) => {
        if (item.id === RING_ITEM_ID && !isRingPurchaseUnlocked(cur)) {
          purchased = false;
          return cur;
        }
        const outcome = buyShopItemInSave(cur, item.id, item.price, quantity);
        purchased = outcome.ok;
        return outcome.save;
      });
      return purchased;
    },
    [isGuest, session, saves],
  );

  const handleGiveGift = useCallback(
    async (companionId: CompanionId, giftId: string): Promise<GiveGiftOutcome> => {
      if (isGuest || !session) {
        const current = saveDataRef.current ?? createDefaultSaveData();
        const outcome = giveGiftInSave(current, companionId, giftId);
        if (outcome.ok && !outcome.limited && !outcome.refused) {
          saveDataRef.current = outcome.save;
          setSaveData(outcome.save);
        }
        return outcome;
      }
      const previewBase = saves.getCached() ?? saveDataRef.current ?? createDefaultSaveData();
      const preview = giveGiftInSave(previewBase, companionId, giftId);
      if (!preview.ok || preview.limited || preview.refused) {
        return preview;
      }
      let finalOutcome: GiveGiftOutcome = preview;
      await saves.mutateAndSave(session.user.id, (cur) => {
        const next = giveGiftInSave(cur, companionId, giftId);
        finalOutcome = next;
        return next.save;
      });
      return finalOutcome;
    },
    [isGuest, session, saves],
  );

  const handleConsumeHealPack = useCallback(async () => {
    if (isGuest || !session) {
      const current = saveDataRef.current ?? createDefaultSaveData();
      const outcome = consumeHealPackInSave(current);
      if (!outcome.ok) return;
      saveDataRef.current = outcome.save;
      setSaveData(outcome.save);
      return;
    }
    await saves.mutateAndSave(session.user.id, (cur) => consumeHealPackInSave(cur).save);
  }, [isGuest, session, saves]);

  const handleConsumeItem = useCallback(
    async (itemId: string) => {
      if (isGuest || !session) {
        const current = saveDataRef.current ?? createDefaultSaveData();
        const outcome = consumeInventoryItemInSave(current, itemId);
        if (!outcome.ok) return;
        saveDataRef.current = outcome.save;
        setSaveData(outcome.save);
        return;
      }
      await saves.mutateAndSave(session.user.id, (cur) => consumeInventoryItemInSave(cur, itemId).save);
    },
    [isGuest, session, saves],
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
    async (companionId: CompanionId, stage: HomeIllustSelection) => {
      if (!session) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          if (
            !canSelectHomeIllustration(
              companionId,
              base.affection[companionId],
              stage,
              undefined,
              isCompanionMarried(base.marriage, companionId),
            )
          ) {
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
        if (
          !canSelectHomeIllustration(
            companionId,
            cur.affection[companionId],
            stage,
            undefined,
            isCompanionMarried(cur.marriage, companionId),
          )
        ) {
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

  const handleSaveSkillTree = useCallback(
    async (tree: SavedSkillTree) => {
      if (isGuest) {
        setSaveData((cur) => {
          const base = cur ?? createDefaultSaveData();
          return {
            ...base,
            skills: {
              ...base.skills,
              ap: calculateTotalAp(base.story.clearedStages, base.story.stars),
              tree,
            },
          };
        });
        return;
      }
      if (!session) return;
      await saves.mutateAndSave(session.user.id, (cur) => ({
        ...cur,
        skills: {
          ...cur.skills,
          ap: calculateTotalAp(cur.story.clearedStages, cur.story.stars),
          tree,
        },
      }));
    },
    [isGuest, session, saves],
  );

  const handleStageResult = useCallback(
    (result: StageResult, stageBaseRewards: StageRewardBase): ApplyStageResultOutcome | void => {
      if (isGuest) {
        const current = saveDataRef.current ?? createDefaultSaveData();
        const outcome = applyStageResultToSave(current, result, stageBaseRewards);
        setSaveData(outcome.save);
        return outcome;
      }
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
    [isGuest, session, saves],
  );

  const handleSignOut = useCallback(() => {
    void exitFullscreenIfActive();
    if (isGuest) {
      setIsGuest(false);
      setSession(null);
      setSaveData(null);
      navigate('/login');
      return;
    }
    void service.signOut();
    saves.clearSession();
    setSession(null);
    setSaveData(null);
    navigate('/login');
  }, [isGuest, service, saves, navigate]);

  const handleSelectStage = useCallback(
    (nextStageId: string) => {
      const currentCleared = isGuest
        ? (saveDataRef.current?.story.clearedStages ?? [])
        : (saves.getCached()?.story.clearedStages ?? saveData?.story.clearedStages ?? []);
      if (!isStageUnlocked(nextStageId, currentCleared)) {
        return;
      }
      navigate('/battle', { stageId: nextStageId });
    },
    [isGuest, saves, saveData, navigate],
  );

  // 재도전: 같은 스테이지를 로딩 셔터를 거쳐 새로 시작
  const handleRetryStage = useCallback(
    (retryStageId: string) => {
      navigate('/battle', { stageId: retryStageId, source: 'retry' });
    },
    [navigate],
  );

  const requestedBattleStageId = routeStageId ?? DEFAULT_STAGE_ID;
  const isRequestedBattleUnlocked = isStageUnlocked(requestedBattleStageId, clearedStages);

  useEffect(() => {
    if (route !== '/battle') return;
    if (requestedBattleStageId === DEFAULT_STAGE_ID) return;
    if (!sessionRestored && saveData === null) return;
    if (!isRequestedBattleUnlocked) {
      navigate('/field');
    }
  }, [
    route,
    requestedBattleStageId,
    sessionRestored,
    saveData,
    isRequestedBattleUnlocked,
    navigate,
  ]);

  const { isPcBattle } = usePcBattleMode();
  const activeRoute = transition.primaryLocation.route;
  const isBattleRoute =
    activeRoute === '/battle' ||
    (isDev && (activeRoute === '/dev/battle-hud' || activeRoute === '/dev/zone4'));
  const usePcBattleShell = isPcBattle && isBattleRoute;
  const transitionTouchesBattle =
    transition.active !== null &&
    (transition.active.from.route === '/battle' || transition.active.to.route === '/battle');
  const fullscreenTransition = isPcBattle && transitionTouchesBattle;

  const showSaveError =
    session !== null && (syncState.status === 'error' || syncState.status === 'retrying');

  const renderScreen = (loc: RouteLocation, key: string) => {
    const locBattleStageId = loc.stageId ?? DEFAULT_STAGE_ID;
    const canMountLocBattle =
      locBattleStageId === DEFAULT_STAGE_ID || isStageUnlocked(locBattleStageId, clearedStages);

    if (loc.route === '/login') {
      return (
        <LoginScreen
          key={key}
          service={service}
          onAuthenticated={(sess, isNew) => {
            void handleAuthenticated(sess, isNew);
          }}
          onGuestStart={handleStartGuest}
          onNavigate={navigate}
          isDev={isDev}
        />
      );
    }
    if (loc.route === '/reset-password') {
      return (
        <ResetPasswordScreen
          key={key}
          service={service}
          recoveryTokens={recoveryTokens}
          onComplete={() => {
            setRecoveryTokens(null);
            navigate('/login');
          }}
          onNavigate={navigate}
        />
      );
    }
    if (loc.route === '/prologue') {
      return (
        <PrologueScreen
          key={key}
          saveData={saveData}
          onSaveRealName={handleUpdateRealName}
          onSaveAppearance={handleSelectAppearance}
          onComplete={handlePrologueComplete}
        />
      );
    }
    if (loc.route === '/home') {
      return (
        <HomeScreen
          key={key}
          session={session}
          isGuest={isGuest}
          saveData={saveData}
          onNavigate={navigate}
          onSelectStage={handleSelectStage}
          onSelectFeaturedCompanion={handleSelectFeaturedCompanion}
          onSelectHomeIllust={handleSelectHomeIllust}
          onGiveGift={handleGiveGift}
          onWeddingBgmPhase={handleWeddingBgmPhase}
          onUpdateRealName={handleUpdateRealName}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSound={handleToggleSound}
          onPreviewBgmVolume={handlePreviewBgmVolume}
          onCommitBgmVolume={handleCommitBgmVolume}
          onPreviewSfxVolume={handlePreviewSfxVolume}
          onCommitSfxVolume={handleCommitSfxVolume}
          onSignOut={handleSignOut}
          isDev={isDev}
        />
      );
    }
    if (loc.route === '/world') {
      return (
        <WorldScreen
          key={key}
          session={session}
          isGuest={isGuest}
          saveData={saveData}
          onNavigate={navigate}
          onRestrictedBgmChange={handleRestrictedBgmChange}
          onUpdateRealName={handleUpdateRealName}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSound={handleToggleSound}
          onPreviewBgmVolume={handlePreviewBgmVolume}
          onCommitBgmVolume={handleCommitBgmVolume}
          onPreviewSfxVolume={handlePreviewSfxVolume}
          onCommitSfxVolume={handleCommitSfxVolume}
          onSignOut={handleSignOut}
          isDev={isDev}
        />
      );
    }
    if (loc.route === '/field') {
      return (
        <FieldMapScreen
          key={key}
          session={session}
          isGuest={isGuest}
          saveData={saveData}
          onNavigate={navigate}
          onSelectStage={handleSelectStage}
          onActiveZoneChange={setActiveFieldZoneId}
          returnStageId={lastBattleStageId}
          animateZoneSwitch={!disableTransitions}
          onUpdateRealName={handleUpdateRealName}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSound={handleToggleSound}
          onPreviewBgmVolume={handlePreviewBgmVolume}
          onCommitBgmVolume={handleCommitBgmVolume}
          onPreviewSfxVolume={handlePreviewSfxVolume}
          onCommitSfxVolume={handleCommitSfxVolume}
          onSignOut={handleSignOut}
          isDev={isDev}
        />
      );
    }
    if (loc.route === '/battle' && canMountLocBattle) {
      return (
        <BattleScreen
          key={key}
          stageId={locBattleStageId}
          saveData={saveData}
          onStageResult={handleStageResult}
          onConsumeHealPack={handleConsumeHealPack}
          onConsumeItem={handleConsumeItem}
          onNavigate={navigate}
          onSelectStage={handleSelectStage}
          onRetryStage={handleRetryStage}
          onPauseMenuChange={handleBattlePauseMenuChange}
          onResultChange={handleBattleResultChange}
          deferGameMount={
            !createGameFn &&
            !isNewEngine() &&
            locBattleStageId === 'stage_1_1' &&
            !sessionRestored &&
            !isGuest &&
            saveData === null
          }
          createGameFn={
            createGameFn ??
            (isNewEngine()
              ? undefined
              : locBattleStageId === 'stage_1_1'
                ? createStage11Game
                : locBattleStageId === 'stage_1_2'
                  ? createStage12Game
                  : locBattleStageId === 'stage_1_3'
                  ? createStage13Game
                  : locBattleStageId === 'stage_1_4'
                  ? createStage14Game
                  : locBattleStageId === 'stage_1_5'
                  ? createStage15Game
                  : locBattleStageId === 'stage_1_6'
                  ? createStage16Game
                  : locBattleStageId === 'stage_2_1'
                    ? createStage21Game
                    : locBattleStageId === 'stage_2_2'
                    ? createStage22Game
                    : locBattleStageId === 'stage_2_3'
                    ? createStage23Game
                    : locBattleStageId === 'stage_2_4'
                    ? createStage24Game
                    : locBattleStageId === 'stage_2_5'
                    ? createStage25Game
                    : locBattleStageId === 'stage_3_1'
                      ? createStage31Game
                      : locBattleStageId === 'stage_3_2'
                        ? createStage32Game
                        : locBattleStageId === 'stage_3_3'
                          ? createStage33Game
                          : locBattleStageId === 'stage_3_5'
                          ? createStage35Game
                          : locBattleStageId === 'stage_4_1'
                          ? createStage41Game
                          : locBattleStageId === 'stage_4_2'
                          ? createStage42Game
                          : locBattleStageId === 'stage_4_3'
                          ? createStage43Game
                          : locBattleStageId === 'stage_4_4'
                          ? createStage44Game
                          : locBattleStageId === 'stage_4_5'
                          ? createStage45Game
                          : locBattleStageId === 'stage_5_1'
                          ? createStage51Game
                          : locBattleStageId === 'stage_5_2'
                          ? createStage52Game
                          : locBattleStageId === 'stage_5_3'
                          ? createStage53Game
                          : locBattleStageId === 'stage_5_4'
                          ? createStage54Game
                          : locBattleStageId === 'stage_5_5'
                          ? createStage55Game
                          : createPrototypeGame)
          }
        />
      );
    }
    if (loc.route === '/shop') {
      return (
        <ShopScreen
          key={key}
          session={session}
          isGuest={isGuest}
          saveData={saveData}
          onBuyHealPack={handleBuyHealPack}
          onBuyItem={handleBuyShopItem}
          onNavigate={navigate}
          onUpdateRealName={handleUpdateRealName}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSound={handleToggleSound}
          onPreviewBgmVolume={handlePreviewBgmVolume}
          onCommitBgmVolume={handleCommitBgmVolume}
          onPreviewSfxVolume={handlePreviewSfxVolume}
          onCommitSfxVolume={handleCommitSfxVolume}
          onSignOut={handleSignOut}
          isDev={isDev}
        />
      );
    }
    if (loc.route === '/upgrade') {
      return (
        <UpgradeScreen
          key={key}
          session={session}
          isGuest={isGuest}
          saveData={saveData}
          onSaveSkillTree={handleSaveSkillTree}
          onNavigate={navigate}
          onUpdateRealName={handleUpdateRealName}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSound={handleToggleSound}
          onPreviewBgmVolume={handlePreviewBgmVolume}
          onCommitBgmVolume={handleCommitBgmVolume}
          onPreviewSfxVolume={handlePreviewSfxVolume}
          onCommitSfxVolume={handleCommitSfxVolume}
          onSignOut={handleSignOut}
          isDev={isDev}
        />
      );
    }
    if (loc.route === '/dev/preview' && isDev) {
      return <DevPreviewScreen key={key} onNavigate={navigate} />;
    }
    if (loc.route === '/dev/battle-hud' && isDev) {
      return (
        <BattleScreen
          key={key}
          saveData={saveData}
          onNavigate={navigate}
          createGameFn={createDevHudPreviewGame}
        />
      );
    }
    if (loc.route === '/dev/zone4' && isDev) {
      return <Zone4DevPreviewScreen key={key} onNavigate={navigate} />;
    }
    return null;
  };

  return (
    <SelectAppearanceContext.Provider value={handleSelectAppearance}>
      <PcBackdrop />
      <div
        ref={shellRef}
        className={`rt-app-shell ${usePcBattleShell ? 'rt-app-shell--pc-battle' : ''}`.trim()}
        data-testid="app-shell"
        data-pc-battle={usePcBattleShell ? 'true' : undefined}
        data-bgm-track={currentBgmTrack ?? 'none'}
      >
        <ToastProvider>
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

          <TransitionLayer
            active={transition.active}
            primaryLocation={transition.primaryLocation}
            secondaryLocation={transition.secondaryLocation}
            isTransitioning={transition.isTransitioning}
            shutterOpen={transition.shutterOpen}
            markReady={transition.markReady}
            setProgress={transition.setProgress}
            canvasRef={transition.canvasRef}
            fromLayerRef={transition.fromLayerRef}
            toLayerRef={transition.toLayerRef}
            rgbFromRRef={transition.rgbFromRRef}
            rgbFromBRef={transition.rgbFromBRef}
            rgbToRRef={transition.rgbToRRef}
            rgbToBRef={transition.rgbToBRef}
            renderScreen={renderScreen}
            fullscreenOverlay={fullscreenTransition}
          />
        </ToastProvider>
      </div>
    </SelectAppearanceContext.Provider>
  );
}
