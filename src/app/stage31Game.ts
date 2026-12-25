import { BATTLE_RUNTIME_ERROR } from "./battleRuntimeError";
import { BUILD_QS } from "./buildId";
import { lucidQs } from "./lucidAppearance";
import { releaseIframe } from "./releaseIframe";
import { createSfxVolumeSync } from "@/app/stageSfxVolume";
import { mapBossHud, type BossStateRaw } from "@/app/bossHud";
import { createStageHealBridge, isBattleItem, type HealedMessage } from "@/app/stageHealBridge";
import { extractUpgradeTreeFromBundle } from "@/app/upgrade/skillTree";
import type {
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  HudSnapshot,
  StageObjectiveSnapshot,
  StageResult,
} from "@/shared/game-interface";

/**
 * 3-1 전투(중앙 열람홀): 3-1 본편(public/stage31, Log-Sprites/web_export_31.py 로 내보냄)을
 * 2-1과 같은 iframe + postMessage 방식으로 띄운다.
 * - 잡몹 4·5·6 웨이브 → 홀로그램 콘솔 앞 균열 정화 → 열람홀 복구 연출 후 클리어.
 * - 로그·크랙 교대 스킬(A/S), 합동기(D), 필살기(F). 버프(Q)는 4장 전이라 없음.
 * - 캐시: 1웨이브 뒤 합류, 배리어·드론 자동 지원(버튼 없음).
 */
export const STAGE31_KILL_CURRENCY = 3;
export const STAGE31_BASE_CURRENCY = 40;
export const STAGE31_TOTAL_WAVES = 3;

const COOL_TOTAL = {
  dash: 1200,
  buff: 20000,
  skill3: 8000,
  crackSkill1: 4000,
  crackSkill2: 3000,
  logSkill1: 6000,
  logSkill2: 4000,
} as const;

const BUFF_MS = 8000;
const SP_MAX = 100;

export interface Stage31StateMessage {
  hp: number;
  objective?: StageObjectiveSnapshot | null;
  /** 루시드 최대 체력(강화 반영). 예전 빌드엔 없음 */
  hpMax?: number;
  /** 강화 배율: 재사용 대기(로그·크랙), 버프 추가 초 */
  up?: {
    cdLog?: number;
    cdCrack?: number;
    buff?: number;
    dashCut?: number;
  } | null;
  sp: number;
  buff: number;
  dash: number;
  /** [A대기, S대기, Q대기, D대기] (초 단위) */
  cd: [number, number, number, number];
  /** true면 다음 A/S 담당이 크랙, false면 로그. 생략 시 크랙 기준 */
  nextSkill?: boolean;
  px: number;
  cam: number;
  W: number;
  world: number;
  enemies: number[];
  wave: number;
  kills: number;
  /** 3-2·3-3: 웨이브 대신 진행률 0~1 */
  progress?: number;
  crack?: { open?: boolean; done?: boolean; x?: number } | null;
  near?: boolean;
  climb?: "none" | "near" | "on";
  cache?: {
    joined?: boolean;
    barrier?: number;
    nextBarrier?: number;
    emergencyUsed?: boolean;
  } | null;
}

export interface Stage31EndMessage {
  win: boolean;
  kills: number;
  wave: number;
  hpLeft: number;
  /** 5-5만 보낸다. */
  cracksMax?: number;
}

type Handler = (event: never) => void;

const CACHE_HINT = "h_cache_join";
export const CACHE_JOIN_TEXT = "캐시 합류! 배리어와 드론으로 자동 지원해요";

const ms = (sec: number) =>
  Math.max(0, Math.round((Number.isFinite(sec) ? sec : 0) * 1000));

export function mapStage31StateToHud(
  s: Stage31StateMessage,
  hpMax = 132,
  useProgress = false,
): HudSnapshot {
  const crackNext = s.nextSkill !== false;
  const cd0 = s.cd[0] ?? 0;
  const cd1 = s.cd[1] ?? 0;
  const cd2 = s.cd[2] ?? 0;
  const cd3 = s.cd[3] ?? 0;
  const cdLog = s.up?.cdLog ?? 1;
  const cdCrack = s.up?.cdCrack ?? 1;

  const cooldowns: HudSnapshot["cooldowns"] = {
    jump: { remainingMs: 0, totalMs: 0 },
    dash: {
      remainingMs: ms(s.dash),
      totalMs: Math.round(COOL_TOTAL.dash - (s.up?.dashCut ?? 0) * 1000),
    },
    attack: { remainingMs: 0, totalMs: 0 },
    skill1: {
      remainingMs: ms(cd0),
      totalMs: Math.round(
        crackNext
          ? COOL_TOTAL.crackSkill1 * cdCrack
          : COOL_TOTAL.logSkill1 * cdLog,
      ),
    },
    skill2: {
      remainingMs: ms(cd1),
      totalMs: Math.round(
        crackNext
          ? COOL_TOTAL.crackSkill2 * cdCrack
          : COOL_TOTAL.logSkill2 * cdLog,
      ),
    },
    skill3: {
      remainingMs: ms(cd3),
      totalMs: COOL_TOTAL.skill3,
    },
    buff: { remainingMs: ms(cd2), totalMs: COOL_TOTAL.buff },
  };

  const buff =
    s.buff > 0
      ? {
          remainingMs: ms(s.buff),
          totalMs: BUFF_MS + Math.round((s.up?.buff ?? 0) * 1000),
        }
      : null;
  const clampedWave = Math.max(
    0,
    Math.min(STAGE31_TOTAL_WAVES, Math.round(s.wave)),
  );

  return {
    lucid: { hp: Math.max(0, Math.round(s.hp)), hpMax },
    companions: [],
    cooldowns,
    // 합동기(D)는 열려 있고, 버프 버튼은 BattleScreen 이 4장 전까지 숨긴다.
    disabledButtons: [],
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
      markers:
        s.crack && s.crack.open && typeof s.crack.x === "number"
          ? [
              {
                x: Math.round(s.crack.x),
                kind: "gate" as const,
                cleared: !!s.crack.done,
              },
            ]
          : [],
    },
    currencyGained: Math.max(0, Math.round(s.kills)) * STAGE31_KILL_CURRENCY,
    activeCompanion: crackNext ? "crack" : "log",
    stageProgress: useProgress
      ? Math.max(
          0,
          Math.min(1, Number.isFinite(s.progress) ? (s.progress as number) : 0),
        )
      : clampedWave / STAGE31_TOTAL_WAVES,
    ...(s.objective ? { objective: s.objective } : {}),
  };
}

