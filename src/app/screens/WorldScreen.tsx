import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import worldCharactersData from '@data/world/characters.json';
import worldNullData from '@data/world/null.json';
import type { CompanionId } from '@/shared/game-interface';
import { TEST_OPEN_COMPANIONS, type AuthSession, type SaveData } from '@/services';
import { useToast } from '@/ui/components';
import { SkipButton } from '@/app/SkipButton';
import { NULL_EXIT_MS, NullExitRift } from '@/app/world/NullExitRift';
import {
  TYPE_FILE_SFX_SEQUENCE,
  playFileSfx,
  playUiSfx,
  preloadCutsceneFileSfx,
  stopAllFileSfx,
  type FileSfxHandle,
} from '@/app/audio';
import { getReducedMotionPreferred } from '@/app/transitions';
import type { RoutePath } from '@/app/router';
import { usePcBackdropTone } from '@/app/PcBackdrop';
import {
  CUTSCENE_BG_MS,
  CUTSCENE_BG_SWAP_BURSTS_MS,
  CUTSCENE_HOLO_BLINKS_MS,
  CUTSCENE_HOLO_SLIPS_MS,
  CUTSCENE_LUCID_FLICKER_DIPS_MS,
  CUTSCENE_LUCID_FLICKER_TICKS_MS,
  CUTSCENE_REDUCED_TIMELINE,
  CUTSCENE_REDUCED_TOTAL_MS,
  CUTSCENE_RETURN_GLITCH_BURSTS_MS,
  CUTSCENE_TAPE_SNAP_STAGGER_MS,
  CUTSCENE_TAPE_STRETCH_MS,
  CUTSCENE_TIMELINE,
  CUTSCENE_TOTAL_MS,
  CUTSCENE_V3_CONFIG,
  CUTSCENE_V4_CONFIG,
  CUTSCENE_V5_CONFIG,
  WARNING_CHOREOGRAPHY_MS,
  buildCutsceneCssVars,
  buildCutsceneTimeline,
  buildReducedCutsceneTimeline,
  getCutsceneStage,
  getReducedCutsceneStage,
  type CutsceneStageId,
  type ReducedCutsceneStageId,
} from '@/app/world/cutsceneTimeline';
import { LucidShatterCanvas } from '@/app/world/LucidShatterCanvas';
import { AppBottomNavigation } from './PlaceholderScreens';

export {
  CUTSCENE_BG_MS,
  CUTSCENE_BG_SWAP_BURSTS_MS,
  CUTSCENE_HOLO_BLINKS_MS,
  CUTSCENE_HOLO_SLIPS_MS,
  CUTSCENE_LUCID_FLICKER_DIPS_MS,
  CUTSCENE_REDUCED_TIMELINE,
  CUTSCENE_REDUCED_TOTAL_MS,
  CUTSCENE_RETURN_GLITCH_BURSTS_MS,
  CUTSCENE_TIMELINE,
  CUTSCENE_TOTAL_MS,
  CUTSCENE_V3_CONFIG,
  CUTSCENE_V4_CONFIG,
  CUTSCENE_V5_CONFIG,
  WARNING_CHOREOGRAPHY_MS,
  buildCutsceneTimeline,
  buildReducedCutsceneTimeline,
  getCutsceneStage,
  getReducedCutsceneStage,
};

export type RestrictedBgmMode =
  | 'normal'
  | 'start-restricted'
  | 'duck-restricted'
  | 'unduck-restricted'
  | 'fadeout'
  | 'silent'
  | 'restore';

export type RestrictedTransitionPhase = CutsceneStageId | ReducedCutsceneStageId;

/** 세계관 안에서 화면을 바꿀 때 겹쳐 사라지는 시간 (app.css rt-world-leave 와 같은 값) */
const WORLD_VIEW_FADE_MS = 320;
/** 컷씬 SKIP 암전: 덮이는 시간 / 걷히는 시간 */
export const CUTSCENE_SKIP_MS = { cover: 280, reveal: 620 } as const;
/** 이미 NULL 페이지가 열리는 마지막 구간에서는 SKIP을 숨긴다 */
const CUTSCENE_UNSKIPPABLE: ReadonlySet<RestrictedTransitionPhase> = new Set([
  'suck-in-light',
  'white-reveal',
  'reduced-reveal',
] as const);

export interface WorldArtSpec {
  kind: 'illust' | 'dot';
  path: string;
  /** 합류 전 카드에 쓰는 검은 실루엣 그림 */
  lockedPath?: string;
  objectPosition?: string;
  glowColor?: string;
  bgGradient?: string;
}

export interface WorldCharacterTheme {
  /** 카드·상세에 쓰는 번호 (01 ~ 04) */
  no: string;
  /** 상세 페이지 대표색 */
  tone: string;
  /** 같은 색의 "r, g, b" (투명도 조절용) */
  toneRgb: string;
  /** 카드 바탕색 위에 올리는 글자색 */
  ink: string;
}

export interface WorldCharacterEntry {
  id: CompanionId;
  nameEn: string;
  nameKo: string;
  color: string;
  joinZone: number;
  theme: WorldCharacterTheme;
  cardArt: WorldArtSpec;
  heroArt: WorldArtSpec;
  intro: string;
  quote: string;
  role: string;
  colorLabel: string;
  joinChapter: string;
  personality: string;
  tmi: readonly string[];
  combat: string;
  relations: string;
}

interface WorldDataFile {
  worldIntro: {
    kicker: string;
    title: string;
    bannerEn: string;
    bannerKo: string;
    bannerAction: string;
    detailTitle: string;
    detailBody: string;
  };
  characters: readonly WorldCharacterEntry[];
}

interface NullDataFile {
  sectorLabel: string;
  codename: string;
  realName: string;
  transitionSubtitle: string;
  placeholderText: string;
  redactedCaption: string;
  summary: string;
  entries: readonly { heading: string; body: string }[];
}

const WORLD_DATA = worldCharactersData as unknown as WorldDataFile;
const NULL_DATA = worldNullData as unknown as NullDataFile;

type WorldView = 'main' | 'world-intro' | 'character' | 'null';
type CharacterDetailTab = 'profile' | 'combat' | 'relations' | 'fragments';
type NullDetailTab = 'profile' | 'relations' | 'fragments';
type WarnModalState = 'closed' | 'entering' | 'open' | 'exiting';
type TapeCutsceneState = 'idle' | 'stretching' | 'snapped';
type CutsceneNullBgMode = 'none' | 'stand' | 'swapping' | 'reach';

interface FullWidthGlitchStripSpec {
  readonly topPct: number;
  readonly heightPx: number;
  readonly shiftPx: number;
  readonly redTint: number;
}

/** B 규칙: '돌아올 시간이야' 가로 분산 소멸용 14줄 슬라이스 (줄당 약 2.5px) */
const RETURN_TEXT_SLICES: ReadonlyArray<{
  readonly topPct: number;
  readonly bottomPct: number;
  readonly shiftPx: number;
  readonly delayMs: number;
}> = Array.from({ length: 14 }, (_, idx) => {
  const step = 100 / 14;
  const topPct = Number((idx * step).toFixed(2));
  const bottomPct = Number(Math.max(0, 100 - (idx + 1) * step).toFixed(2));
  const dir = idx % 2 === 0 ? -1 : 1;
  const wave = Math.sin(idx * 1.45) * 8;
  const shiftPx = Math.round(dir * (9 + ((idx * 7) % 15)) + wave);
  const delayMs = (idx * 23) % 115;
  return { topPct, bottomPct, shiftPx, delayMs };
});

/** B 규칙: '돌아올 시간이야' 소멸 중 화면 전체 가로 띠 버스트 3회 (각 90~100ms, 좌우 끝까지) */
const RETURN_GLITCH_STRIP_SETS: Readonly<Record<string, readonly FullWidthGlitchStripSpec[]>> = {
  'ret-1': [
    { topPct: 19, heightPx: 6, shiftPx: -10, redTint: 0.24 },
    { topPct: 49, heightPx: 14, shiftPx: 12, redTint: 0.3 },
    { topPct: 76, heightPx: 3, shiftPx: -8, redTint: 0.2 },
  ],
  'ret-2': [
    { topPct: 12, heightPx: 4, shiftPx: 9, redTint: 0.22 },
    { topPct: 38, heightPx: 9, shiftPx: -14, redTint: 0.28 },
    { topPct: 53, heightPx: 12, shiftPx: 11, redTint: 0.34 },
    { topPct: 84, heightPx: 5, shiftPx: -7, redTint: 0.2 },
  ],
  'ret-3': [
    { topPct: 27, heightPx: 11, shiftPx: 13, redTint: 0.26 },
    { topPct: 51, heightPx: 7, shiftPx: -12, redTint: 0.3 },
    { topPct: 68, heightPx: 3, shiftPx: 8, redTint: 0.18 },
  ],
};

/** C 규칙: 배경 전환(10.6~11.2s) 중 새 그림(reach)을 먼저 비추는 화면 전체 띠 버스트 5회 (높이 2~18px, 어긋남 4~16px) */
const BG_SWAP_STRIP_SETS: Readonly<Record<string, readonly FullWidthGlitchStripSpec[]>> = {
  'swap-1': [
    { topPct: 14, heightPx: 7, shiftPx: -9, redTint: 0.22 },
    { topPct: 44, heightPx: 15, shiftPx: 12, redTint: 0.26 },
    { topPct: 73, heightPx: 4, shiftPx: -6, redTint: 0.18 },
  ],
  'swap-2': [
    { topPct: 8, heightPx: 5, shiftPx: 11, redTint: 0.2 },
    { topPct: 29, heightPx: 13, shiftPx: -15, redTint: 0.28 },
    { topPct: 58, heightPx: 17, shiftPx: 14, redTint: 0.24 },
    { topPct: 86, heightPx: 3, shiftPx: -8, redTint: 0.18 },
  ],
  'swap-3': [
    { topPct: 18, heightPx: 12, shiftPx: 14, redTint: 0.28 },
    { topPct: 37, heightPx: 18, shiftPx: -16, redTint: 0.22 },
    { topPct: 54, heightPx: 8, shiftPx: 10, redTint: 0.26 },
    { topPct: 71, heightPx: 14, shiftPx: -11, redTint: 0.22 },
    { topPct: 89, heightPx: 4, shiftPx: 7, redTint: 0.16 },
  ],
  'swap-4': [
    { topPct: 11, heightPx: 9, shiftPx: -10, redTint: 0.2 },
    { topPct: 42, heightPx: 16, shiftPx: 13, redTint: 0.24 },
    { topPct: 67, heightPx: 6, shiftPx: -9, redTint: 0.2 },
    { topPct: 82, heightPx: 11, shiftPx: 8, redTint: 0.18 },
  ],
  'swap-5': [
    { topPct: 23, heightPx: 5, shiftPx: 8, redTint: 0.18 },
    { topPct: 51, heightPx: 10, shiftPx: -7, redTint: 0.2 },
    { topPct: 78, heightPx: 3, shiftPx: 5, redTint: 0.15 },
  ],
};

/** E 규칙: '루시드' 깜빡임 꺼짐 순간에만 1회 겹치는 아주 얇은(1~4px) 화면 전체 띠 4회 */
const LUCID_DIP_STRIP_SETS: Readonly<Record<string, readonly FullWidthGlitchStripSpec[]>> = {
  'dip-1': [
    { topPct: 31, heightPx: 3, shiftPx: -6, redTint: 0.2 },
    { topPct: 62, heightPx: 2, shiftPx: 5, redTint: 0.16 },
  ],
  'dip-2': [
    { topPct: 45, heightPx: 4, shiftPx: 7, redTint: 0.22 },
  ],
  'dip-3': [
    { topPct: 24, heightPx: 2, shiftPx: -5, redTint: 0.18 },
    { topPct: 54, heightPx: 3, shiftPx: 6, redTint: 0.2 },
  ],
  'dip-4': [
    { topPct: 49, heightPx: 3, shiftPx: -7, redTint: 0.22 },
  ],
};

