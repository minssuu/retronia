import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import combatData from '@data/combat.json';
import testValuesData from '@data/test-values.json';
import worldCharactersData from '@data/world/characters.json';
import * as gameModule from '@/game';
import {
  DEFAULT_AVATAR_LOADOUT,
  DEFAULT_STAGE_ID,
  HEAL_PACK_COOLDOWN_MS,
  HEAL_PACK_MAX_PER_BATTLE,
  BATTLE_ITEM_MAX_PER_BATTLE,
  SHIELD_CHIP_DURATION_MS,
  formatStoryLineText,
  getNextStage,
  getSpeakerMeta,
  getSpeakerPortraitUrl,
  getSpeakerStandeeUrl,
  getStageById,
  getStoryScript,
  isStageUnlocked,
  normalizeInventoryCount,
  resolveStageCompanions,
  type ApplyStageResultOutcome,
  type SaveData,
  type StageRewardBase,
  type StoryScript,
} from '@/services';
import type {
  CooldownButtonId,
  CreateGame,
  GameInstance,
  GameStartOptions,
  HintEvent,
  HudSnapshot,
  InputCommand,
  PauseReason,
  StageResult,
} from '@/shared/game-interface';
import {
  BattleGaugeStrip,
  BattleMinimap,
  BattlePad,
  BattleTopBar,
  PcBattleHud,
  RoomMinimapQuest,
  resolveStageObjective,
  useKeyboardControls,
  SUPPLY_ITEMS,
  type BattleSupplyState,
  type SupplyItemId,
  Button,
  CyberBackground,
  DialogBox,
  GlassPanel,
  type BattlePadCooldowns,
  type DrawAvatarPortraitFn,
  WindowPresence,
} from '@/ui/components';
import type { RoutePath } from '@/app/router';
import { usePcBattleMode } from '@/app/pcBattleMode';
import { useScreenReady } from '@/app/transitions';
import { computeStageStars, type StageStarResult } from '@/app/stageStars';
import { getBossHudExtras, type BossTelegraphHint } from '@/app/bossHud';
import { getStage55Hud } from '@/app/stage51Game';
import { StageResultModal } from './StageResultModal';
import { BossHpBar } from '@/ui/components/BossHpBar';
import { Zone5Overlay } from '@/ui/components/Zone5Overlay';
import {
  calculateTotalAp,
  deserializeSkillTree,
  filterPartySkillTree,
  serializeSkillTree,
} from '@/app/upgrade/skillTree';

const EMPTY_SUPPLY_USED: Record<SupplyItemId, number> = { shieldChip: 0, overclockAmpule: 0 };
const EMPTY_SUPPLY_PENDING: Record<SupplyItemId, boolean> = { shieldChip: false, overclockAmpule: false };

export { DEFAULT_AVATAR_LOADOUT };

export interface BattleScreenProps {
  stageId?: string;
  saveData?: SaveData | null;
  onStageResult?: (
    result: StageResult,
    stageBaseRewards: StageRewardBase,
  ) => ApplyStageResultOutcome | void;
  /** 전투 중 회복팩 사용 성공(ok:true) 시 보유 -1 및 세이브 반영 */
  onConsumeHealPack?: () => void | Promise<void>;
  /** 방어 칩·오버클럭 앰플 1개 소모 */
  onConsumeItem?: (item: SupplyItemId) => void | Promise<void>;
  onNavigate: (route: RoutePath) => void;
  onSelectStage?: (nextStageId: string) => void;
  /** 재도전: 로딩 셔터를 거쳐 같은 스테이지를 새로 띄운다(없으면 화면 안에서 바로 재시작) */
  onRetryStage?: (stageId: string) => void;
  onPauseMenuChange?: (open: boolean) => void;
  /** 결과창이 뜨거나 닫힐 때 (BGM 클리어/실패 곡 전환용) */
  onResultChange?: (outcome: 'clear' | 'fail' | null) => void;
  createGameFn?: CreateGame;
  drawAvatarPortraitFn?: DrawAvatarPortraitFn | null;
  deferGameMount?: boolean;
  /** 회복팩 버튼 표시 여부 강제 지정(테스트용). 생략 시 본편 iframe 스테이지에서만 표시 */
  healEnabled?: boolean;
  /** DEV 미리보기용: 상단 바 스테이지 라벨 표시 재정의 (예: 4-1~4-5) */
  stageLabelOverride?: string;
  /** DEV 미리보기용: 퀘스트 -1 감소 배지 고정 표시 */
  previewLostFloat?: boolean;
}

const TILT_JOIN_HINT_ID = 'h_tilt_join';
const TILT_JOIN_DURATION_MS = 3500;
const TELEGRAPH_HINT_META: Record<BossTelegraphHint, { icon: string; text: string }> = {
  jump: { icon: '▲', text: '점프' },
  duck: { icon: '▼', text: '숙이기' },
  dash: { icon: '»', text: '대시' },
  purify: { icon: '✦', text: '정화' },
  parry: { icon: '◈', text: '패리' },
  warn: { icon: '!', text: '주의' },
};
const TILT_JOIN_QUOTE =
  (
    worldCharactersData as {
      characters?: Array<{ id: string; quote?: string }>;
    }
  ).characters?.find((c) => c.id === 'tilt')?.quote ?? '…단골 자리, 비워 뒀어.';

interface ActiveBattleDialogue {
  requestId: string;
  script: StoryScript;
  lineIndex: number;
}

