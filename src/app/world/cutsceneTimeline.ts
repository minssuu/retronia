import type { CSSProperties } from 'react';

/**
 * 출입 금지 구역 경고창 + v4 컷씬(이름 길이에 따라 18~19초) 단일 타이밍 기준점.
 *
 * 박자·겹침·글리치 버스트 길이를 조정할 때 이 파일 한 곳의 숫자만 바꾸면
 * React 타이머, 캔버스 연출, CSS 애니메이션 지연·재생 시간이 함께 반영된다.
 */

export const WARNING_CHOREOGRAPHY_MS = {
  backdropStart: 0,
  backdropDuration: 300,
  tapeStaggers: [200, 350, 500, 650] as const,
  tapeUnrollDuration: 420,
  popupStart: 900,
  popupDuration: 500,
  sirenStart: 1200,
  /** 경고창 사이렌 상대 볼륨 (다른 효과음 대비 25%) */
  sirenGainScale: 0.25,
  entranceTotal: 1600,
  exitTotal: 800,
  bugRiftMinInterval: 1500,
  bugRiftMaxInterval: 3000,
  bugRiftDuration: 320,
} as const;

export interface GlitchBurstTiming {
  readonly id: string;
  readonly offsetMs: number;
  readonly durationMs: number;
}

export const CUTSCENE_V4_CONFIG = {
  /** 0.0 ~ 0.25s: 입장 클릭 시 깨지는 필터 (거미줄 금감 없음) */
  screenGlitchMs: 250,
  /** 0.25 ~ 2.60s: 슬로우 모션 (siren playbackRate 1.0 -> 0.5) */
  slowMoEndMs: 2600,
  /** 2.60 ~ 4.80s: 경고띠 4줄 순차 끊김 (0.5초 간격) */
  tapeSnapStartMs: 2600,
  tapeSnapStaggerMs: 500,
  tapeStretchMs: 260,
  tapeWhipMs: 680,
  tapeSnapEndMs: 4800,
  /** 4.80 ~ 5.80s: 경고창 부서짐 */
  modalShatterStartMs: 4800,
  modalShatterEndMs: 5800,
  /** 5.60 ~ 8.00s: 홀로그램 주사선 꺼짐 (2.4초, glitch_long + BGM 40%) */
  holoPowerOffStartMs: 5600,
  holoPowerOffEndMs: 8000,
  /** 8.00 ~ 8.40s: 칠흑 정적 (8.0s에 NULL 페이지 사전 마운트) */
  blackSilenceEndMs: 8400,
  /** 8.20s: 서 있는 NULL 그림(cut_null_stand) 검정에서 천천히 떠오름 (1.2초 페이드) + 연속 줌 시작 */
  bgStandStartMs: 8200,
  bgStandFadeInMs: 1200,
  /** 8.40 ~ 10.20s: '돌아올 시간이야' 한 글자씩 타이핑 + 여운 */
  subReturnStartMs: 8400,
  subReturnCharStepMs: 145,
  subReturnEndMs: 10200,
  /** 10.20 ~ 10.80s: '돌아올 시간이야' 가로 줄 단위 분산 소멸 + 화면 전체 띠 3회 */
  subReturnGlitchEndMs: 10800,
  /** 10.60 ~ 11.20s (0.6초): 서 있는 그림 -> 손 뻗는 그림 부드러운 교차 페이드 + 화면 전체 띠 프리뷰 (앞 구간 끝 0.2초 전 겹침) */
  bgSwapStartMs: 10600,
  bgGlitchSwapMs: 600,
  /** 10.80 ~ 13.00s: '루시드' 형광등 불규칙 깜빡임 (2.2초, 꺼지는 순간만 얇은 화면 전체 띠) */
  subLucidFlickerStartMs: 10800,
  subLucidFlickerEndMs: 13000,
  /** 13.00 ~ 14.60s: '루시드' 유리 산산조각 (0~0.15s 흰 원 없이 조용한 1px 금, 0.15~1.60s 121조각 낙하 소멸, glass_break) */
  subLucidShatterStartMs: 13000,
  subLucidShatterEndMs: 14600,
  lucidCrackDurationMs: 150,
  /** 14.60s ~ : 본명(또는 ???) 일정 박자(0.45초/글자) + 다 나온 뒤 1초 여운 */
  subRealNameStartMs: 14600,
  realNameCharStepMs: 450,
  realNameHoldAfterMs: 1000,
  /** whoosh_in 빨려 들어가며 밝아지는 구간 (1.05s 피크에 순백 도달, 1.25s 종료) */
  suckInDurationMs: 1250,
  suckInPeakOffsetMs: 1050,
  /** 순백에서 NULL 페이지가 떠오르는 구간 */
  whiteRevealDurationMs: 800,
} as const;