/** v5 홀로그램 가끔(2회) 지나가는 화면 전체 가로 한 줄(4~10px, 4~8px 어긋남) */
const HOLO_SLIP_STRIP_SETS: Readonly<Record<string, readonly FullWidthGlitchStripSpec[]>> = {
  'holo-slip-1': [{ topPct: 39, heightPx: 6, shiftPx: 6, redTint: 0.14 }],
  'holo-slip-2': [{ topPct: 64, heightPx: 8, shiftPx: -7, redTint: 0.16 }],
};

/** v5 홀로그램 일러스트 위를 아주 느리게 떠오르는 붉은·흰 빛 입자 20개 (1~2px, 청록 없음) */
const HOLO_FLOAT_PARTICLES: ReadonlyArray<{
  readonly left: string;
  readonly top: string;
  readonly size: string;
  readonly dur: string;
  readonly delay: string;
  readonly tone: 'red' | 'white';
}> = [
  { left: '9%', top: '86%', size: '1.5px', dur: '5.6s', delay: '-0.4s', tone: 'white' },
  { left: '16%', top: '72%', size: '2px', dur: '6.2s', delay: '-1.8s', tone: 'red' },
  { left: '22%', top: '91%', size: '1px', dur: '4.9s', delay: '-2.7s', tone: 'white' },
  { left: '28%', top: '64%', size: '2px', dur: '5.8s', delay: '-0.9s', tone: 'red' },
  { left: '34%', top: '80%', size: '1.5px', dur: '6.5s', delay: '-3.4s', tone: 'white' },
  { left: '41%', top: '88%', size: '2px', dur: '5.2s', delay: '-1.2s', tone: 'red' },
  { left: '47%', top: '70%', size: '1px', dur: '6.1s', delay: '-4.0s', tone: 'white' },
  { left: '53%', top: '84%', size: '1.5px', dur: '5.4s', delay: '-2.1s', tone: 'red' },
  { left: '61%', top: '76%', size: '2px', dur: '6.4s', delay: '-0.6s', tone: 'white' },
  { left: '67%', top: '92%', size: '1.5px', dur: '5.1s', delay: '-3.1s', tone: 'red' },
  { left: '74%', top: '68%', size: '1px', dur: '5.9s', delay: '-1.5s', tone: 'white' },
  { left: '81%', top: '82%', size: '2px', dur: '6.6s', delay: '-2.5s', tone: 'red' },
  { left: '88%', top: '74%', size: '1.5px', dur: '5.3s', delay: '-0.8s', tone: 'white' },
  { left: '13%', top: '44%', size: '1.5px', dur: '6.0s', delay: '-3.8s', tone: 'red' },
  { left: '26%', top: '36%', size: '1px', dur: '5.5s', delay: '-1.9s', tone: 'white' },
  { left: '44%', top: '31%', size: '2px', dur: '6.3s', delay: '-2.9s', tone: 'red' },
  { left: '58%', top: '42%', size: '1px', dur: '5.7s', delay: '-0.3s', tone: 'white' },
  { left: '72%', top: '34%', size: '2px', dur: '6.1s', delay: '-4.2s', tone: 'red' },
  { left: '84%', top: '48%', size: '1.5px', dur: '5.0s', delay: '-1.6s', tone: 'white' },
  { left: '92%', top: '60%', size: '1px', dur: '5.8s', delay: '-2.4s', tone: 'red' },
];

const DETAIL_TABS: ReadonlyArray<{ id: CharacterDetailTab; label: string; code: string }> = [
  { id: 'profile', label: '프로필', code: 'PROFILE // DECRYPTED' },
  { id: 'combat', label: '전투', code: 'COMBAT // DECRYPTED' },
  { id: 'relations', label: '관계', code: 'RELATIONS // DECRYPTED' },
  { id: 'fragments', label: '기록', code: 'MEMORY FRAGMENTS // LOCKED' },
];

const NULL_TABS: ReadonlyArray<{ id: NullDetailTab; label: string; code: string }> = [
  { id: 'profile', label: '프로필', code: 'PROFILE // REDACTED' },
  { id: 'relations', label: '관계', code: 'RELATIONS // REDACTED' },
  { id: 'fragments', label: '기록 조각', code: 'MEMORY FRAGMENTS // REDACTED' },
];

const LUCID_SUBTITLE = '루시드';
const REALNAME_FALLBACK = '???';

interface CautionTapeSpec {
  id: string;
  variant: 'text-hazard' | 'stripe-warn' | 'check-arrow' | 'check-front';
  top: string;
  angle: string;
  speed: string;
  dir: 'left' | 'right';
  unrollFrom: 'left' | 'right';
  text: string;
  layer: 'back' | 'front';
}

const CAUTION_TAPES: readonly CautionTapeSpec[] = [
  {
    id: 'tape-1',
    variant: 'text-hazard',
    top: '15%',
    angle: '-11deg',
    speed: '13s',
    dir: 'left',
    unrollFrom: 'left',
    text: '⚠ DANGER · 출입 금지 · RESTRICTED   ',
    layer: 'back',
  },
  {
    id: 'tape-2',
    variant: 'stripe-warn',
    top: '34%',
    angle: '8deg',
    speed: '17s',
    dir: 'right',
    unrollFrom: 'right',
    text: 'WARNING! · 접근 주의 · NULL SECTOR   ',
    layer: 'back',
  },
  {
    id: 'tape-3',
    variant: 'check-arrow',
    top: '74%',
    angle: '-8deg',
    speed: '10.5s',
    dir: 'left',
    unrollFrom: 'left',
    text: 'DO NOT ENTER ▶▶   DO NOT ENTER ▶▶   ',
    layer: 'back',
  },
  {
    id: 'tape-4',
    variant: 'check-front',
    top: '85%',
    angle: '11deg',
    speed: '15s',
    dir: 'right',
    unrollFrom: 'right',
    text: 'CAUTION · RESTRICTED · BACKDOOR   ',
    layer: 'front',
  },
];

/** 전투 화면 버그 균열 톤(검정 + 붉은색만, 청록 제거) */
const WARN_BUG_RIFT_CUBES: ReadonlyArray<{
  left: string;
  top: string;
  w: string;
  h: string;
  tone: 'red' | 'dark' | 'bright';
}> = [
  { left: '6%', top: '8%', w: '10px', h: '7px', tone: 'red' },
  { left: '82%', top: '12%', w: '12px', h: '8px', tone: 'bright' },
  { left: '22%', top: '24%', w: '14px', h: '6px', tone: 'dark' },
  { left: '70%', top: '32%', w: '9px', h: '9px', tone: 'red' },
  { left: '88%', top: '58%', w: '10px', h: '7px', tone: 'bright' },
  { left: '10%', top: '76%', w: '14px', h: '10px', tone: 'red' },
  { left: '62%', top: '84%', w: '12px', h: '6px', tone: 'dark' },
  { left: '86%', top: '88%', w: '8px', h: '8px', tone: 'red' },
];

/** 입장 클릭 0.25s 깨지는 필터 (가로 조각 어긋남 + 검정·붉은 픽셀 블록) */
const SCREEN_GLITCH_BANDS: ReadonlyArray<{
  top: string;
  height: string;
  shift: string;
  tone: 'red' | 'dark' | 'bright';
}> = [
  { top: '7%', height: '6%', shift: '-18px', tone: 'red' },
  { top: '18%', height: '9%', shift: '24px', tone: 'dark' },
  { top: '33%', height: '5%', shift: '-28px', tone: 'bright' },
  { top: '46%', height: '11%', shift: '20px', tone: 'red' },
  { top: '63%', height: '7%', shift: '-22px', tone: 'dark' },
  { top: '77%', height: '8%', shift: '26px', tone: 'red' },
  { top: '89%', height: '4%', shift: '-16px', tone: 'bright' },
];

const SCREEN_GLITCH_BLOCKS: ReadonlyArray<{
  left: string;
  top: string;
  w: string;
  h: string;
  tone: 'red' | 'dark' | 'bright';
}> = [
  { left: '8%', top: '14%', w: '34px', h: '14px', tone: 'dark' },
  { left: '64%', top: '22%', w: '42px', h: '12px', tone: 'red' },
  { left: '18%', top: '38%', w: '28px', h: '18px', tone: 'bright' },
  { left: '72%', top: '44%', w: '48px', h: '16px', tone: 'dark' },
  { left: '12%', top: '55%', w: '38px', h: '14px', tone: 'red' },
  { left: '54%', top: '64%', w: '44px', h: '20px', tone: 'dark' },
  { left: '26%', top: '74%', w: '32px', h: '12px', tone: 'red' },
  { left: '76%', top: '82%', w: '36px', h: '14px', tone: 'bright' },
];

/** 홀로그램 화면 꺼짐 중 간헐적으로 끼어드는 검정·붉은 글리치 블록 */
const HOLO_GLITCH_BLOCKS: ReadonlyArray<{
  left: string;
  top: string;
  w: string;
  h: string;
  tone: 'red' | 'dark' | 'bright';
  delay: string;
}> = [
  { left: '6%', top: '28%', w: '46px', h: '10px', tone: 'red', delay: '120ms' },
  { left: '66%', top: '36%', w: '54px', h: '12px', tone: 'dark', delay: '340ms' },
  { left: '22%', top: '47%', w: '68px', h: '8px', tone: 'bright', delay: '780ms' },
  { left: '58%', top: '52%', w: '62px', h: '10px', tone: 'red', delay: '1080ms' },
  { left: '14%', top: '62%', w: '52px', h: '12px', tone: 'dark', delay: '620ms' },
  { left: '70%', top: '49%', w: '44px', h: '7px', tone: 'red', delay: '1480ms' },
  { left: '34%', top: '49%', w: '56px', h: '6px', tone: 'dark', delay: '1760ms' },
];

const MODAL_SHATTER_SHARDS: ReadonlyArray<{
  clip: string;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
}> = [
  { clip: 'polygon(0 0, 52% 0, 44% 34%, 0 28%)', tx: '-64px', ty: '-54px', rot: '-16deg', delay: '0ms' },
  { clip: 'polygon(52% 0, 100% 0, 100% 32%, 44% 34%)', tx: '68px', ty: '-48px', rot: '18deg', delay: '40ms' },
  { clip: 'polygon(0 28%, 44% 34%, 38% 68%, 0 64%)', tx: '-76px', ty: '8px', rot: '-12deg', delay: '85ms' },
  { clip: 'polygon(44% 34%, 100% 32%, 100% 66%, 38% 68%)', tx: '78px', ty: '14px', rot: '15deg', delay: '60ms' },
  { clip: 'polygon(0 64%, 38% 68%, 48% 100%, 0 100%)', tx: '-58px', ty: '64px', rot: '-19deg', delay: '115ms' },
  { clip: 'polygon(38% 68%, 100% 66%, 100% 100%, 48% 100%)', tx: '62px', ty: '72px', rot: '21deg', delay: '95ms' },
];

const NULL_EDGE_PIXELS: ReadonlyArray<{
  side: 'left' | 'right';
  offset: string;
  top: string;
  size: string;
  dur: string;
  delay: string;
}> = [
  { side: 'left', offset: '10px', top: '14%', size: '6px', dur: '5.4s', delay: '0s' },
  { side: 'left', offset: '22px', top: '29%', size: '4px', dur: '6.2s', delay: '-1.4s' },
  { side: 'left', offset: '8px', top: '48%', size: '8px', dur: '4.8s', delay: '-2.2s' },
  { side: 'left', offset: '18px', top: '66%', size: '5px', dur: '5.9s', delay: '-0.8s' },
  { side: 'left', offset: '12px', top: '80%', size: '7px', dur: '6.5s', delay: '-3.1s' },
  { side: 'right', offset: '12px', top: '18%', size: '7px', dur: '5.2s', delay: '-0.6s' },
  { side: 'right', offset: '24px', top: '35%', size: '4px', dur: '6.8s', delay: '-2.5s' },
  { side: 'right', offset: '9px', top: '53%', size: '8px', dur: '4.6s', delay: '-1.1s' },
  { side: 'right', offset: '20px', top: '71%', size: '5px', dur: '5.7s', delay: '-2.9s' },
  { side: 'right', offset: '14px', top: '83%', size: '6px', dur: '6.1s', delay: '-1.7s' },
];

