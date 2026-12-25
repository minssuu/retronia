import { BATTLE_RUNTIME_ERROR } from './battleRuntimeError';
import { BUILD_QS } from "./buildId";
import { lucidQs } from "./lucidAppearance";
import { releaseIframe } from "./releaseIframe";
import { createSfxVolumeSync } from '@/app/stageSfxVolume';
import { mapBossHud, type BossStateRaw } from '@/app/bossHud';
import { createStageHealBridge, isBattleItem, type HealedMessage } from '@/app/stageHealBridge';
import { extractUpgradeTreeFromBundle } from '@/app/upgrade/skillTree';
import type {
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  HudSnapshot,
  StageObjectiveSnapshot,
  StageResult,
} from '@/shared/game-interface';

/**
 * 1-2 전투(눈 절벽): 1-2 본편(public/stage12, Log-Sprites/web_export_12.py 로 내보냄)을
 * 1-1·2-1과 같은 iframe + postMessage 방식으로 띄운다.
 * - 잡몹 3·4·5 웨이브 → 중앙 2층 균열 정화로 클리어. 로그 동행(A/S), 사다리·밧줄 등반, 아래로 발판 통과.
 * - 등반 범위에서 위 입력과 함께 온 점프는 본편 쪽 연결 코드가 무시한다(스틱 점프와 충돌 방지).
 */
export const STAGE12_KILL_CURRENCY = 3;
export const STAGE12_BASE_CURRENCY = 35;
export const STAGE12_TOTAL_WAVES = 3;

const COOL_TOTAL = { dash: 1200, buff: 20000, logSkill1: 6000, logSkill2: 4000 } as const;
const BUFF_MS = 8000;
const SP_MAX = 100;

export interface Stage12StateMessage {
  hp: number;
  hpMax?: number;
  up?: { cdLog?: number; cdCrack?: number; buff?: number; dashCut?: number } | null;
  sp: number;
  buff?: number;
  dash: number;
  /** [A대기, S대기] (초) */
  cd: number[];
  px: number;
  cam: number;
  W: number;
  world: number;
  enemies: number[];
  wave: number;
  kills: number;
  crack?: { open?: boolean; done?: boolean; x?: number } | null;
  near?: boolean;
  objective?: StageObjectiveSnapshot | null;
  climb?: 'none' | 'near' | 'on';
  /** 1-3~1-5: 웨이브 대신 진행률 0~1 (균열 닫은 수, 룬석 점령 수, 보스 깎은 비율) */
  progress?: number;
  /** 보스 스테이지(1-5, 2-5): 보스 체력·페이즈 */
  boss?: BossStateRaw | null;
}

export interface Stage12EndMessage {
  win: boolean;
  kills: number;
  wave: number;
  hpLeft: number;
}

type Handler = (event: never) => void;

const ms = (sec: number | undefined) =>
  Math.max(0, Math.round((Number.isFinite(sec) ? (sec as number) : 0) * 1000));

export function mapStage12StateToHud(s: Stage12StateMessage, useProgress = false): HudSnapshot {
  const cdLog = s.up?.cdLog ?? 1;
  const cooldowns: HudSnapshot['cooldowns'] = {
    jump: { remainingMs: 0, totalMs: 0 },
    dash: {
      remainingMs: ms(s.dash),
      totalMs: Math.round(COOL_TOTAL.dash - (s.up?.dashCut ?? 0) * 1000),
    },
    attack: { remainingMs: 0, totalMs: 0 },
    skill1: { remainingMs: ms(s.cd[0]), totalMs: Math.round(COOL_TOTAL.logSkill1 * cdLog) },
    skill2: { remainingMs: ms(s.cd[1]), totalMs: Math.round(COOL_TOTAL.logSkill2 * cdLog) },
    skill3: { remainingMs: 0, totalMs: 0 },
    buff: { remainingMs: 0, totalMs: COOL_TOTAL.buff },
  };
  const buff =
    (s.buff ?? 0) > 0
      ? { remainingMs: ms(s.buff), totalMs: BUFF_MS + Math.round((s.up?.buff ?? 0) * 1000) }
      : null;
  const wave = Math.max(0, Math.min(STAGE12_TOTAL_WAVES, Math.round(s.wave)));
  const crack = s.crack;
  const markers =
    crack && crack.open && typeof crack.x === 'number'
      ? [{ x: Math.round(crack.x), kind: 'gate' as const, cleared: !!crack.done }]
      : [];
  return {
    lucid: { hp: Math.max(0, Math.round(s.hp)), hpMax: Math.round(s.hpMax ?? 100) },
    companions: [],
    cooldowns,
    // 1-2에는 합동기(D)가 없다. 버프 버튼은 4장 전까지 화면에서 숨긴다.
    disabledButtons: ['skill3'],
    lockedButtons: [],
    buff,
    sp: { value: Math.round(s.sp), max: SP_MAX, ultimateReady: s.sp >= SP_MAX },
    statusEffects: [],
    minimap: {
      length: Math.round(s.world),
      lucidX: Math.round(s.px),
      view: { left: Math.round(s.cam), right: Math.round(s.cam + s.W) },
      companionX: null,
      enemies: s.enemies.map(Math.round),
      markers,
    },
    currencyGained: Math.max(0, Math.round(s.kills)) * STAGE12_KILL_CURRENCY,
    activeCompanion: 'log',
    stageProgress: useProgress
      ? Math.max(0, Math.min(1, Number.isFinite(s.progress) ? (s.progress as number) : 0))
      : wave / STAGE12_TOTAL_WAVES,
    ...(s.objective ? { objective: s.objective } : {}),
  };
}