/** 하위 호환용 별칭 (기존 테스트·모듈 임포트 유지) */
export const CUTSCENE_V5_CONFIG = CUTSCENE_V4_CONFIG;
export const CUTSCENE_V3_CONFIG = CUTSCENE_V4_CONFIG;

/** v5 홀로그램 깜빡임(10.8s 이후 1.5~3초에 한 번, 0.05초 동안 그림 불투명도 90%로 미세하게 하강) */
export const CUTSCENE_HOLO_BLINKS_MS: readonly GlitchBurstTiming[] = [
  { id: 'holo-blink-1', offsetMs: 1750, durationMs: 50 },
  { id: 'holo-blink-2', offsetMs: 4100, durationMs: 50 },
] as const;

/** v5 홀로그램 가끔(2회) 지나가는 화면 끝에서 끝까지 가로 한 줄(4~10px, 4~8px 어긋남, 0.06~0.08s) */
export const CUTSCENE_HOLO_SLIPS_MS: readonly GlitchBurstTiming[] = [
  { id: 'holo-slip-1', offsetMs: 2550, durationMs: 70 },
  { id: 'holo-slip-2', offsetMs: 4750, durationMs: 65 },
] as const;

/** B 규칙: '돌아올 시간이야' 소멸(10.2~10.8s) 동안 0.08~0.11s씩 지나가는 화면 전체 글리치 띠 버스트 3회 */
export const CUTSCENE_RETURN_GLITCH_BURSTS_MS: readonly GlitchBurstTiming[] = [
  { id: 'ret-1', offsetMs: 20, durationMs: 95 },
  { id: 'ret-2', offsetMs: 230, durationMs: 100 },
  { id: 'ret-3', offsetMs: 430, durationMs: 90 },
] as const;

/** C 규칙: 배경 전환(10.6~11.2s, 0.6s) 동안 새 그림을 먼저 비추는 화면 전체 글리치 띠 버스트 5회 (각 0.06~0.10s) */
export const CUTSCENE_BG_SWAP_BURSTS_MS: readonly GlitchBurstTiming[] = [
  { id: 'swap-1', offsetMs: 10, durationMs: 80 },
  { id: 'swap-2', offsetMs: 125, durationMs: 85 },
  { id: 'swap-3', offsetMs: 255, durationMs: 100 },
  { id: 'swap-4', offsetMs: 390, durationMs: 80 },
  { id: 'swap-5', offsetMs: 500, durationMs: 75 },
] as const;

/** E 규칙: '루시드' 형광등 깜빡임(10.8~13.0s)에서 빛이 꺼지는 순간에만 겹치는 약한 화면 전체 띠 4회 (각 0.05s) */
export const CUTSCENE_LUCID_FLICKER_DIPS_MS: readonly GlitchBurstTiming[] = [
  { id: 'dip-1', offsetMs: 110, durationMs: 50 },
  { id: 'dip-2', offsetMs: 455, durationMs: 50 },
  { id: 'dip-3', offsetMs: 815, durationMs: 50 },
  { id: 'dip-4', offsetMs: 1345, durationMs: 50 },
] as const;

/** '루시드' 깜빡임 중 아주 작은 glitch_a를 얹을 꺼짐 순간 오프셋(ms) */
export const CUTSCENE_LUCID_FLICKER_TICKS_MS = [110, 455, 815, 1345] as const;

export type CutsceneStageId =
  | 'screen-glitch'
  | 'slow-motion'
  | 'tape-snap'
  | 'modal-shatter'
  | 'holo-poweroff'
  | 'black-silence'
  | 'sub-return'
  | 'sub-return-glitch'
  | 'sub-lucid-flicker'
  | 'sub-lucid-shatter'
  | 'sub-realname'
  | 'suck-in-light'
  | 'white-reveal';