/** 웨이브 방식 스테이지의 총 웨이브 수 */
const WAVE_TOTALS: Record<string, number> = { stage_1_2: 3, stage_2_1: 5, stage_3_1: 3 };
/** objective 미수신 시 폴백 진행 문구 (기획서 2장 한국어 기준) */
const PROGRESS_LABELS: Record<string, (p: number) => string> = {
  stage_1_3: (p) => `균열 정화 ${Math.round(p * 3)} / 3`,
  stage_1_4: (p) => `룬 활성화 ${Math.round(p * 4)} / 4`,
  stage_1_5: (p) => (p >= 0.9 ? '균열 정화' : p >= 0.75 ? '서리 곰 처치' : `수정 등불 밝히기 ${Math.round(p * 4)} / 3`),
  stage_1_6: (p) => `잠든 기사 처치 ${Math.max(0, Math.ceil((1 - p) * 100))}%`,
  stage_2_2: (p) => `중계기 파괴 ${Math.round(p * 3)} / 3`,
  stage_2_3: (p) => (p >= 1 ? '균열 정화' : `몰려오는 버그 처치 ${Math.round(p * 26)} / 26`),
  stage_2_4: (p) => `웨이브 돌파 ${Math.min(4, Math.round(p * 4) + 1)} / 4`,
  stage_2_5: (p) => `서버 골렘 처치 ${Math.max(0, Math.ceil((1 - p) * 100))}%`,
  stage_3_2: (p) => `데이터 조각 모으기 ${Math.round(p * 10)} / 10`,
  stage_3_3: (p) => `스캐너 지키기 ${Math.floor(p * 100)}%`,
  stage_3_5: (p) => `봉인된 금서 처치 ${Math.max(0, Math.ceil((1 - p) * 100))}%`,
  stage_4_5: (p) => `GAME OVER 처치 ${Math.max(0, Math.ceil((1 - p) * 100))}%`,
};

function resolveDrawAvatarPortrait(
  override?: DrawAvatarPortraitFn | null,
): DrawAvatarPortraitFn | null {
  if (override !== undefined) return override;
  const candidate = (gameModule as Record<string, unknown>).drawAvatarPortrait;
  return typeof candidate === 'function' ? (candidate as DrawAvatarPortraitFn) : null;
}

function mapHudCooldowns(hud: HudSnapshot | null): BattlePadCooldowns {
  if (!hud) return {};
  const mapped: BattlePadCooldowns = {};
  for (const [key, value] of Object.entries(hud.cooldowns) as Array<
    [CooldownButtonId, { remainingMs: number; totalMs: number }]
  >) {
    if (value && value.remainingMs > 0) {
      mapped[key] = {
        remainingMs: value.remainingMs,
        durationMs: Math.max(1, value.totalMs),
      };
    }
  }
  return mapped;
}

function describePauseReason(reason: PauseReason | null): string {
  switch (reason) {
    case 'hidden':
    case 'blur':
      return '화면을 벗어나 전투가 자동으로 일시정지되었어요.';
    case 'menu':
    case 'user':
    default:
      return '계속하기를 누르면 전투가 재개됩니다.';
  }
}