/** cut_null_stand 망토 쪽 은은하게 반짝이는 붉은 픽셀 */
const NULL_BG_CAPE_SPARKLES: ReadonlyArray<{
  left: string;
  top: string;
  size: string;
  delay: string;
  dur: string;
}> = [
  { left: '16%', top: '63%', size: '4px', delay: '0ms', dur: '1.3s' },
  { left: '25%', top: '72%', size: '5px', delay: '320ms', dur: '1.5s' },
  { left: '14%', top: '79%', size: '3px', delay: '680ms', dur: '1.2s' },
  { left: '33%', top: '84%', size: '4px', delay: '210ms', dur: '1.4s' },
  { left: '66%', top: '60%', size: '4px', delay: '440ms', dur: '1.35s' },
  { left: '78%', top: '68%', size: '5px', delay: '120ms', dur: '1.55s' },
  { left: '84%', top: '75%', size: '4px', delay: '590ms', dur: '1.25s' },
  { left: '72%', top: '82%', size: '3px', delay: '380ms', dur: '1.45s' },
  { left: '21%', top: '88%', size: '4px', delay: '800ms', dur: '1.3s' },
  { left: '80%', top: '86%', size: '5px', delay: '260ms', dur: '1.4s' },
];

export interface WorldScreenProps {
  session: AuthSession | null;
  isGuest?: boolean;
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onRestrictedBgmChange?: (mode: RestrictedBgmMode) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
  /** 테스트·디버그용: TEST_OPEN_COMPANIONS 오버라이드 */
  testOpenCompanions?: readonly CompanionId[];
}

export function getUnlockedWorldCompanions(
  joined: readonly CompanionId[] | undefined,
  testOpen: readonly CompanionId[] = TEST_OPEN_COMPANIONS,
): Set<CompanionId> {
  return new Set<CompanionId>(['log', ...testOpen, ...(joined ?? [])]);
}

function resolvePublicAsset(relativePath: string): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

