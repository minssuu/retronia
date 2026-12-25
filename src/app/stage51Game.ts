import { createArchiveStageGame, type Stage31StateMessage } from "@/app/stage31Game";
import { extendZone4Hud, type Zone4StateExtra } from "@/app/stage41Game";
import type { HudSnapshot, StageObjectiveSnapshot } from "@/shared/game-interface";

/**
 * 5구역 「백도어」 전투(5-1~5-5): 본편(public/stage51~55, Log-Sprites/web_export_5N.py)을
 * 4구역과 같은 iframe + postMessage 방식으로 띄운다.
 * - 5-1 터미널 명령 입력(A·S·D·Q = attack·skill1·skill2·buff), 공격 버튼 = 터미널 시작·정화
 * - 5-5 NULL 보스전: 루시드는 이동·점프·대시·정화(공격 버튼)만, 동료가 자동으로 싸운다.
 * 결말 장면(scene: 'null_final')은 아직 웹에 연결하지 않았다 — 일반 클리어 결과창으로 끝난다.
 */

/** 본편 목표 아이콘 → 웹에 있는 아이콘(전용 아이콘이 나오기 전 임시) */
const ICON_FALLBACK: Record<string, string> = {
  terminals: "relay",
  memories: "rune",
  doors: "room",
  servers: "scanner",
  pairs: "key",
  survive: "timer",
};

/** 5-5에서 잠그는 버튼. attack은 정화로 쓰이고, 대시는 쓸 수 있다. */
export const STAGE55_LOCKED = ["skill1", "skill2", "skill3", "ultimate", "buff"];

const DEFAULT_STAGE55_CRACKS_MAX = 15;
const DEFAULT_STAGE55_CRACKS_WARN = 10;
const DEFAULT_STAGE55_WORLD = 3840;

const NULL_SAY_LABELS: Record<string, string> = {
  z5_null_move: "…비켜. 너는 건드리지 않는다.",
};

export interface Stage55CrackMark {
  x: number;
  y?: number;
  core?: boolean;
}

export interface Stage55CracksState {
  count: number;
  max: number;
  warn: number;
}

export interface Stage55HudState {
  cracks: Stage55CracksState;
  marks: Stage55CrackMark[];
  lucidX: number;
  world: number;
  say: string | null;
  hits?: number;
}

export interface Zone5HudSnapshot extends HudSnapshot {
  stage55?: Stage55HudState | null;
}

interface RawStage55CrackObj {
  count?: number;
  max?: number;
  fail?: number;
  warn?: number;
}

interface RawStage55Mark {
  kind?: string;
  x?: number;
  y?: number;
  done?: boolean;
  core?: boolean;
}

interface Zone5StateExtra extends Zone4StateExtra {
  objective?: StageObjectiveSnapshot | null;
  memory?: string | null;
  command?: { active?: boolean; seq?: string[]; idx?: number; locked?: number } | null;
  cracks?: number | RawStage55CrackObj | null;
  marks?: RawStage55Mark[] | null;
  say?: string | null;
  hits?: number;
}

export function resolveNullSayText(rawSay: unknown): string | null {
  if (typeof rawSay !== "string") return null;
  const trimmed = rawSay.trim();
  if (!trimmed) return null;
  return NULL_SAY_LABELS[trimmed] ?? trimmed;
}

function parseStage55Marks(rawMarks: RawStage55Mark[] | null | undefined): Stage55CrackMark[] {
  if (!Array.isArray(rawMarks)) return [];
  const marks: Stage55CrackMark[] = [];
  for (const m of rawMarks) {
    if (!m || typeof m !== "object" || m.done) continue;
    if (typeof m.x !== "number" || !Number.isFinite(m.x)) continue;
    const item: Stage55CrackMark = { x: Math.round(m.x) };
    if (typeof m.y === "number" && Number.isFinite(m.y)) {
      item.y = Math.round(m.y);
    }
    if (m.core || m.kind === "core") {
      item.core = true;
    }
    marks.push(item);
  }
  return marks;
}