export interface CutsceneStageConfig {
  readonly id: CutsceneStageId;
  readonly label: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly overlapMs: number;
}

export interface ComputedCutsceneTimeline {
  readonly stages: readonly CutsceneStageConfig[];
  readonly totalMs: number;
  readonly realNameStartMs: number;
  readonly realNameCharStepMs: number;
  readonly realNameHoldAfterMs: number;
  readonly suckInStartMs: number;
  readonly revealStartMs: number;
  readonly bg: {
    readonly standStart: number;
    readonly standFadeIn: number;
    readonly swapStart: number;
    readonly swapEnd: number;
    readonly glitchSwapDuration: number;
    readonly continuousZoomDuration: number;
    readonly standEnd: number;
    readonly reachStart: number;
    readonly reachEnd: number;
  };
}

export function buildCutsceneTimeline(nameLength = 3): ComputedCutsceneTimeline {
  const safeCount = Math.max(1, Math.floor(nameLength));
  const c = CUTSCENE_V4_CONFIG;
  const lastCharAt = c.subRealNameStartMs + (safeCount - 1) * c.realNameCharStepMs;
  const suckInStartMs = lastCharAt + c.realNameHoldAfterMs;
  const revealStartMs = suckInStartMs + c.suckInDurationMs;
  const totalMs = revealStartMs + c.whiteRevealDurationMs;
  const swapEnd = c.bgSwapStartMs + c.bgGlitchSwapMs;
  const continuousZoomDuration = Math.max(4000, suckInStartMs - c.bgStandStartMs);

  const stages: readonly CutsceneStageConfig[] = [
    {
      id: 'screen-glitch',
      label: '화면 전체 깨지는 필터 (가로 어긋남 + 흑적 블록)',
      startMs: 0,
      endMs: c.screenGlitchMs,
      overlapMs: 0,
    },
    {
      id: 'slow-motion',
      label: '슬로우 모션 (사이렌 1.0→0.5 감속 + 경광등·띠 감속)',
      startMs: c.screenGlitchMs,
      endMs: c.slowMoEndMs,
      overlapMs: 0,
    },
    {
      id: 'tape-snap',
      label: '경고띠 4줄 0.5초 간격 순차 끊어짐 (glitch_a)',
      startMs: c.tapeSnapStartMs,
      endMs: c.tapeSnapEndMs,
      overlapMs: 0,
    },
    {
      id: 'modal-shatter',
      label: '경고창 흑적 글리치 조각 부서짐 (glitch_c)',
      startMs: c.modalShatterStartMs,
      endMs: c.modalShatterEndMs,
      overlapMs: 0,
    },
    {
      id: 'holo-poweroff',
      label: '홀로그램 주사선 꺼짐 (가로선 페더 → 좌우 소멸, glitch_long)',
      startMs: c.holoPowerOffStartMs,
      endMs: c.holoPowerOffEndMs,
      overlapMs: 200,
    },
    {
      id: 'black-silence',
      label: '칠흑 정적 (NULL 페이지 사전 마운트)',
      startMs: c.holoPowerOffEndMs,
      endMs: c.blackSilenceEndMs,
      overlapMs: 200,
    },
    {
      id: 'sub-return',
      label: '자막 1: "돌아올 시간이야" (type_* 아주 작게, 서 있는 NULL 배경)',
      startMs: c.subReturnStartMs,
      endMs: c.subReturnEndMs,
      overlapMs: 200,
    },
    {
      id: 'sub-return-glitch',
      label: '자막 1: 가로 줄 단위 분산 소멸 + 화면 전체 글리치 띠 (glitch_a)',
      startMs: c.subReturnEndMs,
      endMs: c.subReturnGlitchEndMs,
      overlapMs: 200,
    },
    {
      id: 'sub-lucid-flicker',
      label: '배경 0.6s 교차 페이드·화면 전체 띠 전환(glitch_c) + "루시드" 형광등 깜빡임',
      startMs: c.subLucidFlickerStartMs,
      endMs: c.subLucidFlickerEndMs,
      overlapMs: 200,
    },
    {
      id: 'sub-lucid-shatter',
      label: '"루시드" 캔버스 유리 금(0.25s) + 산산조각(80~140조각, 1.6s, glass_break)',
      startMs: c.subLucidShatterStartMs,
      endMs: c.subLucidShatterEndMs,
      overlapMs: 200,
    },
    {
      id: 'sub-realname',
      label: '본명(또는 ???) 0.45초 일정 박자 타자 + 1초 여운 (NULL 배경 연속 줌 유지)',
      startMs: c.subRealNameStartMs,
      endMs: suckInStartMs,
      overlapMs: 200,
    },
    {
      id: 'suck-in-light',
      label: '가운데로 빨려 들어감 + 방사형 줌 + 부드러운 빛 (whoosh_in)',
      startMs: suckInStartMs,
      endMs: revealStartMs,
      overlapMs: 0,
    },
    {
      id: 'white-reveal',
      label: '순백에서 새 NULL 페이지 부상',
      startMs: revealStartMs,
      endMs: totalMs,
      overlapMs: 0,
    },
  ];

  return {
    stages,
    totalMs,
    realNameStartMs: c.subRealNameStartMs,
    realNameCharStepMs: c.realNameCharStepMs,
    realNameHoldAfterMs: c.realNameHoldAfterMs,
    suckInStartMs,
    revealStartMs,
    bg: {
      standStart: c.bgStandStartMs,
      standFadeIn: c.bgStandFadeInMs,
      swapStart: c.bgSwapStartMs,
      swapEnd,
      glitchSwapDuration: c.bgGlitchSwapMs,
      continuousZoomDuration,
      standEnd: swapEnd,
      reachStart: c.bgSwapStartMs,
      reachEnd: revealStartMs,
    },
  };
}

