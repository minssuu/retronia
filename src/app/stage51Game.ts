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

interface Zone5StateExtra extends Zone4StateExtra {
  objective?: StageObjectiveSnapshot | null;
  memory?: string | null;
  command?: { active?: boolean; seq?: string[]; idx?: number; locked?: number } | null;
}

export function extendZone5Hud(
  key: string,
  snap: HudSnapshot,
  raw: Stage31StateMessage & Zone5StateExtra,
): HudSnapshot {
  const out = extendZone4Hud(key, snap, raw);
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