function parseStage55Cracks(
  rawCracks: number | RawStage55CrackObj | null | undefined,
  fallbackCount: number,
): Stage55CracksState {
  if (typeof rawCracks === "number" && Number.isFinite(rawCracks)) {
    return {
      count: Math.max(0, Math.round(rawCracks)),
      max: DEFAULT_STAGE55_CRACKS_MAX,
      warn: DEFAULT_STAGE55_CRACKS_WARN,
    };
  }
  if (rawCracks && typeof rawCracks === "object") {
    const count =
      typeof rawCracks.count === "number" && Number.isFinite(rawCracks.count)
        ? Math.max(0, Math.round(rawCracks.count))
        : fallbackCount;
    const maxRaw =
      typeof rawCracks.max === "number" && Number.isFinite(rawCracks.max)
        ? rawCracks.max
        : typeof rawCracks.fail === "number" && Number.isFinite(rawCracks.fail)
          ? rawCracks.fail
          : DEFAULT_STAGE55_CRACKS_MAX;
    const max = Math.max(1, Math.round(maxRaw));
    const warnRaw =
      typeof rawCracks.warn === "number" && Number.isFinite(rawCracks.warn)
        ? rawCracks.warn
        : DEFAULT_STAGE55_CRACKS_WARN;
    const warn = Math.max(1, Math.min(max, Math.round(warnRaw)));
    return { count, max, warn };
  }
  return {
    count: fallbackCount,
    max: DEFAULT_STAGE55_CRACKS_MAX,
    warn: DEFAULT_STAGE55_CRACKS_WARN,
  };
}

export function getStage55Hud(hud: HudSnapshot | null | undefined): Stage55HudState | null {
  return (hud as Zone5HudSnapshot | null | undefined)?.stage55 ?? null;
}

export function extendZone5Hud(
  key: string,
  snap: HudSnapshot,
  raw: Stage31StateMessage & Zone5StateExtra,
): Zone5HudSnapshot {
  const out: Zone5HudSnapshot = extendZone4Hud(key, snap, raw);
  // 4구역 퀘스트 카운터 대신 본편 objective를 그대로 쓴다.
  out.quest = null;
  if (out.objective) {
    const icon = ICON_FALLBACK[out.objective.icon] ?? out.objective.icon;
    out.objective = { ...out.objective, icon };
  }
  out.zone5Memory = typeof raw.memory === "string" ? raw.memory : null;
  const cmd = raw.command;
  out.zone5Command =
    cmd && (cmd.active || (cmd.locked ?? 0) > 0)
      ? {
          seq: Array.isArray(cmd.seq) ? cmd.seq : [],
          idx: Math.max(0, Math.round(cmd.idx ?? 0)),
          lockedMs: Math.max(0, Math.round(cmd.locked ?? 0)),
        }
      : null;
  if (key === "55") {
    out.lockedButtons = STAGE55_LOCKED as HudSnapshot["lockedButtons"];
    const marks = parseStage55Marks(raw.marks);
    const cracks = parseStage55Cracks(raw.cracks, marks.length);
    const world =
      typeof raw.world === "number" && Number.isFinite(raw.world) && raw.world > 0
        ? Math.round(raw.world)
        : out.minimap && out.minimap.length > 0
          ? out.minimap.length
          : DEFAULT_STAGE55_WORLD;
    const lucidX =
      typeof raw.px === "number" && Number.isFinite(raw.px)
        ? Math.round(raw.px)
        : (out.minimap?.lucidX ?? 0);
    const say = resolveNullSayText(raw.say);
    const hits =
      typeof raw.hits === "number" && Number.isFinite(raw.hits)
        ? Math.max(0, Math.round(raw.hits))
        : undefined;
    out.stage55 = {
      cracks,
      marks,
      lucidX,
      world,
      say,
      ...(hits !== undefined ? { hits } : {}),
    };
  }
  return out;
}

const make = (key: string, baseCurrency: number) =>
  createArchiveStageGame({
    key,
    baseCurrency,
    useProgress: true,
    joinHint: false,
    extendHud: (snap, raw) =>
      extendZone5Hud(key, snap, raw as Stage31StateMessage & Zone5StateExtra),
  });

export const createStage51Game = make("51", 60);
export const createStage52Game = make("52", 60);
export const createStage53Game = make("53", 65);
export const createStage54Game = make("54", 65);
export const createStage55Game = make("55", 100);