/** 3글자 본명(예: 홍길동 / ???) 기준 기본 타임라인 (18.55초) */
const DEFAULT_TIMELINE = buildCutsceneTimeline(3);
export const CUTSCENE_TIMELINE: readonly CutsceneStageConfig[] = DEFAULT_TIMELINE.stages;
export const CUTSCENE_TOTAL_MS = DEFAULT_TIMELINE.totalMs;
export const CUTSCENE_BG_MS = DEFAULT_TIMELINE.bg;

export const CUTSCENE_TAPE_SNAP_STAGGER_MS = CUTSCENE_V4_CONFIG.tapeSnapStaggerMs;
export const CUTSCENE_TAPE_STRETCH_MS = CUTSCENE_V4_CONFIG.tapeStretchMs;
export const CUTSCENE_TAPE_WHIP_MS = CUTSCENE_V4_CONFIG.tapeWhipMs;

export type ReducedCutsceneStageId =
  | 'reduced-fadein'
  | 'reduced-return'
  | 'reduced-lucid'
  | 'reduced-realname'
  | 'reduced-reveal';

export interface ReducedCutsceneStageConfig {
  readonly id: ReducedCutsceneStageId;
  readonly startMs: number;
  readonly endMs: number;
}

export function buildReducedCutsceneTimeline(nameLength = 3): {
  readonly stages: readonly ReducedCutsceneStageConfig[];
  readonly totalMs: number;
  readonly realNameStartMs: number;
  readonly realNameCharStepMs: number;
} {
  const safeCount = Math.max(1, Math.floor(nameLength));
  const step = CUTSCENE_V4_CONFIG.realNameCharStepMs;
  const realStart = 6000;
  const realEnd = realStart + (safeCount - 1) * step + CUTSCENE_V4_CONFIG.realNameHoldAfterMs + 600;
  const totalMs = realEnd + 1200;

  return {
    stages: [
      { id: 'reduced-fadein', startMs: 0, endMs: 1200 },
      { id: 'reduced-return', startMs: 1200, endMs: 3600 },
      { id: 'reduced-lucid', startMs: 3600, endMs: realStart },
      { id: 'reduced-realname', startMs: realStart, endMs: realEnd },
      { id: 'reduced-reveal', startMs: realEnd, endMs: totalMs },
    ],
    totalMs,
    realNameStartMs: realStart,
    realNameCharStepMs: step,
  };
}

const DEFAULT_REDUCED = buildReducedCutsceneTimeline(3);
export const CUTSCENE_REDUCED_TIMELINE: readonly ReducedCutsceneStageConfig[] =
  DEFAULT_REDUCED.stages;
export const CUTSCENE_REDUCED_TOTAL_MS = DEFAULT_REDUCED.totalMs;