function CautionTapeBand({
  spec,
  index,
  warnState,
  marqueeRunning = true,
  cutsceneState,
}: {
  spec: CautionTapeSpec;
  index: number;
  warnState?: WarnModalState;
  marqueeRunning?: boolean;
  cutsceneState?: TapeCutsceneState;
}) {
  const repeated = spec.text.repeat(6);
  const enterDelayMs = WARNING_CHOREOGRAPHY_MS.tapeStaggers[index] ?? 200;
  const reverseIdx = CAUTION_TAPES.length - 1 - index;
  const exitDelayMs = 220 + reverseIdx * 75;

  const style = {
    '--tape-top': spec.top,
    '--tape-angle': spec.angle,
    '--tape-speed': spec.speed,
    '--tape-enter-delay': `${enterDelayMs}ms`,
    '--tape-exit-delay': `${exitDelayMs}ms`,
  } as CSSProperties;

  if (cutsceneState === 'snapped') {
    return (
      <div
        className={`rt-tape rt-tape--${spec.variant} rt-tape--${spec.layer} rt-tape--snapped`}
        style={style}
        aria-hidden="true"
      >
        <div className="rt-tape__half rt-tape__half--left">
          <div className="rt-tape__track rt-tape__track--frozen">
            <span>{repeated}</span>
          </div>
        </div>
        <div className="rt-tape__half rt-tape__half--right">
          <div className="rt-tape__track rt-tape__track--frozen">
            <span>{repeated}</span>
          </div>
        </div>
      </div>
    );
  }

  const stateClass =
    cutsceneState === 'stretching'
      ? 'rt-tape--stretching'
      : cutsceneState === 'idle'
        ? 'rt-tape--frozen'
        : warnState === 'entering'
          ? `rt-tape--entering rt-tape--from-${spec.unrollFrom}`
          : warnState === 'exiting'
            ? `rt-tape--exiting rt-tape--from-${spec.unrollFrom}`
            : '';

  const trackClass =
    cutsceneState !== undefined || !marqueeRunning
      ? 'rt-tape__track rt-tape__track--frozen'
      : `rt-tape__track rt-tape__track--${spec.dir}`;

  return (
    <div
      className={`rt-tape rt-tape--${spec.variant} rt-tape--${spec.layer} ${stateClass}`.trim()}
      style={style}
      aria-hidden="true"
    >
      <div className="rt-tape__unroll">
        <div className="rt-tape__sway">
          <div className={trackClass}>
            <span>{repeated}</span>
            <span>{repeated}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function WarningBoxContent({
  interactive,
  onCancel,
  onEnter,
}: {
  interactive: boolean;
  onCancel?: () => void;
  onEnter?: () => void;
}) {
  return (
    <>
      <div className="rt-world-warn__hz" aria-hidden="true" />
      <h2
        id={interactive ? 'rt-world-warn-heading' : undefined}
        className="rt-world-warn__title"
        data-text="WARNING"
      >
        WARNING
      </h2>
      <div className="rt-world-warn__sub">ACCESS RESTRICTED · NULL SECTOR</div>
      <p className="rt-world-warn__body">
        이 구역에는 <b>거대한 스포일러</b>가 있습니다.
        <br />
        <b>엔딩을 보기 전</b>에는 열람을 금지합니다.
      </p>
      <div className="rt-world-warn__btns">
        {interactive ? (
          <>
            <button
              type="button"
              className="rt-world-warn__btn rt-world-warn__btn--back"
              data-testid="world-warn-back"
              data-sfx="none"
              onClick={onCancel}
            >
              돌아가기
            </button>
            <button
              type="button"
              className="rt-world-warn__btn rt-world-warn__btn--go"
              data-testid="world-warn-enter"
              data-sfx="none"
              onClick={onEnter}
            >
              입장
            </button>
          </>
        ) : (
          <>
            <div className="rt-world-warn__btn rt-world-warn__btn--back" aria-hidden="true">
              돌아가기
            </div>
            <div className="rt-world-warn__btn rt-world-warn__btn--go" aria-hidden="true">
              입장
            </div>
          </>
        )}
      </div>
      <div className="rt-world-warn__hz rt-world-warn__hz--bottom" aria-hidden="true" />
    </>
  );
}

export function WorldScreen({
  isGuest = false,
  saveData,
  onNavigate,
  onRestrictedBgmChange,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  isDev = import.meta.env.DEV,
  testOpenCompanions = TEST_OPEN_COMPANIONS,
}: WorldScreenProps) {
  const { showToast } = useToast();
  const [view, setView] = useState<WorldView>('main');
  const [selectedCharId, setSelectedCharId] = useState<CompanionId>('log');
  const [detailTab, setDetailTab] = useState<CharacterDetailTab>('profile');
  const [nullTab, setNullTab] = useState<NullDetailTab>('profile');

  // 경고창 부드러운 등장(1.6s) / 대기(버그 균열 글리치) / 퇴장(0.8s)
  const [warnState, setWarnState] = useState<WarnModalState>('closed');
  const [warnMarqueeRunning, setWarnMarqueeRunning] = useState(false);
  const [warnBugRift, setWarnBugRift] = useState(false);

  // v4 컷씬 상태
  const [transitionPhase, setTransitionPhase] = useState<RestrictedTransitionPhase | null>(null);
  const [transitionRunId, setTransitionRunId] = useState(0);
  const [transitionReduced, setTransitionReduced] = useState(false);
  const [tapeStates, setTapeStates] = useState<TapeCutsceneState[]>([
    'idle',
    'idle',
    'idle',
    'idle',
  ]);
  const [modalShattering, setModalShattering] = useState(false);
  const [returnChars, setReturnChars] = useState(0);
  const [realNameChars, setRealNameChars] = useState(0);
  const [nullBgMode, setNullBgMode] = useState<CutsceneNullBgMode>('none');
  const [holoActive, setHoloActive] = useState(false);
  const [holoBlinking, setHoloBlinking] = useState(false);
  const [activeGlitchBurst, setActiveGlitchBurst] = useState<{
    id: string;
    kind: 'return' | 'swap' | 'lucid-dip' | 'holo-slip';
  } | null>(null);

  /** 방금 떠난 화면: 잠깐 위에 남아 부드럽게 사라진다 */
  const [leavingView, setLeavingView] = useState<typeof view | null>(null);
  /** 컷씬 SKIP: 검은 막이 덮였다가('in') NULL 페이지에서 걷힌다('out') */
  const [skipVeil, setSkipVeil] = useState<'in' | 'out' | null>(null);

  /** NULL 페이지 나가기: 무너짐('collapse') → 균열이 벌어지며 귀환('open') → 마무리('settle', 누를 수 있음) */
  const [nullExit, setNullExit] = useState<'collapse' | 'open' | 'settle' | null>(null);

  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const warnTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const sirenHandleRef = useRef<FileSfxHandle | null>(null);
  const inCutsceneRef = useRef(false);
  const skipCutsceneRef = useRef<() => void>(() => {});
  const onRestrictedBgmChangeRef = useRef(onRestrictedBgmChange);
  onRestrictedBgmChangeRef.current = onRestrictedBgmChange;

  const clearTransitionTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  }, []);

  const clearWarnTimers = useCallback(() => {
    for (const timer of warnTimersRef.current) {
      clearTimeout(timer);
    }
    warnTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTransitionTimers();
      clearWarnTimers();
      if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
      sirenHandleRef.current?.stop();
      sirenHandleRef.current = null;
      stopAllFileSfx(80);
    };
  }, [clearTransitionTimers, clearWarnTimers]);

  // 경고창 파일 효과음 사이렌(siren.mp3 반복, 25% 볼륨) + 대기 중 1.5~3.0초 버그 균열 글리치 (glitch_a 아주 작게)
  useEffect(() => {
    const active = warnState === 'entering' || warnState === 'open';
    if (!active) {
      if (!inCutsceneRef.current && sirenHandleRef.current) {
        sirenHandleRef.current.fadeOut(280);
        sirenHandleRef.current = null;
      }
      setWarnBugRift(false);
      return;
    }

    const reduced = getReducedMotionPreferred();
    let sirenStartTimer: ReturnType<typeof setTimeout> | null = null;

    if (!sirenHandleRef.current) {
      const delay = warnState === 'entering' && !reduced ? WARNING_CHOREOGRAPHY_MS.sirenStart : 80;
      sirenStartTimer = setTimeout(() => {
        if (!sirenHandleRef.current) {
          sirenHandleRef.current = playFileSfx('siren', {
            loop: true,
            gainScale: WARNING_CHOREOGRAPHY_MS.sirenGainScale,
            playbackRate: 1,
            preservesPitch: false,
          });
        }
      }, delay);
    }

    let riftTimer: ReturnType<typeof setTimeout> | null = null;
    let riftOffTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextBugRift = () => {
      if (reduced || warnState !== 'open') return;
      const span =
        WARNING_CHOREOGRAPHY_MS.bugRiftMaxInterval - WARNING_CHOREOGRAPHY_MS.bugRiftMinInterval;
      const waitMs =
        WARNING_CHOREOGRAPHY_MS.bugRiftMinInterval + Math.floor(Math.random() * span);
      riftTimer = setTimeout(() => {
        setWarnBugRift(true);
        playFileSfx('glitch_a', { gainScale: 0.25 });
        riftOffTimer = setTimeout(() => {
          setWarnBugRift(false);
          scheduleNextBugRift();
        }, WARNING_CHOREOGRAPHY_MS.bugRiftDuration);
      }, waitMs);
    };
    scheduleNextBugRift();

    return () => {
      if (sirenStartTimer !== null) clearTimeout(sirenStartTimer);
      if (riftTimer !== null) clearTimeout(riftTimer);
      if (riftOffTimer !== null) clearTimeout(riftOffTimer);
      setWarnBugRift(false);
    };
  }, [warnState]);

  // 연출 중 키보드 입력 차단 (SKIP 버튼과 ESC만 통과)
  useEffect(() => {
    if (!transitionPhase) return;
    const blockKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest('.rt-skip')) return;
      if (event.key === 'Escape') skipCutsceneRef.current();
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', blockKey, true);
    return () => window.removeEventListener('keydown', blockKey, true);
  }, [transitionPhase]);

  const unlockedSet = useMemo(
    () => getUnlockedWorldCompanions(saveData?.party.joined, testOpenCompanions),
    [saveData?.party.joined, testOpenCompanions],
  );

  const selectedCharacter = useMemo(
    () => WORLD_DATA.characters.find((c) => c.id === selectedCharId) ?? WORLD_DATA.characters[0]!,
    [selectedCharId],
  );

  const returnSubtitleGraphemes = useMemo(
    () => Array.from(NULL_DATA.transitionSubtitle),
    [],
  );

  // 유저 본명(없거나 비어 있으면 "???"). 로그나 파일에 절대 기록하지 않는다.
  const resolvedRealName = useMemo(() => {
    const trimmed = saveData?.profile.realName?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : REALNAME_FALLBACK;
  }, [saveData?.profile.realName]);

  const realNameGraphemes = useMemo(() => Array.from(resolvedRealName), [resolvedRealName]);
  const cutsceneCssVars = useMemo(
    () => buildCutsceneCssVars(realNameGraphemes.length),
    [realNameGraphemes.length],
  );

  const worldBgCssVar = `url("${resolvePublicAsset('assets/ui/world/bg.webp')}")`;
  const worldBannerCssVar = `url("${resolvePublicAsset('assets/ui/world/banner.webp')}")`;
  const nullFullArtUrl = resolvePublicAsset('assets/ui/world/null_full.webp');
  const cutNullStandUrl = resolvePublicAsset('assets/ui/world/cut_null_stand.webp');
  const cutNullReachUrl = resolvePublicAsset('assets/ui/world/cut_null_reach.webp');

  const switchView = (next: typeof view, fadeMs = WORLD_VIEW_FADE_MS) => {
    if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
    setLeavingView(view);
    setView(next);
    leaveTimerRef.current = setTimeout(() => {
      setLeavingView(null);
      leaveTimerRef.current = null;
    }, fadeMs);
  };
  const isShown = (target: typeof view) => view === target || leavingView === target;
  const stageProps = (target: typeof view) =>
    view === target
      ? { inert: nullExit === 'collapse' || nullExit === 'open' }
      : { inert: true, 'aria-hidden': true, 'data-leaving': nullExit ? 'rift' : 'true' };

  const handleOpenBanner = () => {
    if (transitionPhase || nullExit || warnState !== 'closed') return;
    playUiSfx('world_card');
    switchView('world-intro');
  };

  const handleSelectCharacter = (entry: WorldCharacterEntry) => {
    if (transitionPhase || nullExit || warnState !== 'closed') return;
    if (!unlockedSet.has(entry.id)) {
      playUiSfx('deny');
      showToast('아직 만나지 못한 동료예요');
      return;
    }
    playUiSfx('world_card');
    setSelectedCharId(entry.id);
    setDetailTab('profile');
    switchView('character');
  };

  const handleOpenWarning = () => {
    if (transitionPhase || nullExit || warnState !== 'closed') return;
    clearWarnTimers();
    preloadCutsceneFileSfx();

    const reduced = getReducedMotionPreferred();
    if (reduced) {
      setWarnMarqueeRunning(false);
      setWarnState('open');
      return;
    }

    setWarnMarqueeRunning(false);
    setWarnState('entering');

    const pushWarnTimer = (fn: () => void, ms: number) => {
      warnTimersRef.current.push(setTimeout(fn, ms));
    };

    // 1.2s: 마키 텍스트 흐름 개시
    pushWarnTimer(() => {
      setWarnMarqueeRunning(true);
    }, WARNING_CHOREOGRAPHY_MS.sirenStart);

    // 1.6s: 등장 완료 -> 대기(idle) 진입
    pushWarnTimer(() => {
      setWarnState('open');
    }, WARNING_CHOREOGRAPHY_MS.entranceTotal);
  };

  const handleCancelWarning = () => {
    if (transitionPhase || (warnState !== 'entering' && warnState !== 'open')) return;
    clearWarnTimers();
    if (sirenHandleRef.current) {
      sirenHandleRef.current.fadeOut(280);
      sirenHandleRef.current = null;
    }

    const reduced = getReducedMotionPreferred();
    if (reduced) {
      setWarnState('closed');
      return;
    }

    setWarnMarqueeRunning(false);
    setWarnState('exiting');
    warnTimersRef.current.push(
      setTimeout(() => {
        setWarnState('closed');
      }, WARNING_CHOREOGRAPHY_MS.exitTotal),
    );
  };

  const handleEnterRestricted = () => {
    if (transitionPhase) return;
    clearTransitionTimers();
    clearWarnTimers();
    preloadCutsceneFileSfx();

    inCutsceneRef.current = true;
    setWarnState('closed');
    setWarnMarqueeRunning(false);
    setReturnChars(0);
    setRealNameChars(0);
    setTapeStates(['idle', 'idle', 'idle', 'idle']);
    setModalShattering(false);
    setNullBgMode('none');
    setHoloActive(false);
    setHoloBlinking(false);
    setActiveGlitchBurst(null);

    // 자막 구간 NULL 배경 그림 사전 디코드
    if (typeof Image !== 'undefined') {
      const preloadStand = new Image();
      preloadStand.src = cutNullStandUrl;
      const preloadReach = new Image();
      preloadReach.src = cutNullReachUrl;
    }

    const reducedMotion = getReducedMotionPreferred();
    setTransitionReduced(reducedMotion);
    setTransitionRunId((prev) => prev + 1);

    const pushTimer = (fn: () => void, ms: number) => {
      timersRef.current.push(setTimeout(fn, ms));
    };

    // 입장 즉시 기존 BGM 끊고 restricted.mp3 시작
    onRestrictedBgmChangeRef.current?.('start-restricted');

    if (reducedMotion) {
      if (sirenHandleRef.current) {
        sirenHandleRef.current.fadeOut(280);
        sirenHandleRef.current = null;
      }

      const rTl = buildReducedCutsceneTimeline(realNameGraphemes.length);
      const fadeIn = getReducedCutsceneStage('reduced-fadein', rTl.stages);
      const ret = getReducedCutsceneStage('reduced-return', rTl.stages);
      const lucid = getReducedCutsceneStage('reduced-lucid', rTl.stages);
      const real = getReducedCutsceneStage('reduced-realname', rTl.stages);
      const reveal = getReducedCutsceneStage('reduced-reveal', rTl.stages);

      setTransitionPhase('reduced-fadein');
      playFileSfx('glitch_long', { gainScale: 0.7 });

      pushTimer(() => {
        setTransitionPhase('reduced-return');
        setNullBgMode('stand');
        setReturnChars(returnSubtitleGraphemes.length);
        onRestrictedBgmChangeRef.current?.('duck-restricted');
        playFileSfx('type_1', { gainScale: 0.3 });
      }, fadeIn.endMs);

      pushTimer(() => {
        setTransitionPhase('reduced-lucid');
        setNullBgMode('reach');
        playFileSfx('glitch_c', { gainScale: 0.85 });
      }, ret.endMs);

      pushTimer(() => {
        playFileSfx('glass_break', { gainScale: 0.9 });
      }, Math.max(ret.endMs + 400, lucid.endMs - 900));

      pushTimer(() => {
        setTransitionPhase('reduced-realname');
      }, lucid.endMs);

      // 동작 줄이기에서도 본명은 0.45초 일정 박자 + type_1~3 번갈아 재생
      for (let i = 0; i < realNameGraphemes.length; i++) {
        const nextCount = i + 1;
        const typeId = TYPE_FILE_SFX_SEQUENCE[i % TYPE_FILE_SFX_SEQUENCE.length]!;
        pushTimer(() => {
          setRealNameChars(nextCount);
          playFileSfx(typeId, { gainScale: 0.9 });
        }, rTl.realNameStartMs + i * rTl.realNameCharStepMs);
      }

      // NULL 페이지 사전 마운트 (세계관 잔상 방지)
      pushTimer(() => {
        setNullTab('profile');
        setView('null');
      }, Math.max(real.startMs + 400, real.endMs - 400));

      pushTimer(() => {
        setNullBgMode('none');
        setTransitionPhase('reduced-reveal');
        onRestrictedBgmChangeRef.current?.('unduck-restricted');
        playFileSfx('whoosh_in', { gainScale: 1 });
      }, reveal.startMs);

      pushTimer(() => {
        inCutsceneRef.current = false;
        setTransitionPhase(null);
      }, rTl.totalMs);
      return;
    }

    const tl = buildCutsceneTimeline(realNameGraphemes.length);
    const slowmo = getCutsceneStage('slow-motion', tl.stages);
    const tapeSnap = getCutsceneStage('tape-snap', tl.stages);
    const modalShatter = getCutsceneStage('modal-shatter', tl.stages);
    const holo = getCutsceneStage('holo-poweroff', tl.stages);
    const black = getCutsceneStage('black-silence', tl.stages);
    const subReturn = getCutsceneStage('sub-return', tl.stages);
    const subReturnGlitch = getCutsceneStage('sub-return-glitch', tl.stages);
    const subLucidFlicker = getCutsceneStage('sub-lucid-flicker', tl.stages);
    const subLucidShatter = getCutsceneStage('sub-lucid-shatter', tl.stages);
    const subRealName = getCutsceneStage('sub-realname', tl.stages);
    const suckIn = getCutsceneStage('suck-in-light', tl.stages);
    const reveal = getCutsceneStage('white-reveal', tl.stages);

    // 0.0 ~ 0.25s: 거미줄 금감 대신 화면 전체 깨지는 필터 + glitch_b
    setTransitionPhase('screen-glitch');
    playFileSfx('glitch_b', { gainScale: 1 });

    // 사이렌이 아직 켜지지 않았다면 슬로우 모션 감속용으로 작게 시작
    if (!sirenHandleRef.current) {
      sirenHandleRef.current = playFileSfx('siren', {
        loop: true,
        gainScale: WARNING_CHOREOGRAPHY_MS.sirenGainScale,
        playbackRate: 1,
        preservesPitch: false,
      });
    }

    // 0.25 ~ 2.60s: 슬로우 모션 — 사이렌 재생속도 1.0 -> 0.5 서서히 늘어짐
    pushTimer(() => {
      setTransitionPhase('slow-motion');
      sirenHandleRef.current?.rampPlaybackRate(0.5, slowmo.endMs - slowmo.startMs);
    }, slowmo.startMs);

    // 2.60 ~ 4.80s: 경고띠 4줄 0.5초 간격 순차 끊어짐 + 띠마다 glitch_a
    pushTimer(() => {
      setTransitionPhase('tape-snap');
      if (sirenHandleRef.current) {
        sirenHandleRef.current.fadeOut(480);
        sirenHandleRef.current = null;
      }
    }, tapeSnap.startMs);

    for (let i = 0; i < CAUTION_TAPES.length; i++) {
      const stretchAt = tapeSnap.startMs + i * CUTSCENE_TAPE_SNAP_STAGGER_MS;
      const snapAt = stretchAt + CUTSCENE_TAPE_STRETCH_MS;

      pushTimer(() => {
        setTapeStates((prev) => prev.map((st, idx) => (idx === i ? 'stretching' : st)));
      }, stretchAt);

      pushTimer(() => {
        playFileSfx('glitch_a', { gainScale: 0.9 });
        setTapeStates((prev) => prev.map((st, idx) => (idx === i ? 'snapped' : st)));
      }, snapAt);
    }

    // 4.80 ~ 5.80s: 경고창 부서짐 + glitch_c
    pushTimer(() => {
      setTransitionPhase('modal-shatter');
      setModalShattering(true);
      playFileSfx('glitch_c', { gainScale: 1 });
    }, modalShatter.startMs);

    // 5.60 ~ 8.00s: 홀로그램 주사선 꺼짐 (2.4초) + glitch_long + BGM 40% 덕킹
    pushTimer(() => {
      setTransitionPhase('holo-poweroff');
      playFileSfx('glitch_long', { gainScale: 1 });
      onRestrictedBgmChangeRef.current?.('duck-restricted');
    }, holo.startMs);

    // 8.00 ~ 8.40s: 완전 칠흑 정적 + NULL 페이지 사전 마운트 (세계관 화면 비침 원천 차단)
    pushTimer(() => {
      setNullTab('profile');
      setView('null');
      setTransitionPhase('black-silence');
    }, black.startMs);

    // 8.20s: 서 있는 NULL 그림(cut_null_stand) 검정에서 1.2s 천천히 떠오름
    pushTimer(() => {
      setNullBgMode('stand');
    }, tl.bg.standStart);

    // 8.40 ~ 10.20s: "돌아올 시간이야" 한 글자씩 타이핑 + 글자마다 type_* 아주 작게
    pushTimer(() => {
      setTransitionPhase('sub-return');
      setReturnChars(1);
      if (returnSubtitleGraphemes[0]?.trim()) {
        playFileSfx('type_1', { gainScale: 0.28 });
      }
    }, subReturn.startMs);

    const returnStepMs = CUTSCENE_V3_CONFIG.subReturnCharStepMs;
    let returnTypeIdx = 1;
    for (let i = 1; i < returnSubtitleGraphemes.length; i++) {
      const nextCount = i + 1;
      const ch = returnSubtitleGraphemes[i] ?? '';
      const chosenType = ch.trim()
        ? TYPE_FILE_SFX_SEQUENCE[returnTypeIdx++ % TYPE_FILE_SFX_SEQUENCE.length]!
        : null;
      pushTimer(() => {
        setReturnChars(nextCount);
        if (chosenType) {
          playFileSfx(chosenType, { gainScale: 0.28 });
        }
      }, subReturn.startMs + i * returnStepMs);
    }

    // 10.20 ~ 10.80s: 자막 1 가로 줄 단위 분산 소멸 + 화면 전체 글리치 띠 3회 + glitch_a
    pushTimer(() => {
      setTransitionPhase('sub-return-glitch');
      playFileSfx('glitch_a', { gainScale: 0.75 });
    }, subReturnGlitch.startMs);

    for (const burst of CUTSCENE_RETURN_GLITCH_BURSTS_MS) {
      pushTimer(() => {
        setActiveGlitchBurst({ id: burst.id, kind: 'return' });
      }, subReturnGlitch.startMs + burst.offsetMs);
      pushTimer(() => {
        setActiveGlitchBurst((curr) => (curr?.id === burst.id ? null : curr));
      }, subReturnGlitch.startMs + burst.offsetMs + burst.durationMs);
    }

    // 10.60 ~ 11.20s (0.6초, 앞 구간 끝 0.2초 전 겹침): 서 있는 그림 -> 손 뻗는 그림 부드러운 교차 페이드 + 화면 전체 띠 프리뷰 + glitch_c
    pushTimer(() => {
      setNullBgMode('swapping');
      playFileSfx('glitch_c', { gainScale: 0.95 });
    }, tl.bg.swapStart);

    for (const burst of CUTSCENE_BG_SWAP_BURSTS_MS) {
      pushTimer(() => {
        setActiveGlitchBurst({ id: burst.id, kind: 'swap' });
      }, tl.bg.swapStart + burst.offsetMs);
      pushTimer(() => {
        setActiveGlitchBurst((curr) => (curr?.id === burst.id ? null : curr));
      }, tl.bg.swapStart + burst.offsetMs + burst.durationMs);
    }

    pushTimer(() => {
      setNullBgMode('reach');
    }, tl.bg.swapEnd);

    // 10.80 ~ 13.00s: "루시드" 형광등 깜빡임 + 일러스트 홀로그램·느린 줌·숨 쉬는 맥동 개시
    pushTimer(() => {
      setTransitionPhase('sub-lucid-flicker');
      setHoloActive(true);
    }, subLucidFlicker.startMs);

    // v5 홀로그램: 1.5~3초에 한 번, 0.05초 동안 그림 전체 불투명도 90% 깜빡임
    for (const blink of CUTSCENE_HOLO_BLINKS_MS) {
      const at = subLucidFlicker.startMs + blink.offsetMs;
      if (at < suckIn.startMs - 100) {
        pushTimer(() => {
          setHoloBlinking(true);
        }, at);
        pushTimer(() => {
          setHoloBlinking(false);
        }, at + blink.durationMs);
      }
    }

    // v5 홀로그램: 가끔(2회) 화면 끝에서 끝까지 가로 한 줄(4~10px) 4~8px 어긋남
    for (const slip of CUTSCENE_HOLO_SLIPS_MS) {
      const at = subLucidFlicker.startMs + slip.offsetMs;
      if (at < suckIn.startMs - 120) {
        pushTimer(() => {
          setActiveGlitchBurst({ id: slip.id, kind: 'holo-slip' });
        }, at);
        pushTimer(() => {
          setActiveGlitchBurst((curr) => (curr?.id === slip.id ? null : curr));
        }, at + slip.durationMs);
      }
    }

    for (const dip of CUTSCENE_LUCID_FLICKER_DIPS_MS) {
      pushTimer(() => {
        setActiveGlitchBurst({ id: dip.id, kind: 'lucid-dip' });
      }, subLucidFlicker.startMs + dip.offsetMs);
      pushTimer(() => {
        setActiveGlitchBurst((curr) => (curr?.id === dip.id ? null : curr));
      }, subLucidFlicker.startMs + dip.offsetMs + dip.durationMs);
    }

    for (const tickOffset of CUTSCENE_LUCID_FLICKER_TICKS_MS) {
      pushTimer(() => {
        playFileSfx('glitch_a', { gainScale: 0.14 });
      }, subLucidFlicker.startMs + tickOffset);
    }

    // 13.00 ~ 14.60s: "루시드" 캔버스 유리 금(0.25s) + 산산조각(80~140조각, 1.6초) + glass_break (NULL 배경·줌 유지!)
    pushTimer(() => {
      setTransitionPhase('sub-lucid-shatter');
      setActiveGlitchBurst(null);
      playFileSfx('glass_break', { gainScale: 1 });
    }, subLucidShatter.startMs);

    // 14.60s ~ : 담백한 붉은 본명(또는 ???) 0.45초 일정 박자 + type_1~3 번갈아 + 1초 여운 (NULL 배경 유지)
    pushTimer(() => {
      setTransitionPhase('sub-realname');
    }, subRealName.startMs);

    for (let i = 0; i < realNameGraphemes.length; i++) {
      const nextCount = i + 1;
      const typeId = TYPE_FILE_SFX_SEQUENCE[i % TYPE_FILE_SFX_SEQUENCE.length]!;
      pushTimer(() => {
        setRealNameChars(nextCount);
        playFileSfx(typeId, { gainScale: 0.9 });
      }, tl.realNameStartMs + i * tl.realNameCharStepMs);
    }

    // 1초 여운 뒤: whoosh_in + 가운데로 빨려 들어가며 부드러운 단일 빛 폭발 + BGM 100% 복원
    pushTimer(() => {
      setTransitionPhase('suck-in-light');
      playFileSfx('whoosh_in', { gainScale: 1 });
      onRestrictedBgmChangeRef.current?.('unduck-restricted');
    }, suckIn.startMs);

    // 순백 피크 직후 NULL 배경·홀로그램 제거하고 흰 빛이 걷히며 새 NULL 페이지 직결
    pushTimer(() => {
      setNullBgMode('none');
      setHoloActive(false);
      setHoloBlinking(false);
      setTransitionPhase('white-reveal');
    }, reveal.startMs);

    // 연출 완료
    pushTimer(() => {
      inCutsceneRef.current = false;
      setTransitionPhase(null);
    }, tl.totalMs);
  };

  // SKIP: 남은 컷씬을 건너뛰고, 짧은 암전 뒤 바로 NULL 페이지로 간다
  const handleSkipCutscene = () => {
    if (!transitionPhase || skipVeil || CUTSCENE_UNSKIPPABLE.has(transitionPhase)) return;
    clearTransitionTimers();
    if (sirenHandleRef.current) {
      sirenHandleRef.current.fadeOut(CUTSCENE_SKIP_MS.cover);
      sirenHandleRef.current = null;
    }
    stopAllFileSfx(CUTSCENE_SKIP_MS.cover);
    setSkipVeil('in');

    timersRef.current.push(
      setTimeout(() => {
        inCutsceneRef.current = false;
        setNullBgMode('none');
        setHoloActive(false);
        setHoloBlinking(false);
        setActiveGlitchBurst(null);
        setModalShattering(false);
        setNullTab('profile');
        setView('null');
        setTransitionPhase(null);
        onRestrictedBgmChangeRef.current?.('unduck-restricted');
        setSkipVeil('out');
      }, CUTSCENE_SKIP_MS.cover),
      setTimeout(() => setSkipVeil(null), CUTSCENE_SKIP_MS.cover + CUTSCENE_SKIP_MS.reveal),
    );
  };
  skipCutsceneRef.current = handleSkipCutscene;

  const handleExitNull = () => {
    if (transitionPhase || nullExit) return;
    if (getReducedMotionPreferred()) {
      playUiSfx('back');
      switchView('main');
      onRestrictedBgmChangeRef.current?.('restore');
      return;
    }

    playFileSfx('glitch_b', { gainScale: 0.6 });
    onRestrictedBgmChangeRef.current?.('duck-restricted');
    setNullExit('collapse');
    switchView('main', NULL_EXIT_MS.swap);
    timersRef.current.push(
      setTimeout(() => {
        setNullExit('open');
        playFileSfx('whoosh_in', { gainScale: 0.5 });
        onRestrictedBgmChangeRef.current?.('restore');
      }, NULL_EXIT_MS.open),
      setTimeout(() => setNullExit('settle'), NULL_EXIT_MS.interactive),
      setTimeout(() => setNullExit(null), NULL_EXIT_MS.total),
    );
  };

  const handleBackToMain = () => {
    if (transitionPhase) return;
    playUiSfx('back');
    switchView('main');
  };

  const visibleReturnSubtitle = returnSubtitleGraphemes.slice(0, returnChars).join('');
  const visibleRealName = realNameGraphemes.slice(0, realNameChars).join('');
  const isNullView = view === 'null' || nullExit === 'collapse';
  // PC 바깥 그리드: 경고창은 남색 유지, 입장을 누르면 검정, 컷신이 끝나 NULL 페이지가 드러나는 순간 붉은색
  const nullRevealed =
    isNullView &&
    (!transitionPhase || transitionPhase === 'white-reveal' || transitionPhase === 'reduced-reveal');
  usePcBackdropTone(nullRevealed ? 'red' : transitionPhase ? 'dark' : 'navy');
  const showWarnModal = warnState !== 'closed';

  const showCutsceneSceneA =
    transitionPhase === 'screen-glitch' ||
    transitionPhase === 'slow-motion' ||
    transitionPhase === 'tape-snap' ||
    transitionPhase === 'modal-shatter' ||
    transitionPhase === 'holo-poweroff';

  const isSuckingIn = transitionPhase === 'suck-in-light';
  const activeNullTabMeta = NULL_TABS.find((t) => t.id === nullTab) ?? NULL_TABS[0]!;
  const activeGlitchStrips: readonly FullWidthGlitchStripSpec[] = useMemo(() => {
    if (!activeGlitchBurst) return [];
    if (activeGlitchBurst.kind === 'return') {
      return RETURN_GLITCH_STRIP_SETS[activeGlitchBurst.id] ?? [];
    }
    if (activeGlitchBurst.kind === 'swap') {
      return BG_SWAP_STRIP_SETS[activeGlitchBurst.id] ?? [];
    }
    if (activeGlitchBurst.kind === 'holo-slip') {
      return HOLO_SLIP_STRIP_SETS[activeGlitchBurst.id] ?? [];
    }
    return LUCID_DIP_STRIP_SETS[activeGlitchBurst.id] ?? [];
  }, [activeGlitchBurst]);
  const activeGlitchStripImgUrl =
    activeGlitchBurst?.kind === 'return' ? cutNullStandUrl : cutNullReachUrl;

  return (
    <main
      className={`rt-screen rt-world ${isNullView ? 'rt-world--null' : 'rt-world--cinema'}${
        nullExit ? ' rt-world--returning' : ''
      }`}
      aria-label="세계관 화면"
      data-testid="world-screen"
      data-world-view={view}
      style={
        {
          '--rt-world-bg-img': worldBgCssVar,
          '--rt-world-banner-img': worldBannerCssVar,
        } as CSSProperties
      }
    >
      {/* ───── 1. 세계관 메인 (B안 · 영화 타이틀 톤) ───── */}
      {isShown('main') && (
        <div className="rt-world__stage" data-testid="world-main" {...stageProps('main')}>
          <div className="rt-world__scroll">
            <div className="rt-world__canvas">
              <div className="rt-world__bgslot" aria-hidden="true" data-testid="world-bgslot" />
              <div className="rt-world__ground">
                <header className="rt-world__header">
                  <div className="rt-world__kicker">{WORLD_DATA.worldIntro.kicker}</div>
                  <h1 className="rt-world__title">{WORLD_DATA.worldIntro.title}</h1>
                </header>

                <button
                  type="button"
                  className="rt-world-card rt-world-banner"
                  data-testid="world-intro-banner"
                  data-sfx="none"
                  onClick={handleOpenBanner}
                >
                  <span className="rt-world-banner__bg" aria-hidden="true" />
                  <span className="rt-world-card__lab rt-world-banner__lab">
                    <span className="rt-world-card__en">{WORLD_DATA.worldIntro.bannerEn}</span>
                    <span className="rt-world-card__ko">{WORLD_DATA.worldIntro.bannerKo}</span>
                  </span>
                  <span className="rt-world-card__go" aria-hidden="true">
                    {WORLD_DATA.worldIntro.bannerAction}
                  </span>
                </button>

                <section className="rt-world__grid" aria-label="동료 목록">
                  {WORLD_DATA.characters.map((entry, idx) => {
                    const unlocked = unlockedSet.has(entry.id);
                    const artPath =
                      !unlocked && entry.cardArt.lockedPath
                        ? entry.cardArt.lockedPath
                        : entry.cardArt.path;

                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className={`rt-world-char ${unlocked ? '' : 'rt-world-char--locked'}`.trim()}
                        data-testid={`world-card-${entry.id}`}
                        data-locked={unlocked ? 'false' : 'true'}
                        data-sfx="none"
                        style={
                          {
                            '--tone': entry.theme.tone,
                            '--tone-rgb': entry.theme.toneRgb,
                            '--ink': unlocked ? entry.theme.ink : entry.theme.tone,
                            '--sweep-delay': `${idx * -1.7}s`,
                          } as CSSProperties
                        }
                        onClick={() => handleSelectCharacter(entry)}
                      >
                        <span className="rt-world-char__in">
                          <img
                            src={resolvePublicAsset(artPath)}
                            alt={unlocked ? `${entry.nameKo} 카드` : '잠긴 동료 실루엣'}
                            className="rt-world-char__img"
                            style={{ objectPosition: entry.cardArt.objectPosition }}
                          />
                          <span className="rt-world-char__lines" aria-hidden="true" />
                          <span className="rt-world-char__sweep" aria-hidden="true" />
                          <span className="rt-world-char__no">
                            {entry.theme.no}. {unlocked ? entry.nameEn : '? ? ?'}
                          </span>
                          <span className="rt-world-char__rule" aria-hidden="true" />
                          <span className="rt-world-char__name">
                            {unlocked ? entry.nameKo : '???'}
                          </span>
                          <span className="rt-world-char__corner" aria-hidden="true" />
                          {unlocked ? (
                            <span className="rt-world-char__go" aria-hidden="true">
                              &gt;
                            </span>
                          ) : (
                            <span
                              className="rt-world-char__lock"
                              data-testid={`world-card-lock-${entry.id}`}
                            >
                              {entry.joinZone}구역에서 합류
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </section>
              </div>

              {/* 배경 그림의 지하 공간. 버튼은 늘 이 칸 가운데에 온다. */}
              <div className="rt-world__under">
                <button
                  type="button"
                  className="rt-world-forbid"
                  data-testid="world-restricted-btn"
                  data-sfx="none"
                  onClick={handleOpenWarning}
                >
                  <span className="rt-world-forbid__in">
                    <span className="rt-world-forbid__ic" aria-hidden="true">
                      !
                    </span>
                    <span className="rt-world-forbid__text">
                      출입 금지 구역
                      <small>RESTRICTED · 접근 주의</small>
                    </span>
                    <span className="rt-world-forbid__arrow" aria-hidden="true">
                      ▶
                    </span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───── 2. 레트로니아 소개 (빈 틀) ───── */}
      {isShown('world-intro') && (
        <div className="rt-world__stage rt-world-intro" data-testid="world-intro-detail" {...stageProps('world-intro')}>
          <div className="rt-world__letterbox rt-world__letterbox--top" aria-hidden="true" />
          <button
            type="button"
            className="rt-world-detail__back"
            data-testid="world-intro-back"
            data-sfx="none"
            onClick={handleBackToMain}
          >
            ‹ BACK
          </button>

          <div className="rt-world-intro__body">
            <div className="rt-world__kicker">{WORLD_DATA.worldIntro.bannerEn}</div>
            <h1 className="rt-world-intro__title">{WORLD_DATA.worldIntro.detailTitle}</h1>
            <div className="rt-world-intro__box">{WORLD_DATA.worldIntro.detailBody}</div>
          </div>

          <div className="rt-world__letterbox rt-world__letterbox--bottom" aria-hidden="true" />
          <div className="rt-world__grain" aria-hidden="true" />
        </div>
      )}

      {/* ───── 3. 인물 상세 (NULL 페이지와 같은 구성, 색만 인물별) ───── */}
      {isShown('character') && (
        <div
          className="rt-world__stage rt-wchar"
          data-testid={`world-detail-${selectedCharacter.id}`}
          {...stageProps('character')}
          style={
            {
              '--tone': selectedCharacter.theme.tone,
              '--tone-rgb': selectedCharacter.theme.toneRgb,
            } as CSSProperties
          }
        >
          <div className="rt-wchar__grid" aria-hidden="true" />
          <div className="rt-wchar__aura" aria-hidden="true" />
          <div className="rt-wchar__streak" aria-hidden="true" />
          <div className="rt-wchar__pixels" aria-hidden="true">
            {NULL_EDGE_PIXELS.map((px, idx) => (
              <span
                key={idx}
                className="rt-wchar__px"
                style={
                  {
                    [px.side]: px.offset,
                    top: px.top,
                    width: px.size,
                    height: px.size,
                    animationDuration: px.dur,
                    animationDelay: px.delay,
                  } as CSSProperties
                }
              />
            ))}
          </div>

          <div className="rt-wchar__scroll">
            <div className="rt-wchar__top">
              <button
                type="button"
                className="rt-wchar__back"
                data-testid="world-detail-back"
                data-sfx="none"
                onClick={handleBackToMain}
              >
                &lt; BACK
              </button>
              <div className="rt-wchar__k">// SECTOR: ZONE-{selectedCharacter.joinZone}</div>
            </div>

            <header className="rt-wchar__hd">
              <div className="rt-wchar__file">FILE_{selectedCharacter.theme.no}</div>
              <h1 className="rt-wchar__t" data-text={selectedCharacter.nameEn}>
                {selectedCharacter.nameEn}
              </h1>
              <div className="rt-wchar__ko-wrap">
                <span className="rt-wchar__ko">{selectedCharacter.nameKo}</span>
                <span className="rt-wchar__ko-bar" aria-hidden="true" />
              </div>
              <div className="rt-wchar__intro">{selectedCharacter.intro}</div>
            </header>

            <div className={`rt-wchar__art-stage rt-wchar__art-stage--${selectedCharacter.heroArt.kind}`}>
              <div className="rt-wchar__art">
                <img
                  src={resolvePublicAsset(selectedCharacter.heroArt.path)}
                  alt={`${selectedCharacter.nameKo} 상세 이미지`}
                  className="rt-wchar__art-img"
                  style={{ objectPosition: selectedCharacter.heroArt.objectPosition }}
                />
                <img
                  src={resolvePublicAsset(selectedCharacter.heroArt.path)}
                  alt=""
                  aria-hidden="true"
                  className="rt-wchar__art-img rt-wchar__art-ghost"
                  style={{ objectPosition: selectedCharacter.heroArt.objectPosition }}
                />
              </div>
              <div className="rt-wchar__art-scan" aria-hidden="true" />
              <div className="rt-wchar__art-floor" aria-hidden="true" />
              <div className="rt-wchar__art-frame" aria-hidden="true" />
            </div>

            <section className="rt-wchar__data">
              <p className="rt-wchar__quote">“{selectedCharacter.quote}”</p>
              <dl className="rt-wchar__spec">
                <div>
                  <dt>역할</dt>
                  <dd>{selectedCharacter.role}</dd>
                </div>
                <div>
                  <dt>색</dt>
                  <dd>{selectedCharacter.colorLabel}</dd>
                </div>
                <div>
                  <dt>합류</dt>
                  <dd>{selectedCharacter.joinChapter}</dd>
                </div>
              </dl>
            </section>

            <div className="rt-wchar__tabs" role="tablist" aria-label="인물 정보 탭">
              {DETAIL_TABS.map((tab) => {
                const active = detailTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`world-detail-tab-${tab.id}`}
                    className={`rt-wchar__tab ${active ? 'is-on' : ''}`.trim()}
                    onClick={() => setDetailTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="rt-wchar__panel" data-testid="world-detail-panel">
              <div className="rt-wchar__panel-code">
                {DETAIL_TABS.find((tab) => tab.id === detailTab)?.code}
              </div>
              {detailTab === 'profile' && (
                <>
                  <p>{selectedCharacter.personality}</p>
                  <h4>TMI</h4>
                  <ul>
                    {selectedCharacter.tmi.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
              {detailTab === 'combat' && <p>{selectedCharacter.combat}</p>}
              {detailTab === 'relations' && <p>{selectedCharacter.relations}</p>}
              {detailTab === 'fragments' && (
                <div className="rt-wchar__wip" data-testid="world-detail-fragments-wip">
                  호감도로 열리는 이야기 — 준비 중
                </div>
              )}
            </div>
          </div>
          <div className="rt-wchar__scanlines" aria-hidden="true" />
        </div>
      )}

      {/* ───── 4. NULL 페이지 (검정 #060606 + 붉은 글리치 + null_full.webp) ───── */}
      {isShown('null') && (
        <div className="rt-world__stage rt-world-null" data-testid="world-null-page" {...stageProps('null')}>
          <div className="rt-world-null__grid" aria-hidden="true" />
          <div className="rt-world-null__aura" aria-hidden="true" />
          <div className="rt-world-null__scanlines" aria-hidden="true" />
          <div className="rt-world-null__streak" aria-hidden="true" />

          <div className="rt-world-null__pixels" aria-hidden="true">
            {NULL_EDGE_PIXELS.map((px, idx) => (
              <span
                key={idx}
                className="rt-world-null__px"
                style={
                  {
                    [px.side]: px.offset,
                    top: px.top,
                    width: px.size,
                    height: px.size,
                    animationDuration: px.dur,
                    animationDelay: px.delay,
                  } as CSSProperties
                }
              />
            ))}
          </div>

          <div className="rt-world-null__scroll">
            <div className="rt-world-null__top">
              <button
                type="button"
                className="rt-world-null__exit"
                data-testid="world-null-exit"
                data-sfx="none"
                onClick={handleExitNull}
              >
                ‹ EXIT
              </button>
              <div className="rt-world-null__k">{NULL_DATA.sectorLabel}</div>
            </div>

            <header className="rt-world-null__hd">
              <h1 className="rt-world-null__t" data-text={NULL_DATA.codename}>
                {NULL_DATA.codename}
              </h1>
              <div className="rt-world-null__ko-wrap">
                <span className="rt-world-null__ko">{NULL_DATA.realName}</span>
                <span className="rt-world-null__ko-bar" aria-hidden="true" />
              </div>
            </header>

            <div className="rt-world-null__art-stage">
              {(!transitionPhase ||
                transitionPhase === 'white-reveal' ||
                transitionPhase === 'reduced-reveal') && (
                <div key={`null-art-${transitionRunId}`} className="rt-world-null__art-assembly">
                  <div className="rt-world-null__art-float">
                    <img
                      src={nullFullArtUrl}
                      alt="NULL 전신 일러스트"
                      className="rt-world-null__art-img"
                      data-testid="world-null-art"
                    />
                    <img
                      src={nullFullArtUrl}
                      alt=""
                      aria-hidden="true"
                      className="rt-world-null__art-ghost rt-world-null__art-ghost--a"
                    />
                    <img
                      src={nullFullArtUrl}
                      alt=""
                      aria-hidden="true"
                      className="rt-world-null__art-ghost rt-world-null__art-ghost--b"
                    />
                  </div>
                  <div className="rt-world-null__art-scan" aria-hidden="true" />
                </div>
              )}
              <div className="rt-world-null__art-floor" aria-hidden="true" />
            </div>

            <section className="rt-world-null__data" data-testid="world-null-placeholder">
              {NULL_DATA.summary ? (
                <p className="rt-world-null__summary">{NULL_DATA.summary}</p>
              ) : (
                <>
                  <div className="rt-world-null__redact" aria-hidden="true">
                    <span style={{ width: '74%' }} />
                    <span style={{ width: '92%' }} />
                    <span style={{ width: '56%' }} />
                  </div>
                  <div className="rt-world-null__corrupted">[ DATA CORRUPTED — 추후 공개 ]</div>
                </>
              )}
            </section>

            <div className="rt-world-null__tabs" role="tablist" aria-label="NULL 기록 탭">
              {NULL_TABS.map((tab) => {
                const active = nullTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`world-null-tab-${tab.id}`}
                    className={`rt-world-null__tab ${active ? 'is-on' : ''}`.trim()}
                    onClick={() => setNullTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="rt-world-null__panel" data-testid="world-null-tab-panel">
              <div className="rt-world-null__panel-code">{activeNullTabMeta.code}</div>
              <div className="rt-world-null__panel-bars" aria-hidden="true">
                <span style={{ width: '64%' }} />
                <span style={{ width: '42%' }} />
              </div>
              <div className="rt-world-null__panel-wip">준비 중</div>
            </div>
          </div>
        </div>
      )}

      {/* ───── 경고창 (앱 틀 기준 absolute, 흑적 버그 균열 글리치, siren.mp3 반복) ───── */}
      {showWarnModal && (
        <div
          className={`rt-world-warn rt-world-warn--${warnState}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="rt-world-warn-heading"
          data-testid="world-warn-modal"
          data-warn-state={warnState}
        >
          <div className="rt-world-warn__backdrop" aria-hidden="true" />
          <div className="rt-warn-beacon" aria-hidden="true" data-testid="world-warn-beacon" />
          <div className="rt-warn-vignette" aria-hidden="true" />

          <div className="rt-warn-tapes rt-warn-tapes--back" aria-hidden="true">
            {CAUTION_TAPES.map((spec, idx) =>
              spec.layer === 'back' ? (
                <CautionTapeBand
                  key={spec.id}
                  spec={spec}
                  index={idx}
                  warnState={warnState}
                  marqueeRunning={warnMarqueeRunning}
                />
              ) : null,
            )}
          </div>

          <div
            className={`rt-world-warn__box ${warnBugRift ? 'is-bugrift' : ''}`.trim()}
            data-testid="world-warn-box"
            data-bugrift={warnBugRift ? 'true' : 'false'}
          >
            <WarningBoxContent
              interactive={warnState !== 'exiting'}
              onCancel={handleCancelWarning}
              onEnter={handleEnterRestricted}
            />

            {warnState === 'entering' && (
              <div className="rt-warn-pop-glitch" aria-hidden="true">
                <span className="rt-warn-pop-glitch__s1" />
                <span className="rt-warn-pop-glitch__s2" />
                <span className="rt-warn-pop-glitch__s3" />
              </div>
            )}

            {/* 대기 중 전투맵 버그 균열 스타일 흑적 글리치 (박스 흔들림 없음, 청록 제거) */}
            {warnBugRift && (
              <div className="rt-warn-bugrift" aria-hidden="true" data-testid="world-warn-bugrift">
                <span className="rt-warn-bugrift__slice rt-warn-bugrift__slice--1" />
                <span className="rt-warn-bugrift__slice rt-warn-bugrift__slice--2" />
                <span className="rt-warn-bugrift__slice rt-warn-bugrift__slice--3" />
                {WARN_BUG_RIFT_CUBES.map((cube, idx) => (
                  <i
                    key={idx}
                    className={`rt-warn-bugrift__cube rt-warn-bugrift__cube--${cube.tone}`}
                    style={{
                      left: cube.left,
                      top: cube.top,
                      width: cube.w,
                      height: cube.h,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="rt-warn-tapes rt-warn-tapes--front" aria-hidden="true">
            {CAUTION_TAPES.map((spec, idx) =>
              spec.layer === 'front' ? (
                <CautionTapeBand
                  key={spec.id}
                  spec={spec}
                  index={idx}
                  warnState={warnState}
                  marqueeRunning={warnMarqueeRunning}
                />
              ) : null,
            )}
          </div>
        </div>
      )}

      {/* ───── 출입 금지 구역 v3 컷씬 오버레이 (앱 틀 안에서만 렌더링) ───── */}
      {transitionPhase && (
        <div
          key={transitionRunId}
          className={`rt-null-tx rt-null-tx--${transitionPhase} ${
            transitionReduced ? 'rt-null-tx--reduced' : 'rt-null-tx--cs17'
          }`}
          style={cutsceneCssVars}
          role="presentation"
          aria-live="assertive"
          data-testid="world-restricted-transition"
          data-phase={transitionPhase}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {!transitionReduced ? (
            <>
              {/* Scene A (0.0 ~ 5.8s): 깨지는 필터(거미줄 없음) -> 슬로우 모션 -> 경고띠 끊김 -> 경고창 부서짐 */}
              {showCutsceneSceneA && (
                <div className="rt-cs17-scene-a" aria-hidden="true">
                  <div className="rt-cs17-beacon-slow" />
                  <div className="rt-cs17-vignette-slow" />

                  <div className="rt-warn-tapes rt-warn-tapes--back">
                    {CAUTION_TAPES.map((spec, idx) =>
                      spec.layer === 'back' ? (
                        <CautionTapeBand
                          key={`cs-${spec.id}`}
                          spec={spec}
                          index={idx}
                          cutsceneState={tapeStates[idx] ?? 'idle'}
                        />
                      ) : null,
                    )}
                  </div>

                  <div className="rt-cs17-modal-wrap">
                    {!modalShattering ? (
                      <div className="rt-world-warn__box rt-cs17-modal-box">
                        <WarningBoxContent interactive={false} />
                      </div>
                    ) : (
                      <div className="rt-cs17-modal-shards">
                        {MODAL_SHATTER_SHARDS.map((shard, idx) => (
                          <div
                            key={idx}
                            className="rt-cs17-modal-shard"
                            style={
                              {
                                clipPath: shard.clip,
                                '--sh-x': shard.tx,
                                '--sh-y': shard.ty,
                                '--sh-r': shard.rot,
                                animationDelay: shard.delay,
                              } as CSSProperties
                            }
                          >
                            <div className="rt-world-warn__box rt-cs17-modal-box">
                              <WarningBoxContent interactive={false} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rt-warn-tapes rt-warn-tapes--front">
                    {CAUTION_TAPES.map((spec, idx) =>
                      spec.layer === 'front' ? (
                        <CautionTapeBand
                          key={`cs-${spec.id}`}
                          spec={spec}
                          index={idx}
                          cutsceneState={tapeStates[idx] ?? 'idle'}
                        />
                      ) : null,
                    )}
                  </div>

                  {/* 0.0 ~ 0.25s: 입장 클릭 시 화면 전체 깨지는 필터 (가로 어긋남 + 흑적 픽셀 블록) */}
                  {transitionPhase === 'screen-glitch' && (
                    <div
                      className="rt-cs-screen-glitch"
                      data-testid="world-cutscene-screen-glitch"
                    >
                      {SCREEN_GLITCH_BANDS.map((band, idx) => (
                        <span
                          key={`b-${idx}`}
                          className={`rt-cs-sg-band rt-cs-sg-band--${band.tone}`}
                          style={
                            {
                              top: band.top,
                              height: band.height,
                              '--sg-x': band.shift,
                            } as CSSProperties
                          }
                        />
                      ))}
                      {SCREEN_GLITCH_BLOCKS.map((blk, idx) => (
                        <span
                          key={`k-${idx}`}
                          className={`rt-cs-sg-block rt-cs-sg-block--${blk.tone}`}
                          style={{
                            left: blk.left,
                            top: blk.top,
                            width: blk.w,
                            height: blk.h,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Scene B (5.6 ~ 8.0s): 홀로그램 주사선 꺼짐 (원/타원 축소 없음, 페더 가로선 → 좌우 소멸) */}
              {transitionPhase === 'holo-poweroff' && (
                <div
                  className="rt-cs-holo-off"
                  data-testid="world-cutscene-holo-off"
                  aria-hidden="true"
                >
                  <div className="rt-cs-holo-scanlines" />
                  <div className="rt-cs-holo-fold" />
                  <div className="rt-cs-holo-band" />
                  <div className="rt-cs-holo-blocks">
                    {HOLO_GLITCH_BLOCKS.map((blk, idx) => (
                      <span
                        key={idx}
                        className={`rt-cs-holo-blk rt-cs-holo-blk--${blk.tone}`}
                        style={{
                          left: blk.left,
                          top: blk.top,
                          width: blk.w,
                          height: blk.h,
                          animationDelay: blk.delay,
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Scene C + D: NULL 배경 그림 + 3단계 자막 (마지막 suck-in 시 함께 가운데로 빨려 들어감) */}
              <div
                className={`rt-cs-vortex-stage ${isSuckingIn ? 'is-sucking' : ''}`.trim()}
                data-testid="world-cutscene-vortex"
              >
                {/* NULL 배경 그림 + 홀로그램 투사층 (z-index: 4, 항상 글자/산산조각 z-index: 6 뒤) */}
                {nullBgMode !== 'none' && (
                  <div
                    className={`rt-cs17-stage-bg rt-cs17-stage-bg--${nullBgMode} ${
                      transitionPhase === 'sub-lucid-flicker' ? 'is-flickering' : ''
                    } ${holoBlinking ? 'is-holo-blink' : ''}`.trim()}
                    data-testid="world-cutscene-bg"
                    data-bg-mode={nullBgMode}
                    aria-hidden="true"
                  >
                    <div
                      className={`rt-cs-bg-camera ${holoActive ? 'is-holo-zooming' : ''}`.trim()}
                      data-testid="world-cutscene-bg-camera"
                    >
                      <div
                        className={`rt-cs-holo-breath ${
                          holoActive && !isSuckingIn ? 'is-breathing' : ''
                        }`.trim()}
                      >
                        {/* 서 있는 NULL: 8.2s 등장 -> 교차 페이드 완료(11.2s)까지 바닥 유지 (검은 프레임 0) */}
                        {(nullBgMode === 'stand' || nullBgMode === 'swapping') && (
                          <div className="rt-cs-bg-layer rt-cs-bg-layer--stand">
                            <img
                              src={cutNullStandUrl}
                              alt=""
                              className="rt-cs17-bg-img rt-cs17-bg-img--stand"
                              data-testid="world-cutscene-bg-stand"
                            />
                            <div className="rt-cs17-bg-stand__tint" />
                            <div className="rt-cs17-bg-cape-sparkles">
                              {NULL_BG_CAPE_SPARKLES.map((sp, idx) => (
                                <i
                                  key={idx}
                                  className="rt-cs17-bg-sparkle"
                                  style={
                                    {
                                      left: sp.left,
                                      top: sp.top,
                                      width: sp.size,
                                      height: sp.size,
                                      animationDelay: sp.delay,
                                      animationDuration: sp.dur,
                                    } as CSSProperties
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 손 뻗는 NULL: stand와 완전히 동일한 크기·위치·object-fit·연속 줌 위에서 0.6s 교차 페이드 */}
                        {(nullBgMode === 'swapping' || nullBgMode === 'reach') && (
                          <div
                            className={`rt-cs-bg-layer rt-cs-bg-layer--reach ${
                              nullBgMode === 'swapping' ? 'is-crossfading' : 'is-settled'
                            }`.trim()}
                          >
                            <img
                              src={cutNullReachUrl}
                              alt=""
                              className="rt-cs17-bg-img rt-cs17-bg-img--reach"
                              data-testid="world-cutscene-bg-reach"
                            />
                            {/* v5 홀로그램: 숨 쉬는 맥동에 맞춰 0~2px 오른쪽으로 오가는 붉은 가장자리 번짐 (screen) */}
                            {holoActive && (
                              <img
                                src={cutNullReachUrl}
                                alt=""
                                className="rt-cs17-bg-img rt-cs-holo-fx__red-ghost"
                              />
                            )}
                          </div>
                        )}

                        {/* A/B/C/E/v5-slip 공통 규칙: 앱 틀 왼쪽 끝부터 오른쪽 끝까지 이어지는 짧은 가로 띠 글리치 */}
                        {activeGlitchStrips.length > 0 && activeGlitchBurst && (
                          <div
                            key={activeGlitchBurst.id}
                            className={`rt-cs-glitch-burst rt-cs-glitch-burst--${activeGlitchBurst.kind}`}
                            data-testid="world-cutscene-glitch-burst"
                          >
                            {activeGlitchStrips.map((strip, idx) => (
                              <div
                                key={`${activeGlitchBurst.id}-${idx}`}
                                className="rt-cs-glitch-strip"
                                data-testid="cutscene-glitch-strip"
                                style={
                                  {
                                    '--strip-top': `${strip.topPct}%`,
                                    '--strip-h': `${strip.heightPx}px`,
                                    '--strip-shift': `${strip.shiftPx}px`,
                                    '--strip-red': `${strip.redTint}`,
                                  } as CSSProperties
                                }
                              >
                                <img
                                  src={activeGlitchStripImgUrl}
                                  alt=""
                                  className={`rt-cs17-bg-img rt-cs-glitch-strip__img ${
                                    activeGlitchBurst.kind === 'return'
                                      ? 'rt-cs17-bg-img--stand'
                                      : 'rt-cs17-bg-img--reach'
                                  }`.trim()}
                                />
                                <span className="rt-cs-glitch-strip__tint" />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* v5 홀로그램 투사층 (주사선 + 3.5s 흰 스캔 빛띠 + 20개 붉은·흰 부유 입자, 글자 뒤) */}
                    {holoActive && (
                      <div
                        className={`rt-cs-holo-fx ${isSuckingIn ? 'is-sucking' : ''}`.trim()}
                        data-testid="world-cutscene-holo-fx"
                      >
                        <div
                          className={`rt-cs-holo-fx__scanlines ${
                            isSuckingIn ? 'is-converging' : ''
                          }`.trim()}
                        />
                        <div className="rt-cs-holo-fx__sweep" />
                        <div className="rt-cs-holo-fx__particles">
                          {HOLO_FLOAT_PARTICLES.map((pt, idx) => (
                            <i
                              key={idx}
                              className={`rt-cs-holo-fx__dot rt-cs-holo-fx__dot--${pt.tone}`}
                              style={
                                {
                                  left: pt.left,
                                  top: pt.top,
                                  width: pt.size,
                                  height: pt.size,
                                  animationDuration: pt.dur,
                                  animationDelay: pt.delay,
                                } as CSSProperties
                              }
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 공유 소프트 비네트 (상하 검은 네모 테두리 없음) */}
                    <div className="rt-cs-bg-shared-vignette" />
                  </div>
                )}

                {/* 3단계 자막 ("돌아올 시간이야" 가로 슬라이스 분산 -> "루시드" 형광등 + 캔버스 산산조각 -> 담백한 붉은 본명) */}
                <div className="rt-cs17-stage-sub">
                  {/* Act 1: "돌아올 시간이야" (가슴 높이 52%) */}
                  {transitionPhase === 'sub-return' && (
                    <div className="rt-cs17-return-wrap">
                      <div
                        className="rt-cs17-subtitle rt-cs17-subtitle--return"
                        data-testid="world-restricted-subtitle"
                      >
                        {visibleReturnSubtitle}
                      </div>
                    </div>
                  )}

                  {/* Act 1 소멸 (10.2~10.8s): 글자 폭 스티커 없이 가로 줄(2~3px) 단위로 잘게 흩어지며 투명해짐 */}
                  {transitionPhase === 'sub-return-glitch' && (
                    <div
                      className="rt-cs17-return-wrap rt-cs17-return-wrap--dissolving"
                      data-testid="world-restricted-subtitle"
                    >
                      <span className="rt-cs17-sr-only">{visibleReturnSubtitle}</span>
                      <div className="rt-cs-return-slices" aria-hidden="true">
                        {RETURN_TEXT_SLICES.map((sl, idx) => (
                          <span
                            key={idx}
                            className="rt-cs17-subtitle rt-cs17-subtitle--return rt-cs-return-slice"
                            style={
                              {
                                clipPath: `inset(${sl.topPct}% 0 ${sl.bottomPct}% 0)`,
                                '--sl-x': `${sl.shiftPx}px`,
                                animationDelay: `${sl.delayMs}ms`,
                              } as CSSProperties
                            }
                          >
                            {visibleReturnSubtitle}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Act 2: "루시드" (목깃 높이 48%) 형광등 불규칙 깜빡임 + 동기화된 뒤편 부드러운 붉은 빛 */}
                  {transitionPhase === 'sub-lucid-flicker' && (
                    <>
                      <div className="rt-cs-lucid-glow" aria-hidden="true" />
                      <div
                        className="rt-cs17-subtitle rt-cs17-subtitle--lucid"
                        data-testid="world-restricted-subtitle"
                      >
                        {LUCID_SUBTITLE}
                      </div>
                    </>
                  )}

                  {/* Act 2 산산조각 (13.0~14.6s): 캔버스 기반 1px 유리 금 + 80~140개 작은 유리 조각 + 반짝이 가루 */}
                  {transitionPhase === 'sub-lucid-shatter' && (
                    <LucidShatterCanvas
                      text={LUCID_SUBTITLE}
                      durationMs={
                        CUTSCENE_V4_CONFIG.subLucidShatterEndMs -
                        CUTSCENE_V4_CONFIG.subLucidShatterStartMs
                      }
                      crackDurationMs={CUTSCENE_V4_CONFIG.lucidCrackDurationMs}
                    />
                  )}

                  {/* Act 3: 본명(또는 ???) — 담백한 붉은 글씨, 0.45s 일정 박자, 빛·충격파 없음 (흡입 시 그림과 함께 흐려지며 빨려 들어감) */}
                  {(transitionPhase === 'sub-realname' || transitionPhase === 'suck-in-light') && (
                    <div
                      className={`rt-cs-realname-plain ${isSuckingIn ? 'is-sucking' : ''}`.trim()}
                      data-testid="world-restricted-realname"
                    >
                      {visibleRealName}
                    </div>
                  )}
                </div>
              </div>

              {/* Scene E: 가운데로 빨려 들어가는 방사형 줌 블러 + 부드러운 단일 빛(링 없음) -> NULL 페이지 */}
              {(transitionPhase === 'suck-in-light' || transitionPhase === 'white-reveal') && (
                <div className="rt-cs-stage-suck" aria-hidden="true">
                  {transitionPhase === 'suck-in-light' && (
                    <>
                      <div className="rt-cs-suck-streaks" />
                      <div className="rt-cs-soft-light" />
                    </>
                  )}
                  <div
                    className={`rt-cs-whiteout ${
                      transitionPhase === 'white-reveal' ? 'is-revealing' : 'is-peaking'
                    }`.trim()}
                  />
                </div>
              )}
            </>
          ) : (
            /* prefers-reduced-motion: 줌·맥동·홀로그램 움직임·줌 블러 제거, 정지한 주사선만 유지 + 흰빛 페이드 */
            <div className="rt-cs17-reduced-wrap" data-reduced-zoom="none">
              <div
                className={`rt-cs17-reduced-veil rt-cs17-reduced-veil--${transitionPhase}`}
                aria-hidden="true"
              />
              {nullBgMode !== 'none' && (
                <div
                  className="rt-cs17-reduced-bg"
                  data-testid="world-cutscene-bg"
                  data-bg-mode={nullBgMode}
                  aria-hidden="true"
                >
                  {nullBgMode === 'stand' && (
                    <div className="rt-cs17-reduced-bg__layer rt-cs17-reduced-bg__layer--in">
                      <img
                        src={cutNullStandUrl}
                        alt=""
                        className="rt-cs17-bg-img rt-cs17-bg-img--stand"
                        data-testid="world-cutscene-bg-stand"
                      />
                      <div className="rt-cs17-bg-stand__tint" />
                    </div>
                  )}
                  {nullBgMode === 'reach' && (
                    <>
                      <div className="rt-cs17-reduced-bg__layer rt-cs17-reduced-bg__layer--out">
                        <img
                          src={cutNullStandUrl}
                          alt=""
                          className="rt-cs17-bg-img rt-cs17-bg-img--stand"
                        />
                        <div className="rt-cs17-bg-stand__tint" />
                      </div>
                      <div className="rt-cs17-reduced-bg__layer rt-cs17-reduced-bg__layer--in">
                        <img
                          src={cutNullReachUrl}
                          alt=""
                          className="rt-cs17-bg-img rt-cs17-bg-img--reach"
                          data-testid="world-cutscene-bg-reach"
                        />
                        <div className="rt-cs-bg-shared-vignette" />
                      </div>
                      {/* 동작 줄이기에서도 정지한 주사선만 은은하게 유지 (글자 뒤) */}
                      <div
                        className="rt-cs-holo-fx__scanlines rt-cs-holo-fx__scanlines--static"
                        data-testid="world-cutscene-holo-static-scanlines"
                      />
                    </>
                  )}
                </div>
              )}
              {transitionPhase === 'reduced-return' && (
                <div
                  className="rt-cs17-reduced-sub rt-cs17-reduced-sub--return"
                  data-testid="world-restricted-subtitle"
                >
                  {NULL_DATA.transitionSubtitle}
                </div>
              )}
              {transitionPhase === 'reduced-lucid' && (
                <div
                  className="rt-cs17-reduced-sub rt-cs17-reduced-sub--lucid"
                  data-testid="world-restricted-subtitle"
                >
                  {LUCID_SUBTITLE}
                </div>
              )}
              {transitionPhase === 'reduced-realname' && (
                <div
                  className="rt-cs17-reduced-sub rt-cs17-reduced-sub--realname"
                  data-testid="world-restricted-realname"
                >
                  {visibleRealName}
                </div>
              )}
            </div>
          )}
          {!skipVeil && !CUTSCENE_UNSKIPPABLE.has(transitionPhase) && (
            <SkipButton tone="red" testId="world-cutscene-skip" onSkip={handleSkipCutscene} />
          )}
        </div>
      )}

      {nullExit && <NullExitRift />}

      {skipVeil && (
        <div
          className={`rt-skip-veil rt-skip-veil--${skipVeil}`}
          aria-hidden="true"
          data-testid="world-skip-veil"
        />
      )}

      <AppBottomNavigation
        activeId="world"
        isGuest={isGuest}
        saveData={saveData}
        onNavigate={onNavigate}
        onUpdateRealName={onUpdateRealName}
        onToggleFullscreen={onToggleFullscreen}
        onToggleSound={onToggleSound}
        onPreviewBgmVolume={onPreviewBgmVolume}
        onCommitBgmVolume={onCommitBgmVolume}
        onPreviewSfxVolume={onPreviewSfxVolume}
        onCommitSfxVolume={onCommitSfxVolume}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