export function BattleScreen({
  stageId = DEFAULT_STAGE_ID,
  saveData = null,
  onStageResult,
  onConsumeHealPack,
  onConsumeItem,
  onNavigate,
  onSelectStage,
  onRetryStage,
  onPauseMenuChange,
  onResultChange,
  createGameFn = gameModule.createGame,
  drawAvatarPortraitFn,
  deferGameMount = false,
  healEnabled,
  stageLabelOverride,
  previewLostFloat = false,
}: BattleScreenProps) {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<GameInstance | null>(null);
  const processedResultIdsRef = useRef<Set<string>>(new Set());
  const onStageResultRef = useRef(onStageResult);
  onStageResultRef.current = onStageResult;
  const onConsumeHealPackRef = useRef(onConsumeHealPack);
  onConsumeHealPackRef.current = onConsumeHealPack;
  const onConsumeItemRef = useRef(onConsumeItem);
  onConsumeItemRef.current = onConsumeItem;
  const saveDataRef = useRef(saveData);
  saveDataRef.current = saveData;

  const { isPcEnv, pcBattlePref, isPcBattle, setPcBattlePref } = usePcBattleMode();
  const { markReady, shutterOpen } = useScreenReady();
  const markReadyRef = useRef(markReady);
  markReadyRef.current = markReady;
  const shutterOpenRef = useRef(shutterOpen);
  shutterOpenRef.current = shutterOpen;
  const pendingStartRef = useRef(false);
  const startedRef = useRef(false);

  const stageDef = useMemo(
    () => getStageById(stageId) ?? getStageById(DEFAULT_STAGE_ID)!,
    [stageId],
  );
  const resolvedStageId = stageDef.stageId;
  const nextStage = useMemo(() => getNextStage(resolvedStageId), [resolvedStageId]);

  // 프롤로그·설정에서 고른 루시드 외형
  const avatar = saveData?.wardrobe ?? DEFAULT_AVATAR_LOADOUT;
  const [gameSupportsHeal, setGameSupportsHeal] = useState(false);
  const supportsHeal = healEnabled ?? gameSupportsHeal;
  const stageCompanions = useMemo(
    () => resolveStageCompanions(resolvedStageId, saveData?.party.joined ?? []),
    [resolvedStageId, saveData?.party.joined],
  );

  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const assetBaseUrl = `${normalizedBase}assets/game/`;

  const [sessionKey, setSessionKey] = useState(0);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [activeHint, setActiveHint] = useState<HintEvent | null>(null);
  const [activeDialogue, setActiveDialogue] = useState<ActiveBattleDialogue | null>(null);
  const [pauseReason, setPauseReason] = useState<PauseReason | null>(null);
  const [stageResult, setStageResult] = useState<StageResult | null>(null);
  const [resultSummary, setResultSummary] = useState<ApplyStageResultOutcome | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [fatalIsRuntime, setFatalIsRuntime] = useState(false);
  const [starResult, setStarResult] = useState<StageStarResult | null>(null);
  const [usedHealCount, setUsedHealCount] = useState(0);
  // 방어 칩·오버클럭 앰플 (전투당 1개)
  const [supplyUsed, setSupplyUsed] = useState<Record<SupplyItemId, number>>(EMPTY_SUPPLY_USED);
  const [supplyPending, setSupplyPending] = useState<Record<SupplyItemId, boolean>>(EMPTY_SUPPLY_PENDING);
  const supplyPendingRef = useRef(supplyPending);
  supplyPendingRef.current = supplyPending;
  const [shieldLeftMs, setShieldLeftMs] = useState(0);
  const shieldLeftMsRef = useRef(0);
  shieldLeftMsRef.current = shieldLeftMs;
  const [healCooldownMs, setHealCooldownMs] = useState(0);
  const [healPending, setHealPending] = useState(false);
  const healPendingRef = useRef(false);
  healPendingRef.current = healPending;
  const healCooldownMsRef = useRef(0);
  healCooldownMsRef.current = healCooldownMs;
  const hudRef = useRef<HudSnapshot | null>(null);
  const prevTiltJoinedRef = useRef<boolean | null>(null);
  const tiltJoinTimerRef = useRef<number | null>(null);
  /** 실제 전투 시간(일시정지·대화·결과창 제외) */
  const activeMsRef = useRef(0);

  useEffect(() => {
    const hostEl = canvasHostRef.current;
    if (!hostEl || deferGameMount) return;

    setStageResult(null);
    setResultSummary(null);
    setStarResult(null);
    setHud(null);
    hudRef.current = null;
    prevTiltJoinedRef.current = null;
    if (tiltJoinTimerRef.current !== null) {
      window.clearTimeout(tiltJoinTimerRef.current);
      tiltJoinTimerRef.current = null;
    }
    activeMsRef.current = 0;
    setActiveHint(null);
    setActiveDialogue(null);
    setPauseReason(null);
    setFatalError(null);
    setUsedHealCount(0);
    setSupplyUsed(EMPTY_SUPPLY_USED);
    setSupplyPending(EMPTY_SUPPLY_PENDING);
    setShieldLeftMs(0);
    setHealCooldownMs(0);
    setHealPending(false);
    healPendingRef.current = false;
    healCooldownMsRef.current = 0;
    pendingStartRef.current = false;
    startedRef.current = false;

    const latestSave = saveDataRef.current;
    const baseSeen = latestSave?.story.seenEventIds ?? [];
    const seenEventIds =
      stageDef.stageId === DEFAULT_STAGE_ID &&
      (latestSave?.story.clearedStages ?? []).includes(DEFAULT_STAGE_ID)
        ? [...baseSeen, '__cleared_stage_1_1']
        : baseSeen;
    const companions = resolveStageCompanions(stageDef.stageId, latestSave?.party.joined ?? []);
    const totalAp = calculateTotalAp(latestSave?.story.clearedStages ?? [], latestSave?.story.stars);
    const normalizedTree = serializeSkillTree(
      deserializeSkillTree(latestSave?.skills.tree, totalAp).allocations,
    );
    const partySkillTree = filterPartySkillTree(normalizedTree, companions);
    const options: GameStartOptions = {
      stageId: stageDef.stageId,
      companions,
      avatar: latestSave?.wardrobe ?? DEFAULT_AVATAR_LOADOUT,
      seenEventIds,
      data: {
        testValues: testValuesData,
        combat: combatData,
        skills: { tree: partySkillTree },
        stage: stageDef.raw,
      },
      assetBaseUrl,
    };

    const game = createGameFn(hostEl, options);
    gameRef.current = game;
    setGameSupportsHeal(typeof game.useItem === 'function');

    const syncResize = () => {
      const rect = hostEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        game.resize(rect.width, rect.height, window.devicePixelRatio || 1);
      }
    };

    const unsubscribers = [
      game.on('ready', () => {
        syncResize();
        markReadyRef.current();
        if (shutterOpenRef.current) {
          if (!startedRef.current) {
            startedRef.current = true;
            game.start();
          }
        } else {
          pendingStartRef.current = true;
        }
      }),
      game.on('paused', ({ reason }) => {
        if (reason !== 'dialogue') {
          setPauseReason(reason);
        }
      }),
      game.on('resumed', () => {
        setPauseReason(null);
      }),
      game.on('hud', (snapshot) => {
        hudRef.current = snapshot;
        setHud(snapshot);

        // 4구역 틸트 합류 말풍선 (3-1 캐시 합류와 같은 방식, characters.json quote 사용)
        if (snapshot.tilt) {
          const prevJoined = prevTiltJoinedRef.current;
          const nowJoined = Boolean(snapshot.tilt.joined);
          prevTiltJoinedRef.current = nowJoined;
          if (prevJoined === false && nowJoined) {
            setActiveHint({
              hintId: TILT_JOIN_HINT_ID,
              target: 'buff',
              text: `틸트 합류! ${TILT_JOIN_QUOTE}`,
              show: true,
            });
            if (tiltJoinTimerRef.current !== null) {
              window.clearTimeout(tiltJoinTimerRef.current);
            }
            tiltJoinTimerRef.current = window.setTimeout(() => {
              tiltJoinTimerRef.current = null;
              setActiveHint((cur) => (cur?.hintId === TILT_JOIN_HINT_ID ? null : cur));
            }, TILT_JOIN_DURATION_MS);
          }
        }
      }),
      game.on('hint', (hint) => {
        setActiveHint((prev) => {
          if (hint.show) return hint;
          if (!prev || prev.hintId === hint.hintId || prev.target === hint.target) {
            return null;
          }
          return prev;
        });
      }),
      game.on('dialogue', (request) => {
        const script = getStoryScript(request.scriptId);
        if (!script || script.lines.length === 0) {
          console.warn(`[BattleScreen] 알 수 없는 scriptId입니다: ${request.scriptId}`);
          game.dialogueDone(request.requestId);
          return;
        }
        setActiveDialogue({
          requestId: request.requestId,
          script,
          lineIndex: 0,
        });
      }),
      game.on('result', (result) => {
        if (processedResultIdsRef.current.has(result.resultId)) {
          return;
        }
        processedResultIdsRef.current.add(result.resultId);
        const lastHud = hudRef.current;
        const hpRatio = lastHud ? lastHud.lucid.hp / Math.max(1, lastHud.lucid.hpMax) : 1;
        const rawResultHits = (result as StageResult & { hits?: number }).hits;
        const stage55Hits = getStage55Hud(lastHud)?.hits;
        const resultHits = typeof rawResultHits === 'number' ? rawResultHits : stage55Hits;
        const star = computeStageStars(
          stageDef.stageId,
          result.outcome === 'clear',
          result.outcome === 'clear' ? hpRatio : 0,
          activeMsRef.current,
          result.cracksMax,
          resultHits,
        );
        const scored: StageResult = { ...result, stars: star.stars };
        const outcome = onStageResultRef.current?.(scored, stageDef.rewards) ?? null;
        setPauseReason(null);
        setActiveDialogue(null);
        setActiveHint(null);
        setStarResult(star);
        setStageResult(scored);
        setResultSummary(outcome);
      }),
      game.on('itemUsed', ({ item, ok }) => {
        if (item === 'shieldChip' || item === 'overclockAmpule') {
          setSupplyPending((prev) => ({ ...prev, [item]: false }));
          if (!ok) return;
          setSupplyUsed((prev) => ({ ...prev, [item]: prev[item] + 1 }));
          if (item === 'shieldChip') setShieldLeftMs(SHIELD_CHIP_DURATION_MS);
          void onConsumeItemRef.current?.(item);
          return;
        }
        if (item !== 'healPack') return;
        healPendingRef.current = false;
        setHealPending(false);
        if (!ok) return;
        setUsedHealCount((prev) => prev + 1);
        healCooldownMsRef.current = HEAL_PACK_COOLDOWN_MS;
        setHealCooldownMs(HEAL_PACK_COOLDOWN_MS);
        void onConsumeHealPackRef.current?.();
      }),
      game.on('error', (err) => {
        if (err.fatal) {
          markReadyRef.current();
          setFatalError(err.message);
          setFatalIsRuntime(err.code === 'RUNTIME');
        }
      }),
    ];

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncResize);
      observer.observe(hostEl);
    } else {
      window.addEventListener('resize', syncResize);
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        game.pause('hidden');
      }
    };

    const handleWindowBlur = () => {
      game.pause('blur');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      observer?.disconnect();
      if (!observer) {
        window.removeEventListener('resize', syncResize);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      for (const unsub of unsubscribers) {
        unsub();
      }
      if (tiltJoinTimerRef.current !== null) {
        window.clearTimeout(tiltJoinTimerRef.current);
        tiltJoinTimerRef.current = null;
      }
      game.destroy();
      pendingStartRef.current = false;
      startedRef.current = false;
      if (gameRef.current === game) {
        gameRef.current = null;
      }
    };
  }, [createGameFn, sessionKey, assetBaseUrl, stageDef, deferGameMount]);

  // 그리드 셔터 전환 중 ready가 먼저 왔다면, 셔터가 완전히 열린 뒤 game.start() 1회 호출
  useEffect(() => {
    if (!shutterOpen || !pendingStartRef.current || startedRef.current) return;
    const game = gameRef.current;
    if (!game) return;
    pendingStartRef.current = false;
    startedRef.current = true;
    const hostEl = canvasHostRef.current;
    if (hostEl) {
      const rect = hostEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        game.resize(rect.width, rect.height, window.devicePixelRatio || 1);
      }
    }
    game.start();
  }, [shutterOpen]);

  // 별점용 전투 시간: 일시정지·대화(튜토리얼 연출 포함)·결과창 동안은 세지 않는다
  const clockRunning =
    pauseReason === null && activeDialogue === null && stageResult === null && fatalError === null;
  useEffect(() => {
    if (!clockRunning) return;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      if (startedRef.current) activeMsRef.current += Math.min(1000, now - last);
      last = now;
    };
    const id = window.setInterval(tick, 200);
    return () => {
      tick();
      window.clearInterval(id);
    };
  }, [clockRunning, sessionKey]);

  const activeDialogueRef = useRef<ActiveBattleDialogue | null>(activeDialogue);
  activeDialogueRef.current = activeDialogue;

  const handleDialogueNext = useCallback(() => {
    const current = activeDialogueRef.current;
    if (!current) return;
    const nextIdx = current.lineIndex + 1;
    if (nextIdx < current.script.lines.length) {
      setActiveDialogue({ ...current, lineIndex: nextIdx });
      return;
    }
    const doneRequestId = current.requestId;
    activeDialogueRef.current = null;
    setActiveDialogue(null);
    gameRef.current?.dialogueDone(doneRequestId);
  }, []);

  const isTutorialDialogue = Boolean(
    activeDialogue && activeDialogue.requestId.startsWith('tut_'),
  );
  const isTutorialCtrlLockDialogue = activeDialogue?.requestId === 'tut_2';

  const ownedHealPacks = normalizeInventoryCount(saveData?.inventory?.healPack);
  const availableHealUses = Math.min(
    ownedHealPacks,
    Math.max(0, HEAL_PACK_MAX_PER_BATTLE - usedHealCount),
  );
  const availableHealUsesRef = useRef(availableHealUses);
  availableHealUsesRef.current = availableHealUses;

  // 버프(Q)는 틸트의 전투 참여 효과라 1~3장은 숨기고, 4구역에서는 tilt.joined가 true일 때만 보인다
  const hasTiltContext = stageDef.chapter >= 4 || Boolean(hud?.rooms?.length) || hud?.tilt != null;
  const buffHidden = hasTiltContext ? !hud?.tilt?.joined : true;
  const handlePadInput = useCallback(
    (command: InputCommand) => {
      if (buffHidden && command.kind === 'button' && command.button === 'buff') return;
      if (isTutorialDialogue) {
        if (command.kind === 'button' && command.button === 'attack' && command.phase === 'press') {
          handleDialogueNext();
        }
        return;
      }
      gameRef.current?.input(command);
    },
    [isTutorialDialogue, handleDialogueNext, buffHidden],
  );

  const handleUseHealPack = useCallback(() => {
    if (
      !supportsHeal ||
      isTutorialDialogue ||
      healPendingRef.current ||
      availableHealUsesRef.current <= 0 ||
      healCooldownMsRef.current > 0
    ) {
      return;
    }
    const game = gameRef.current;
    if (!game?.useItem) return;
    healPendingRef.current = true;
    setHealPending(true);
    game.useItem('healPack');
  }, [supportsHeal, isTutorialDialogue]);

  const supplyStates: BattleSupplyState[] = supportsHeal
    ? SUPPLY_ITEMS.flatMap((def) => {
        const owned = normalizeInventoryCount(saveData?.inventory?.[def.id]);
        const used = supplyUsed[def.id];
        const active = def.id === 'shieldChip' ? shieldLeftMs : 0;
        if (owned <= 0 && used <= 0) return [];
        return [
          {
            ...def,
            availableUses: Math.min(owned, Math.max(0, (BATTLE_ITEM_MAX_PER_BATTLE[def.id] ?? 1) - used)),
            activeRemainingMs: active,
            activeTotalMs: def.id === 'shieldChip' ? SHIELD_CHIP_DURATION_MS : 0,
            pending: supplyPending[def.id] || isTutorialDialogue,
          },
        ];
      })
    : [];
  const supplyStatesRef = useRef(supplyStates);
  supplyStatesRef.current = supplyStates;

  const handleUseSupply = useCallback(
    (item: SupplyItemId) => {
      if (!supportsHeal || isTutorialDialogue || supplyPendingRef.current[item]) return;
      const state = supplyStatesRef.current.find((s) => s.id === item);
      if (!state || state.availableUses <= 0 || state.activeRemainingMs > 0) return;
      const game = gameRef.current;
      if (!game?.useItem) return;
      setSupplyPending((prev) => ({ ...prev, [item]: true }));
      game.useItem(item);
    },
    [supportsHeal, isTutorialDialogue],
  );

  // 튜토리얼 대화 중 PC Ctrl 키로 대화 넘기기 (일반 대화의 Enter 역할 대체)
  useEffect(() => {
    if (!isTutorialDialogue || pauseReason !== null || stageResult !== null || fatalError !== null) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'ControlLeft' && e.code !== 'ControlRight') return;
      e.preventDefault();
      if (!e.repeat) {
        handleDialogueNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTutorialDialogue, pauseReason, stageResult, fatalError, handleDialogueNext]);

  const handlePauseClick = useCallback(() => {
    if (stageResult || fatalError || (activeDialogue && !isTutorialDialogue)) return;
    gameRef.current?.pause('user');
    setPauseReason((prev) => prev ?? 'user');
  }, [stageResult, fatalError, activeDialogue, isTutorialDialogue]);

  const handleResumeClick = useCallback(() => {
    gameRef.current?.resume();
  }, []);

  const handleRetry = () => {
    if (onRetryStage) {
      onRetryStage(stageDef.stageId);
      return;
    }
    setStageResult(null);
    setStarResult(null);
    setResultSummary(null);
    setHud(null);
    setActiveHint(null);
    setActiveDialogue(null);
    setPauseReason(null);
    setFatalError(null);
    setUsedHealCount(0);
    setSupplyUsed(EMPTY_SUPPLY_USED);
    setSupplyPending(EMPTY_SUPPLY_PENDING);
    setShieldLeftMs(0);
    setHealCooldownMs(0);
    setHealPending(false);
    healPendingRef.current = false;
    healCooldownMsRef.current = 0;
    pendingStartRef.current = false;
    startedRef.current = false;
    setSessionKey((prev) => prev + 1);
  };

  const handleNextStage = (nextStageId: string) => {
    setStageResult(null);
    setResultSummary(null);
    onSelectStage?.(nextStageId);
  };

  const padCooldowns = useMemo(() => mapHudCooldowns(hud), [hud]);
  const disabledButtons = hud?.disabledButtons ?? [];
  const lockedButtons = hud?.lockedButtons ?? [];
  const activeCompanion = hud ? hud.activeCompanion : (stageCompanions[0] ?? 'log');

  const hp = hud ? hud.lucid.hp : 100;
  const hpMax = hud ? Math.max(1, hud.lucid.hpMax) : 100;
  const spValue = hud?.sp?.value ?? 0;
  const spMax = hud?.sp?.max ?? 100;
  const ultimateReady = Boolean(
    hud?.sp?.ultimateReady && activeDialogue === null && stageResult === null && fatalError === null,
  );
  const ultimateDisabled =
    disabledButtons.includes('ultimate') || lockedButtons.includes('ultimate');
  const minimap = hud?.minimap ?? null;
  const hasMinimap = Boolean(minimap && minimap.length > 0);
  const bossExtras = useMemo(
    () =>
      hud?.boss
        ? getBossHudExtras(hud.boss)
        : { overheat: null, gimmick: null, telegraph: null },
    [hud?.boss],
  );
  const hasBossExtras = Boolean(
    hud?.boss &&
      (bossExtras.overheat !== null || bossExtras.gimmick !== null || bossExtras.telegraph !== null),
  );
  const stage55Hud = useMemo(() => getStage55Hud(hud), [hud]);
  const showBossSubHud = stageResult === null && (hasBossExtras || stage55Hud !== null);
  const resolvedPortraitDrawer = resolveDrawAvatarPortrait(drawAvatarPortraitFn);
  const resolvedObjective = useMemo(
    () => resolveStageObjective(resolvedStageId, hud),
    [resolvedStageId, hud],
  );
  const waveTotal = WAVE_TOTALS[resolvedStageId] ?? 0;
  const progressLabel = PROGRESS_LABELS[resolvedStageId];
  const waveLabel = progressLabel
    ? hud
      ? progressLabel(hud.stageProgress)
      : null
    : waveTotal > 0 && hud && hud.stageProgress > 0
      ? `웨이브 돌파 ${Math.max(1, Math.min(waveTotal, Math.round(hud.stageProgress * waveTotal)))} / ${waveTotal}`
      : null;

  const dialogueLine = activeDialogue
    ? activeDialogue.script.lines[activeDialogue.lineIndex] ?? null
    : null;
  const dialogueMeta = dialogueLine ? getSpeakerMeta(dialogueLine.speaker) : null;
  const dialogueStandeeUrl = dialogueLine ? getSpeakerStandeeUrl(dialogueLine.speaker) : null;
  // 전신 이미지가 있으면 대화창 안 작은 초상은 빼고 옆에 세운다
  const dialoguePortraitUrl =
    dialogueLine && !dialogueStandeeUrl ? getSpeakerPortraitUrl(dialogueLine.speaker) : null;

  const showPauseOverlay =
    pauseReason !== null &&
    (activeDialogue === null || isTutorialDialogue) &&
    stageResult === null &&
    fatalError === null;

  const resultOutcome: 'clear' | 'fail' | null = stageResult
    ? stageResult.outcome === 'clear'
      ? 'clear'
      : 'fail'
    : null;
  useEffect(() => {
    onResultChange?.(resultOutcome);
  }, [resultOutcome, onResultChange]);
  useEffect(() => {
    return () => {
      onResultChange?.(null);
    };
  }, [onResultChange]);

  useEffect(() => {
    onPauseMenuChange?.(showPauseOverlay);
    return () => {
      onPauseMenuChange?.(false);
    };
  }, [showPauseOverlay, onPauseMenuChange]);
  const padPaused =
    pauseReason !== null ||
    (activeDialogue !== null && !isTutorialDialogue) ||
    stageResult !== null ||
    fatalError !== null;

  // 방어 칩 6초 지속 카운트다운 (정지 중에는 멈춤)
  useEffect(() => {
    if (shieldLeftMs <= 0 || padPaused) return;
    const id = window.setInterval(() => {
      setShieldLeftMs((prev) => Math.max(0, prev - 100));
    }, 100);
    return () => window.clearInterval(id);
  }, [shieldLeftMs > 0, padPaused]);

  // 회복팩 10초 쿨타임 카운트다운 (일시정지·대화·결과창 중에는 멈춤)
  useEffect(() => {
    if (healCooldownMs <= 0 || padPaused) return;
    const id = window.setInterval(() => {
      setHealCooldownMs((prev) => {
        const next = Math.max(0, prev - 100);
        healCooldownMsRef.current = next;
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [healCooldownMs > 0, padPaused]);

  const effectiveDisabledButtons = useMemo(() => {
    if (isTutorialDialogue) {
      return ['jump', 'dash', 'skill1', 'skill2', 'skill3', 'buff', 'ultimate'] as const;
    }
    return disabledButtons;
  }, [isTutorialDialogue, disabledButtons]);
  const stickDisabled =
    isTutorialDialogue ||
    (disabledButtons.includes('jump') && disabledButtons.includes('dash'));
  const padActiveHint =
    activeDialogue && !isTutorialCtrlLockDialogue ? null : activeHint;
  // PC 키보드 조작 (화살표·Alt·Ctrl·A/S/D·F·Shift·Q·E 회복)
  useKeyboardControls(handlePadInput, !padPaused && !isTutorialDialogue, {
    onHeal: handleUseHealPack,
    onSupply: handleUseSupply,
  });

  // Escape 키 → 일시정지 / 재개 토글
  useEffect(() => {
    if (stageResult !== null || fatalError !== null || (activeDialogue !== null && !isTutorialDialogue)) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        return;
      }
      e.preventDefault();
      if (showPauseOverlay) {
        handleResumeClick();
      } else {
        handlePauseClick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stageResult, fatalError, activeDialogue, isTutorialDialogue, showPauseOverlay, handlePauseClick, handleResumeClick]);

  const healPackState = supportsHeal
    ? {
        availableUses: availableHealUses,
        cooldownRemainingMs: healCooldownMs,
        cooldownTotalMs: HEAL_PACK_COOLDOWN_MS,
        pending: healPending || isTutorialDialogue,
      }
    : null;


  const displayedCurrency = resultSummary
    ? resultSummary.appliedRewards.currency
    : (stageResult?.rewards?.currency ?? 0);
  const displayedAp = resultSummary
    ? resultSummary.appliedRewards.ap
    : (stageResult?.rewards?.ap ?? 0);
  const isRepeatClear = Boolean(
    stageResult?.outcome === 'clear' && resultSummary && !resultSummary.isFirstClear,
  );
  const canGoNextStage = Boolean(
    nextStage &&
      onSelectStage &&
      (stageResult?.outcome === 'clear' ||
        isStageUnlocked(nextStage.stageId, saveData?.story.clearedStages ?? [])),
  );

  return (
    <main
      className={`rt-battle-screen ${hasMinimap ? 'rt-battle-screen--with-minimap' : ''} ${isPcBattle ? 'rt-battle-screen--pc' : ''}`.trim()}
      aria-label="전투 화면"
      data-pc-battle={isPcBattle ? 'true' : 'false'}
    >
      <CyberBackground />

      {/* ① 상단 바 (모바일 전용) */}
      {!isPcBattle && (
        <BattleTopBar
          avatar={avatar}
          assetBaseUrl={assetBaseUrl}
          drawAvatarPortraitFn={resolvedPortraitDrawer}
          statusEffects={hud?.statusEffects ?? []}
          currencyGained={hud?.currencyGained ?? 0}
          stageLabel={stageLabelOverride ?? stageDef.shortLabel}
          waveLabel={waveLabel}
          objective={resolvedObjective}
          activeCompanion={activeCompanion}
          onPauseClick={handlePauseClick}
        />
      )}

      {/* ② 게임 화면 (모바일: 가로 전체 1.42 비율 / PC: 창 전체 16:9 비율 유지 + PC HUD를 캔버스 기준으로 배치) */}
      <section
        className={`rt-battle-stage ${isPcBattle ? 'rt-battle-stage--pc' : ''} ${showBossSubHud ? 'rt-battle-stage--has-boss-subhud' : ''} ${dialogueLine?.effect ? `rt-prologue--fx-${dialogueLine.effect}` : ''}`.trim()}
        aria-label="전투 게임 화면 영역"
        data-testid={isPcBattle ? 'pc-battle-frame' : undefined}
      >
        <div
          ref={canvasHostRef}
          className="rt-battle-stage__canvas-host"
          data-testid="battle-canvas-host"
        />

        {stageResult === null ? <Zone5Overlay hud={hud} /> : null}

        {showBossSubHud ? (
          <div
            className={`rt-boss-subhud ${isPcBattle ? 'rt-boss-subhud--pc' : ''} ${!hud?.boss ? 'rt-boss-subhud--no-boss' : ''}`.trim()}
            data-testid="boss-subhud"
          >
            {hasBossExtras && bossExtras.overheat !== null ? (
              <div
                className={`rt-step rt-glass rt-boss-overheat ${bossExtras.overheat >= 0.75 ? 'is-high' : ''}`.trim()}
                data-testid="boss-overheat-bar"
                data-high={bossExtras.overheat >= 0.75 ? 'true' : 'false'}
                role="meter"
                aria-label={`보스 과열 ${Math.round(bossExtras.overheat * 100)}%`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(bossExtras.overheat * 100)}
              >
                <span className="rt-arcade rt-boss-overheat__label">OVERHEAT</span>
                <div className="rt-boss-overheat__track" aria-hidden="true">
                  <span
                    className="rt-boss-overheat__fill"
                    style={{ width: `${Math.round(bossExtras.overheat * 100)}%` }}
                  />
                </div>
                <span className="rt-arcade rt-boss-overheat__val">
                  {Math.round(bossExtras.overheat * 100)}%
                </span>
              </div>
            ) : null}

            {hasBossExtras && bossExtras.gimmick ? (
              <div
                className={`rt-step rt-glass rt-boss-gimmick ${bossExtras.gimmick.urgent ? 'is-urgent' : ''}`.trim()}
                data-testid="boss-gimmick-banner"
                data-urgent={bossExtras.gimmick.urgent ? 'true' : 'false'}
              >
                <div className="rt-boss-gimmick__row">
                  <span className="rt-boss-gimmick__dot" aria-hidden="true" />
                  <span className="rt-boss-gimmick__label">{bossExtras.gimmick.label}</span>
                </div>
                {typeof bossExtras.gimmick.progress === 'number' ? (
                  <div className="rt-boss-gimmick__bar" aria-hidden="true">
                    <span
                      className="rt-boss-gimmick__fill"
                      style={{ width: `${Math.round(bossExtras.gimmick.progress * 100)}%` }}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {hasBossExtras && bossExtras.telegraph
              ? (() => {
                  const hintKey = bossExtras.telegraph.hint ?? 'warn';
                  const meta = TELEGRAPH_HINT_META[hintKey];
                  return (
                    <div
                      className={`rt-step rt-glass rt-boss-telegraph rt-boss-telegraph--${hintKey}`}
                      data-testid="boss-telegraph-banner"
                      data-hint={hintKey}
                      role="status"
                    >
                      <span className="rt-boss-telegraph__badge">
                        <i aria-hidden="true">{meta.icon}</i>
                        {meta.text}
                      </span>
                      <span className="rt-boss-telegraph__label">
                        {bossExtras.telegraph.label}
                      </span>
                    </div>
                  );
                })()
              : null}

            {stage55Hud ? (
              <div className="rt-s55-hud" data-testid="stage55-hud">
                <div
                  className={`rt-step rt-glass rt-s55-bar ${stage55Hud.cracks.count >= stage55Hud.cracks.warn ? 'is-warn' : ''}`.trim()}
                >
                  <span
                    className="rt-s55-bar__count"
                    data-testid="stage55-cracks-counter"
                    data-warn={stage55Hud.cracks.count >= stage55Hud.cracks.warn ? 'true' : 'false'}
                  >
                    균열 <b>{stage55Hud.cracks.count}</b> / {stage55Hud.cracks.max}
                  </span>
                  <div
                    className="rt-s55-map"
                    data-testid="stage55-crack-minimap"
                    role="img"
                    aria-label={`5-5 균열 위치 미니맵 (균열 ${stage55Hud.cracks.count}개)`}
                  >
                    <span className="rt-s55-map__line" aria-hidden="true" />
                    {stage55Hud.marks.map((mark, idx) => {
                      const pct = Math.max(
                        2,
                        Math.min(98, (mark.x / Math.max(1, stage55Hud.world)) * 100),
                      );
                      return (
                        <span
                          key={`${mark.x}-${mark.y ?? 0}-${idx}`}
                          className={`rt-s55-map__dot ${mark.core ? 'rt-s55-map__dot--core' : 'rt-s55-map__dot--crack'}`}
                          style={{ left: `${pct.toFixed(2)}%` }}
                          data-testid="stage55-minimap-crack"
                          data-core={mark.core ? 'true' : 'false'}
                          aria-hidden="true"
                        />
                      );
                    })}
                    <span
                      className="rt-s55-map__dot rt-s55-map__dot--lucid"
                      style={{
                        left: `${Math.max(2, Math.min(98, (stage55Hud.lucidX / Math.max(1, stage55Hud.world)) * 100)).toFixed(2)}%`,
                      }}
                      data-testid="stage55-minimap-lucid"
                      aria-hidden="true"
                    />
                  </div>
                </div>
                {stage55Hud.say ? (
                  <div
                    className="rt-step rt-glass rt-s55-say"
                    data-testid="stage55-null-say"
                    role="status"
                  >
                    <span className="rt-arcade rt-s55-say__tag">NULL</span>
                    <span className="rt-s55-say__text">{stage55Hud.say}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {isPcBattle ? (
          <PcBattleHud
            hud={hud}
            stageLabel={stageLabelOverride ?? stageDef.shortLabel}
            waveLabel={waveLabel}
            objective={resolvedObjective}
            activeCompanion={activeCompanion}
            cooldowns={padCooldowns}
            disabledButtons={effectiveDisabledButtons}
            lockedButtons={lockedButtons}
            buffHidden={buffHidden}
            ultimateReady={ultimateReady}
            ultimateDisabled={ultimateDisabled}
            healPack={healPackState}
            paused={padPaused}
            hideStageOverlays={stageResult !== null}
            activeHint={padActiveHint}
            previewLostFloat={previewLostFloat}
            onInput={handlePadInput}
            onHeal={handleUseHealPack}
            supplies={supplyStates}
            onUseSupply={handleUseSupply}
            onPauseClick={handlePauseClick}
          />
        ) : (
          <>
            {hud?.boss && stageResult === null ? <BossHpBar boss={hud.boss} /> : null}

            {hud?.rooms && hud.rooms.length > 0 && stageResult === null ? (
              <RoomMinimapQuest
                room={hud.room}
                rooms={hud.rooms}
                quest={hud.quest ?? null}
                questLost={hud.questLost ?? 0}
                hasBoss={Boolean(hud.boss)}
                previewLostFloat={previewLostFloat}
              />
            ) : null}
          </>
        )}

        {activeDialogue && <div className="rt-battle-stage__talk-dim" aria-hidden="true" />}

        {dialogueLine?.effect && (
          <div
            key={`${activeDialogue?.requestId}-${activeDialogue?.lineIndex}-${dialogueLine.effect}`}
            className={`rt-story-fx rt-story-fx--${dialogueLine.effect}`}
            aria-hidden="true"
          />
        )}

      </section>

      {/* ②' 대화창: 모바일은 게임 화면 아래 경계, PC는 화면 가운데 하단 */}
      <div className={`rt-battle-talk-anchor ${isPcBattle ? 'rt-battle-talk-anchor--pc' : ''}`.trim()}>
        {activeDialogue && dialogueLine && dialogueMeta && (
          <div
            className={`rt-battle-dialogue-layer ${dialogueStandeeUrl ? 'rt-battle-dialogue-layer--standee' : ''}`.trim()}
            data-testid="battle-dialogue-layer"
          >
            {dialogueStandeeUrl && (
              <img
                key={dialogueLine.speaker}
                className="rt-battle-dialogue-layer__standee"
                src={dialogueStandeeUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
            )}
            <DialogBox
              key={`${activeDialogue.requestId}-${activeDialogue.lineIndex}`}
              speakerName={dialogueMeta.name}
              speakerColor={dialogueMeta.color}
              tone={dialogueMeta.tone}
              expression={dialogueLine.expression}
              portraitUrl={dialoguePortraitUrl}
              indicatorLabel={isTutorialCtrlLockDialogue ? 'CTRL ▼' : '▼'}
              requireExternalAdvance={isTutorialCtrlLockDialogue}
              text={formatStoryLineText(dialogueLine.text, {
                realName: saveData?.profile.realName ?? null,
                trueEndingUnlocked: saveData?.flags.trueEndingUnlocked ?? false,
              })}
              onNext={handleDialogueNext}
            />
          </div>
        )}
      </div>

      {/* ③ 게이지 띠 · ④ 패드 · ⑤ 하단 미니맵 (모바일 전용) */}
      {!isPcBattle && (
        <>
          <BattleGaugeStrip
            hp={hp}
            hpMax={hpMax}
            spValue={spValue}
            spMax={spMax}
            ultimateReady={ultimateReady}
            ultimateDisabled={ultimateDisabled}
            activeCompanion={activeCompanion}
            activeHint={activeDialogue ? null : activeHint}
            paused={padPaused}
            onInput={handlePadInput}
          />

          <section
            className={`rt-battle-pad-zone ${!hasMinimap ? 'rt-battle-pad-zone--safe-bottom' : ''}`.trim()}
            aria-label="하단 게임패드 영역"
          >
            <BattlePad
              companionId={activeCompanion}
              cooldowns={padCooldowns}
              disabledButtons={[...effectiveDisabledButtons]}
              lockedButtons={lockedButtons}
              // 점프는 스틱 위로(모바일)·Alt(PC). 점프 버튼은 없앰 (인선 2026-12-17)
              hiddenButtons={buffHidden ? ['buff', 'jump'] : ['jump']}
              stickJump
              buff={hud?.buff ?? null}
              tiltBuff={hud?.tilt ?? null}
              portalNear={hud?.portals?.near ?? null}
              activeHint={padActiveHint}
              paused={padPaused}
              stickDisabled={stickDisabled}
              healPack={healPackState}
              onHeal={handleUseHealPack}
              supplies={supplyStates}
              onUseSupply={handleUseSupply}
              onInput={handlePadInput}
            />
          </section>

          <BattleMinimap minimap={minimap} activeCompanion={activeCompanion} />
        </>
      )}

      <WindowPresence open={showPauseOverlay} exitMs={200}>
        <div className="rt-battle-overlay" role="dialog" aria-modal="true" aria-label="일시정지">
          <GlassPanel variant="elevated" hudCorners className="rt-battle-overlay__card">
            <p className="rt-section-title" style={{ marginBottom: 4 }}>
              PAUSED
            </p>
            <h2 className="rt-battle-overlay__title">일시정지</h2>
            <p className="rt-battle-overlay__desc">{describePauseReason(pauseReason)}</p>
            {isPcEnv && (
              <div className="rt-setting-row rt-battle-overlay__setting" data-testid="pause-pc-battle-row">
                <div>
                  <strong>PC 큰 화면 전투</strong>
                  <small>{pcBattlePref ? '큰 화면 + PC 전용 HUD' : '모바일 세로 틀 + 가상 패드'}</small>
                </div>
                <Button
                  variant={pcBattlePref ? 'primary' : 'default'}
                  data-testid="pause-pc-battle-toggle"
                  onClick={() => setPcBattlePref(!pcBattlePref)}
                >
                  {pcBattlePref ? '켜짐' : '꺼짐'}
                </Button>
              </div>
            )}
            <div className="rt-card-stack" style={{ width: '100%', marginTop: 6 }}>
              <Button variant="primary" size="lg" fullWidth sfx="back" onClick={handleResumeClick}>
                계속하기
              </Button>
              <Button variant="default" fullWidth sfx="none" onClick={() => onNavigate('/field')}>
                나가기
              </Button>
            </div>
          </GlassPanel>
        </div>
      </WindowPresence>

      {fatalError && (
        <div className="rt-battle-overlay" role="alertdialog" aria-modal="true" aria-label="전투 오류">
          <GlassPanel variant="elevated" hudCorners className="rt-battle-overlay__card">
            <p className="rt-section-title" style={{ color: 'var(--rt-danger)', marginBottom: 4 }}>
              ERROR
            </p>
            <h2 className="rt-battle-overlay__title">
              {fatalIsRuntime ? '전투에 문제가 생겼어요' : '전투를 시작할 수 없어요'}
            </h2>
            <p className="rt-battle-overlay__desc">{fatalError}</p>
            <div className="rt-card-stack" style={{ width: '100%', marginTop: 6 }}>
              <Button variant="primary" fullWidth onClick={handleRetry}>
                {fatalIsRuntime ? '다시 시작' : '다시 시도'}
              </Button>
              <Button variant="default" fullWidth sfx="none" onClick={() => onNavigate('/field')}>
                나가기
              </Button>
            </div>
          </GlassPanel>
        </div>
      )}

      {stageResult && starResult && (
        <StageResultModal
          key={stageResult.resultId}
          outcome={stageResult.outcome === 'clear' ? 'clear' : 'fail'}
          stageLabel={`ZONE ${String(stageDef.chapter).padStart(2, '0')} · ${stageDef.title}`}
          star={starResult}
          currency={displayedCurrency}
          ap={displayedAp}
          affection={
            resultSummary
              ? resultSummary.appliedRewards.affection
              : (stageResult.rewards?.affection ?? {})
          }
          bonusAp={resultSummary?.bonusAp ?? 0}
          isRepeatClear={isRepeatClear}
          progressLabel={waveLabel}
          nextLabel={canGoNextStage && nextStage ? nextStage.shortLabel : null}
          onNext={
            canGoNextStage && nextStage ? () => handleNextStage(nextStage.stageId) : undefined
          }
          onRetry={handleRetry}
          onField={() => onNavigate('/field')}
          onHome={() => onNavigate('/home')}
          onUpgrade={() => onNavigate('/upgrade')}
        />
      )}
    </main>
  );
}