export function getCutsceneStage(
  id: CutsceneStageId,
  timeline: readonly CutsceneStageConfig[] = CUTSCENE_TIMELINE,
): CutsceneStageConfig {
  const found = timeline.find((stage) => stage.id === id);
  if (!found) {
    throw new Error(`Unknown cutscene stage: ${id}`);
  }
  return found;
}

export function getReducedCutsceneStage(
  id: ReducedCutsceneStageId,
  timeline: readonly ReducedCutsceneStageConfig[] = CUTSCENE_REDUCED_TIMELINE,
): ReducedCutsceneStageConfig {
  const found = timeline.find((stage) => stage.id === id);
  if (!found) {
    throw new Error(`Unknown reduced cutscene stage: ${id}`);
  }
  return found;
}

/**
 * CUTSCENE_TIMELINE 값을 CSS custom property로 내보내어 CSS 애니메이션이
 * 단일 타이밍 설정(이름 길이에 따른 동적 길이 포함)을 그대로 따르도록 한다.
 */
export function buildCutsceneCssVars(nameLength = 3): CSSProperties {
  const tl = buildCutsceneTimeline(nameLength);
  const screenGlitch = getCutsceneStage('screen-glitch', tl.stages);
  const slowmo = getCutsceneStage('slow-motion', tl.stages);
  const tapeSnap = getCutsceneStage('tape-snap', tl.stages);
  const modalShatter = getCutsceneStage('modal-shatter', tl.stages);
  const holo = getCutsceneStage('holo-poweroff', tl.stages);
  const returnGlitch = getCutsceneStage('sub-return-glitch', tl.stages);
  const lucidFlicker = getCutsceneStage('sub-lucid-flicker', tl.stages);
  const lucidShatter = getCutsceneStage('sub-lucid-shatter', tl.stages);
  const suckIn = getCutsceneStage('suck-in-light', tl.stages);
  const reveal = getCutsceneStage('white-reveal', tl.stages);

  const holoZoomDuration = Math.max(2200, tl.suckInStartMs - lucidFlicker.startMs);

  const vars: Record<string, string> = {
    '--cs-total': `${tl.totalMs}ms`,
    '--cs-screen-glitch-dur': `${screenGlitch.endMs - screenGlitch.startMs}ms`,
    '--cs-slowmo-start': `${slowmo.startMs}ms`,
    '--cs-slowmo-dur': `${slowmo.endMs - slowmo.startMs}ms`,
    '--cs-tape-start': `${tapeSnap.startMs}ms`,
    '--cs-tape-stagger': `${CUTSCENE_V4_CONFIG.tapeSnapStaggerMs}ms`,
    '--cs-tape-stretch': `${CUTSCENE_V4_CONFIG.tapeStretchMs}ms`,
    '--cs-tape-whip': `${CUTSCENE_V4_CONFIG.tapeWhipMs}ms`,
    '--cs-modal-shatter-start': `${modalShatter.startMs}ms`,
    '--cs-modal-shatter-dur': `${modalShatter.endMs - modalShatter.startMs}ms`,
    '--cs-holo-start': `${holo.startMs}ms`,
    '--cs-holo-dur': `${holo.endMs - holo.startMs}ms`,
    '--cs-bg-stand-start': `${tl.bg.standStart}ms`,
    '--cs-bg-stand-fade': `${tl.bg.standFadeIn}ms`,
    '--cs-bg-continuous-zoom-dur': `${tl.bg.continuousZoomDuration}ms`,
    '--cs-bg-holo-zoom-dur': `${holoZoomDuration}ms`,
    '--cs-bg-swap-dur': `${tl.bg.glitchSwapDuration}ms`,
    '--cs-return-glitch-dur': `${returnGlitch.endMs - returnGlitch.startMs}ms`,
    '--cs-bg-reach-flicker-dur': `${lucidFlicker.endMs - lucidFlicker.startMs}ms`,
    '--cs-lucid-shatter-dur': `${lucidShatter.endMs - lucidShatter.startMs}ms`,
    '--cs-suck-start': `${suckIn.startMs}ms`,
    '--cs-suck-dur': `${suckIn.endMs - suckIn.startMs}ms`,
    '--cs-reveal-start': `${reveal.startMs}ms`,
    '--cs-reveal-dur': `${reveal.endMs - reveal.startMs}ms`,
  };

  return vars as CSSProperties;
}