/** 3구역 본편 공통 설정. 3-1 웨이브, 3-2 수집, 3-3 지키기 — 연결 방식은 같다. */
export interface ArchiveStageConfig {
  /** 본편 폴더 번호(public/stage{key}) — postMessage source 는 retronia-stage{key} */
  key: string;
  baseCurrency: number;
  /** 웨이브 대신 progress(0~1)를 진행률로 쓴다 */
  useProgress: boolean;
  /** 중간 합류 알림(3-1만) */
  joinHint: boolean;
  /** 4구역처럼 구역 전용 HUD 필드(방·퀘스트·틸트·보스)를 덧붙일 때 */
  extendHud?: (
    snapshot: HudSnapshot,
    raw: Stage31StateMessage & Record<string, unknown>,
  ) => HudSnapshot;
}

export const createArchiveStageGame =
  (cfg: ArchiveStageConfig): CreateGame =>
  (container, options) => {
    const handlers = new Map<GameEventName, Set<Handler>>();
    const emit = <K extends GameEventName>(name: K, event: GameEventMap[K]) => {
      for (const h of handlers.get(name) ?? [])
        (h as (e: GameEventMap[K]) => void)(event);
    };

    const iframe = document.createElement("iframe");
    iframe.title = "전투 화면";
    // 확대 배율 1.0: 스킬 범위가 화면에 다 들어오게 (2026-12-17 인선 결정, 기존 1.5)
    iframe.src = `${import.meta.env.BASE_URL}stage${cfg.key}/index.html?zoom=1${BUILD_QS}${lucidQs(options.avatar?.appearanceId)}`;
    iframe.tabIndex = -1;
    iframe.setAttribute("allow", "autoplay; fullscreen");
    Object.assign(iframe.style, {
      width: "100%",
      height: "100%",
      border: "0",
      display: "block",
      pointerEvents: "none",
    });
    container.appendChild(iframe);

    const startedAt = Date.now();
    let state:
      "loading" | "ready" | "running" | "paused" | "finished" | "destroyed" =
      "loading";
    let lastHud = "";
    let sp = 0;

    const post = (data: object) => {
      try {
        iframe.contentWindow?.postMessage(
          { source: "retronia-host", ...data },
          "*",
        );
      } catch {
        /* 정리 중이면 무시 */
      }
    };

    // 사이트 효과음 볼륨·음소거를 전투 안 스킬 시전음에 맞춘다
    const syncSfxVolume = createSfxVolumeSync(post);
    const heal = createStageHealBridge(post, (ev) => emit("itemUsed", ev));

    const stage = options.data.stage as
      | {
          rewards?: GameEventMap["result"]["rewards"];
          joinedCompanions?: GameEventMap["result"]["joinedCompanions"];
        }
      | undefined;
    const upgradeTree = extractUpgradeTreeFromBundle(options.data.skills);

    let hpMaxSeen = 132;
    let purifyHint = false;
    let cacheJoined = false;
    let joinTimer: ReturnType<typeof setTimeout> | undefined;
    const hud = (s: Stage31StateMessage) => {
      sp = s.sp;
      hpMaxSeen = Math.max(hpMaxSeen, Math.round(s.hp));
      const base = mapStage31StateToHud(
        s,
        s.hpMax ? Math.round(s.hpMax) : hpMaxSeen,
        cfg.useProgress,
      );
      const snapshot = cfg.extendHud
        ? cfg.extendHud(base, s as Stage31StateMessage & Record<string, unknown>)
        : base;
      const key = JSON.stringify(snapshot);
      if (key !== lastHud) {
        lastHud = key;
        emit("hud", snapshot);
      }
      if (cfg.joinHint && !cacheJoined && s.cache?.joined) {
        cacheJoined = true;
        emit("hint", {
          hintId: CACHE_HINT,
          target: "stick",
          text: CACHE_JOIN_TEXT,
          show: true,
        });
        joinTimer = setTimeout(() => {
          emit("hint", {
            hintId: CACHE_HINT,
            target: "stick",
            text: "",
            show: false,
          });
        }, 3500);
      }
      const near = !!s.near;
      if (near !== purifyHint) {
        purifyHint = near;
        emit("hint", {
          hintId: "h_purify",
          target: "attack",
          text: "공격 버튼을 눌러 균열을 정화하세요",
          show: near,
        });
      }
    };

    const finish = (end: Stage31EndMessage) => {
      if (state === "finished" || state === "destroyed") return;
      state = "finished";
      if (purifyHint)
        emit("hint", {
          hintId: "h_purify",
          target: "attack",
          text: "",
          show: false,
        });
      const base = stage?.rewards ?? {
        currency: cfg.baseCurrency,
        ap: 1,
        affection: {},
        itemIds: [],
      };
      const result: StageResult = {
        resultId: `s${cfg.key}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        stageId: options.stageId,
        outcome: end.win ? "clear" : "fail",
        elapsedMs: Date.now() - startedAt,
        seenEventIds: [],
        joinedCompanions: end.win
          ? (stage?.joinedCompanions ?? (cfg.key === "31" ? ["cache"] : []))
          : [],
      };
      if (typeof end.cracksMax === "number") result.cracksMax = end.cracksMax;
      if (end.win) {
        result.rewards = {
          currency:
            base.currency +
            Math.max(0, Math.round(end.kills)) * STAGE31_KILL_CURRENCY,
          ap: base.ap,
          affection: base.affection ?? {},
          itemIds: base.itemIds ?? [],
        };
      }
      emit("result", result);
    };

    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframe.contentWindow || state === "destroyed") return;
      const d = e.data as
        | ({ source?: string; kind?: string } & Partial<
            Stage31StateMessage & Stage31EndMessage
          >)
        | null;
      if (!d || d.source !== `retronia-stage${cfg.key}`) return;
      if (d.kind === "ready" && state === "loading") {
        state = "ready";
        syncSfxVolume();
        post({ kind: "upgrades", tree: upgradeTree });
        emit("ready", { stageId: options.stageId });
      } else if (d.kind === "state" && state !== "finished") {
        syncSfxVolume();
        hud(d as Stage31StateMessage);
      } else if (d.kind === "healed" || d.kind === "itemDone") {
        heal.handleMessage(d as HealedMessage);
      } else if (d.kind === "end") {
        finish(d as Stage31EndMessage);
      } else if (d.kind === "fatal" && state !== "finished") {
        // 전투 안 안전장치(__guard): 오류가 2초쯤 이어져 스스로 멈췄다
        emit("error", {
          code: "RUNTIME",
          message: BATTLE_RUNTIME_ERROR,
          fatal: true,
        });
      }
    };
    window.addEventListener("message", onMessage);

    const game: GameInstance = {
      start() {
        if (state !== "ready") return;
        state = "running";
        post({ kind: "start" });
      },
      pause(reason) {
        if (state !== "running") return;
        state = "paused";
        post({ kind: "pause" });
        emit("paused", { reason });
      },
      resume() {
        if (state !== "paused") return;
        state = "running";
        post({ kind: "resume" });
        emit("resumed", {});
      },
      resize() {
        /* iframe 이 영역을 꽉 채우고, 본편의 확대 캔버스가 크기에 맞춰 비율을 맞춘다 */
      },
      input(command) {
        if (state !== "running") return;
        if (command.kind === "axis") {
          post({ kind: "axis", x: command.x, y: command.y });
          return;
        }
        if (
          command.button === "ultimate" &&
          command.phase === "press" &&
          sp < SP_MAX
        )
          return;
        post({ kind: "button", button: command.button, phase: command.phase });
      },
      useItem(item) {
        if (state !== "running" || !isBattleItem(item)) return;
        heal.requestItem(item);
      },
      dialogueDone() {
        /* 3-1 본편에는 대화가 없다 */
      },
      destroy() {
        state = "destroyed";
        heal.destroy();
        if (joinTimer) clearTimeout(joinTimer);
        window.removeEventListener("message", onMessage);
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

export const createStage31Game = createArchiveStageGame({
  key: "31",
  baseCurrency: STAGE31_BASE_CURRENCY,
  useProgress: false,
  joinHint: true,
});
export const createStage32Game = createArchiveStageGame({
  key: "32",
  baseCurrency: 40,
  useProgress: true,
  joinHint: false,
});
export const createStage33Game = createArchiveStageGame({
  key: "33",
  baseCurrency: 45,
  useProgress: true,
  joinHint: false,
});
export const createStage35Game = createArchiveStageGame({
  key: "35",
  baseCurrency: 65,
  useProgress: true,
  joinHint: false,
  extendHud: (snap, raw) => {
    const boss = mapBossHud("35", raw.boss as BossStateRaw | null | undefined);
    return boss ? { ...snap, boss } : snap;
  },
});