/** 1구역 본편(루시드 + 로그) 공통 설정. 1-2 웨이브, 1-3 균열 3개, 1-4 룬석 점령, 1-5 보스 — 연결 방식은 같다. */
export interface LogStageConfig {
  key: '12' | '13' | '14' | '15' | '16';
  baseCurrency: number;
  /** 웨이브 대신 progress(0~1)를 진행률로 쓴다 */
  useProgress: boolean;
}

export const createLogStageGame = (cfg: LogStageConfig): CreateGame => (container, options) => {
  const handlers = new Map<GameEventName, Set<Handler>>();
  const emit = <K extends GameEventName>(name: K, event: GameEventMap[K]) => {
    for (const h of handlers.get(name) ?? []) (h as (e: GameEventMap[K]) => void)(event);
  };

  const iframe = document.createElement('iframe');
  iframe.title = '전투 화면';
  iframe.src = `${import.meta.env.BASE_URL}stage${cfg.key}/index.html?zoom=1${BUILD_QS}${lucidQs(options.avatar?.appearanceId)}`;
  iframe.tabIndex = -1;
  iframe.setAttribute('allow', 'autoplay; fullscreen');
  Object.assign(iframe.style, {
    width: '100%',
    height: '100%',
    border: '0',
    display: 'block',
    pointerEvents: 'none',
  });
  container.appendChild(iframe);

  const startedAt = Date.now();
  let state: 'loading' | 'ready' | 'running' | 'paused' | 'finished' | 'destroyed' = 'loading';
  let lastHud = '';
  let hintShown = false;
  let sp = 0;

  const post = (data: object) => {
    try {
      iframe.contentWindow?.postMessage({ source: 'retronia-host', ...data }, '*');
    } catch {
      /* 정리 중이면 무시 */
    }
  };
  const syncSfxVolume = createSfxVolumeSync(post);
  const heal = createStageHealBridge(post, (ev) => emit('itemUsed', ev));

  const stage = options.data.stage as
    | {
        rewards?: GameEventMap['result']['rewards'];
        joinedCompanions?: GameEventMap['result']['joinedCompanions'];
      }
    | undefined;
  const upgradeTree = extractUpgradeTreeFromBundle(options.data.skills);

  const hud = (s: Stage12StateMessage) => {
    sp = s.sp;
    const snapshot = { ...mapStage12StateToHud(s, cfg.useProgress), boss: mapBossHud(cfg.key, s.boss) };
    const key = JSON.stringify(snapshot);
    if (key !== lastHud) {
      lastHud = key;
      emit('hud', snapshot);
    }
    const near = !!s.near;
    if (near !== hintShown) {
      hintShown = near;
      emit('hint', {
        hintId: 'h_purify',
        target: 'attack',
        text: '공격 버튼을 눌러 균열을 정화하세요',
        show: near,
      });
    }
  };

  const finish = (end: Stage12EndMessage) => {
    if (state === 'finished' || state === 'destroyed') return;
    state = 'finished';
    if (hintShown) emit('hint', { hintId: 'h_purify', target: 'attack', text: '', show: false });
    const base = stage?.rewards ?? {
      currency: cfg.baseCurrency,
      ap: 1,
      affection: {},
      itemIds: [],
    };
    const result: StageResult = {
      resultId: `s${cfg.key}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      stageId: options.stageId,
      outcome: end.win ? 'clear' : 'fail',
      elapsedMs: Date.now() - startedAt,
      seenEventIds: [],
      joinedCompanions: end.win ? (stage?.joinedCompanions ?? []) : [],
    };
    if (end.win) {
      result.rewards = {
        currency: base.currency + Math.max(0, Math.round(end.kills)) * STAGE12_KILL_CURRENCY,
        ap: base.ap,
        affection: base.affection ?? {},
        itemIds: base.itemIds ?? [],
      };
    }
    emit('result', result);
  };

  const onMessage = (e: MessageEvent) => {
    if (e.source !== iframe.contentWindow || state === 'destroyed') return;
    const d = e.data as
      | ({ source?: string; kind?: string } & Partial<Stage12StateMessage & Stage12EndMessage>)
      | null;
    if (!d || d.source !== `retronia-stage${cfg.key}`) return;
    if (d.kind === 'ready' && state === 'loading') {
      state = 'ready';
      syncSfxVolume();
      post({ kind: 'upgrades', tree: upgradeTree });
      emit('ready', { stageId: options.stageId });
    } else if (d.kind === 'state' && state !== 'finished') {
      syncSfxVolume();
      hud(d as Stage12StateMessage);
    } else if (d.kind === 'healed' || d.kind === 'itemDone') {
      heal.handleMessage(d as HealedMessage);
    } else if (d.kind === 'end') {
      finish(d as Stage12EndMessage);
    } else if (d.kind === 'fatal' && state !== 'finished') {
      // 전투 안 안전장치(__guard): 오류가 2초쯤 이어져 스스로 멈췄다
      emit('error', { code: 'RUNTIME', message: BATTLE_RUNTIME_ERROR, fatal: true });
    }
  };
  window.addEventListener('message', onMessage);

  const game: GameInstance = {
    start() {
      if (state !== 'ready') return;
      state = 'running';
      post({ kind: 'start' });
    },
    pause(reason) {
      if (state !== 'running') return;
      state = 'paused';
      post({ kind: 'pause' });
      emit('paused', { reason });
    },
    resume() {
      if (state !== 'paused') return;
      state = 'running';
      post({ kind: 'resume' });
      emit('resumed', {});
    },
    resize() {
      /* iframe 이 영역을 꽉 채운다 */
    },
    input(command) {
      if (state !== 'running') return;
      if (command.kind === 'axis') {
        post({ kind: 'axis', x: command.x, y: command.y });
        return;
      }
      if (command.button === 'skill3') return;
      if (command.button === 'ultimate' && command.phase === 'press' && sp < SP_MAX) return;
      post({ kind: 'button', button: command.button, phase: command.phase });
    },
    useItem(item) {
      if (state !== 'running' || !isBattleItem(item)) return;
      heal.requestItem(item);
    },
    dialogueDone() {
      /* 1-2 본편에는 대화가 없다 */
    },
    destroy() {
      state = 'destroyed';
      heal.destroy();
      window.removeEventListener('message', onMessage);
      handlers.clear();
      releaseIframe(iframe);
    },
    on(name, handler) {
      const set = handlers.get(name) ?? new Set<Handler>();
      set.add(handler as Handler);
      handlers.set(name, set);
      return () => set.delete(handler as Handler);
    },
  };
  return game;
};

export const createStage12Game = createLogStageGame({
  key: '12',
  baseCurrency: STAGE12_BASE_CURRENCY,
  useProgress: false,
});
export const createStage13Game = createLogStageGame({ key: '13', baseCurrency: 40, useProgress: true });
export const createStage14Game = createLogStageGame({ key: '14', baseCurrency: 45, useProgress: true });
// 2026-12-18 1구역 개편: stage15 = 1-4 얼어붙은 동굴(수정 등불), stage16 = 1-5 잠든 기사의 성(보스)
export const createStage15Game = createLogStageGame({ key: '15', baseCurrency: 55, useProgress: true });
export const createStage16Game = createLogStageGame({ key: '16', baseCurrency: 55, useProgress: true });
