import { mapBossHud, type BossStateRaw } from "@/app/bossHud";
import { createArchiveStageGame, type Stage31StateMessage } from "@/app/stage31Game";
import type {
  HudSnapshot,
  PortalHudSnapshot,
  RoomMinimapNode,
  TiltHudSnapshot,
  Zone4QuestSnapshot,
} from "@/shared/game-interface";

/**
 * 4구역 「1UP 랜드」 전투(4-1~4-5): 본편(public/stage41~45, Log-Sprites/web_export_4N.py)을
 * 3구역과 같은 iframe + postMessage 방식으로 띄운다.
 * - 방 여러 개 + 포탈(공격 버튼 = Ctrl = 포탈 이동/정화), 방 미니맵·퀘스트 카운터
 * - 틸트 Q 버프(attack·speed·charge 무작위, 8초, 재사용 20초) — 4-1 홀 정리 뒤 합류
 * - 4-5 보스 「게임 오버」: 66%·33%에서 다음 방으로 도망
 */

export interface Zone4StateExtra {
  room?: string;
  rooms?: RoomMinimapNode[];
  portals?: PortalHudSnapshot | null;
  quest?: Zone4QuestSnapshot | null;
  questLost?: number;
  tilt?: TiltHudSnapshot | null;
  boss?: BossStateRaw | null;
}

const TILT_BUFF_MS = 8000;
const TILT_CD_MS = 20000;

export function extendZone4Hud(
  key: string,
  snap: HudSnapshot,
  raw: Stage31StateMessage & Zone4StateExtra,
): HudSnapshot {
  const tilt = raw.tilt ?? null;
  const out: HudSnapshot = {
    ...snap,
    room: raw.room,
    rooms: Array.isArray(raw.rooms) ? raw.rooms : undefined,
    portals: raw.portals ?? null,
    quest: raw.quest ?? null,
    questLost: Math.max(0, Math.round(raw.questLost ?? 0)),
    tilt: tilt
      ? {
          joined: !!tilt.joined,
          buff: tilt.buff ?? null,
          buffLeft: Math.max(0, Math.round(tilt.buffLeft ?? 0)),
          cd: Math.max(0, Math.round(tilt.cd ?? 0)),
        }
      : null,
  };
  if (tilt) {
    out.buff =
      tilt.buff && tilt.buffLeft > 0
        ? { remainingMs: Math.round(tilt.buffLeft), totalMs: TILT_BUFF_MS }
        : null;
    out.cooldowns = {
      ...out.cooldowns,
      buff: { remainingMs: Math.max(0, Math.round(tilt.cd ?? 0)), totalMs: TILT_CD_MS },
    };
  }
  const boss = mapBossHud(key, raw.boss);
  if (boss) out.boss = boss;
  return out;
}

const make = (key: string, baseCurrency: number) =>
  createArchiveStageGame({
    key,
    baseCurrency,
    useProgress: true,
    joinHint: false,
    extendHud: (snap, raw) => extendZone4Hud(key, snap, raw as Stage31StateMessage & Zone4StateExtra),
  });

export const createStage41Game = make("41", 50);
export const createStage42Game = make("42", 50);
export const createStage43Game = make("43", 55);
export const createStage44Game = make("44", 55);
export const createStage45Game = make("45", 80);
