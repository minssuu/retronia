import type { CSSProperties } from 'react';

/**
 * 출입 금지 구역 경고창 + 17초 컷씬 타이밍 설정 (단일 기준점).
 *
 * 인선이 나중에 박자나 겹침 시간을 미세 조정할 때 이 파일 한 곳의 숫자만 바꾸면
 * React 타이머와 CSS 애니메이션 지연·재생 시간이 함께 반영된다.
 */

export const WARNING_CHOREOGRAPHY_MS = {
  backdropStart: 0,
  backdropDuration: 300,
  tapeStaggers: [200, 350, 500, 650] as const,
  tapeUnrollDuration: 420,
  popupStart: 900,
  popupDuration: 500,
  sirenStart: 1200,
  entranceTotal: 1600,
  exitTotal: 800,
  bugRiftMinInterval: 1500,
  bugRiftMaxInterval: 3000,
  bugRiftDuration: 320,
} as const;

export type CutsceneStageId =
  | 'glass-crack'
  | 'slow-motion'
  | 'tape-snap'
  | 'modal-shatter'
  | 'vr-powerdown'
  | 'black-silence'
  | 'sub-return'
  | 'sub-return-glitch'
  | 'sub-lucid-flicker'
  | 'sub-lucid-shatter'
  | 'sub-realname'
  | 'light-bloom'
  | 'white-reveal';

export interface CutsceneStageConfig {
  readonly id: CutsceneStageId;
  readonly label: string;
  readonly startMs: number;
  readonly endMs: number;
  /** 이전 단계와 자연스럽게 겹치는 시간(ms) */
  readonly overlapMs: number;
}

export const CUTSCENE_TIMELINE: readonly CutsceneStageConfig[] = [
  {
    id: 'glass-crack',
    label: '유리 금감 + 흰 섬광 (클릭 지점 발산)',
    startMs: 0,
    endMs: 320,
    overlapMs: 0,
  },
  {
    id: 'slow-motion',
    label: '슬로우 모션 + 채도 낮아짐 + 붉은 균열 번짐',
    startMs: 100,
    endMs: 2600,
    overlapMs: 220,
  },
  {
    id: 'tape-snap',
    label: '경고띠 4줄 0.5초 간격 고무줄 늘어짐 후 툭 끊어짐',
    startMs: 2600,
    endMs: 5000,
    overlapMs: 200,
  },
  {
    id: 'modal-shatter',
    label: '경고창 글리치 조각 산산조각 흩어짐',
    startMs: 4800,
    endMs: 6000,
    overlapMs: 200,
  },
  {
    id: 'vr-powerdown',
    label: '길고 느린 VR 전원 꺼짐 (렌즈 압착 → 가로선 → 점 → 소멸)',
    startMs: 5600,
    endMs: 8400,
    overlapMs: 400,
  },
  {
    id: 'black-silence',
    label: '완전 칠흑 정적 (NULL 페이지 사전 마운트)',
    startMs: 8400,
    endMs: 8800,
    overlapMs: 0,
  },
  {
    id: 'sub-return',
    label: '자막 1: "돌아올 시간이야" 한 글자씩 타이핑 + 여운',
    startMs: 8800,
    endMs: 10600,
    overlapMs: 0,
  },
  {
    id: 'sub-return-glitch',
    label: '자막 1: 노이즈 글리치에 먹혀 소멸',
    startMs: 10600,
    endMs: 11200,
    overlapMs: 0,
  },
  {
    id: 'sub-lucid-flicker',
    label: '자막 2: "루시드" 고장난 형광등 불규칙 깜빡임',
    startMs: 11200,
    endMs: 13400,
    overlapMs: 0,
  },
  {
    id: 'sub-lucid-shatter',
    label: '자막 2: "루시드" 유리처럼 깨지며 파편 낙하',
    startMs: 13400,
    endMs: 13900,
    overlapMs: 0,
  },
  {
    id: 'sub-realname',
    label: '자막 3: 유저 본명(없으면 ???) 한 글자씩 따-다-단! 빨강→하양',
    startMs: 13900,
    endMs: 15400,
    overlapMs: 0,
  },
  {
    id: 'light-bloom',
    label: '중앙 단일 하얀 빛 폭발 + 동심원 충격파 고리 3겹',
    startMs: 15000,
    endMs: 16400,
    overlapMs: 400,
  },
  {
    id: 'white-reveal',
    label: '순백 화면이 걷히며 새 NULL 페이지로 직결',
    startMs: 16400,
    endMs: 17000,
    overlapMs: 0,
  },
] as const;

export const CUTSCENE_TAPE_SNAP_STAGGER_MS = 500;
export const CUTSCENE_TAPE_STRETCH_MS = 260;
export const CUTSCENE_TAPE_WHIP_MS = 680;

/** 형광등 불규칙 깜빡임 오프셋 (sub-lucid-flicker 시작 기준 ms) */
export const CUTSCENE_LUCID_FLICKER_TICKS_MS = [0, 180, 310, 720, 840, 1360, 1510] as const;

/**
 * 자막 구간 NULL 배경 그림(cut_null_stand / cut_null_reach) 타이밍.
 * 모든 배경 전환·페이드·글리치·깨짐 박자를 이 한 곳에서 조정한다.
 */
export const CUTSCENE_BG_MS = {
  /** '돌아올 시간이야' 배경(cut_null_stand) 등장 시작 (검은 정적 끝무렵) */
  standStart: 8600,
  /** cut_null_stand 검정에서 천천히 떠오르는 페이드 시간 */
  standFadeIn: 1200,
  /** cut_null_stand 종료 (= cut_null_reach 전환 시작) */
  standEnd: 11200,
  /** stand -> reach '치직!' 글리치 전환 지속 시간 */
  glitchSwapDuration: 350,
  /** '루시드' 배경(cut_null_reach) 시작 */
  reachStart: 11200,
  /** cut_null_reach 깨짐 시작 ('루시드' 글자 깨짐과 동시) */
  shatterStart: 13400,
  /** 깨짐 완료 (이후 배경 완전 제거) */
  shatterEnd: 13900,
} as const;

export const CUTSCENE_TOTAL_MS = 17000;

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

export const CUTSCENE_REDUCED_TIMELINE: readonly ReducedCutsceneStageConfig[] = [
  { id: 'reduced-fadein', startMs: 0, endMs: 1200 },
  { id: 'reduced-return', startMs: 1200, endMs: 3600 },
  { id: 'reduced-lucid', startMs: 3600, endMs: 6000 },
  { id: 'reduced-realname', startMs: 6000, endMs: 8800 },
  { id: 'reduced-reveal', startMs: 8800, endMs: 10000 },
] as const;

export const CUTSCENE_REDUCED_TOTAL_MS = 10000;

export function getCutsceneStage(id: CutsceneStageId): CutsceneStageConfig {
  const found = CUTSCENE_TIMELINE.find((stage) => stage.id === id);
  if (!found) {
    throw new Error(`Unknown cutscene stage: ${id}`);
  }
  return found;
}

export function getReducedCutsceneStage(id: ReducedCutsceneStageId): ReducedCutsceneStageConfig {
  const found = CUTSCENE_REDUCED_TIMELINE.find((stage) => stage.id === id);
  if (!found) {
    throw new Error(`Unknown reduced cutscene stage: ${id}`);
  }
  return found;
}

/**
 * CUTSCENE_TIMELINE 값을 CSS custom property로 내보내어 CSS 애니메이션이
 * 단일 타이밍 설정을 그대로 따르도록 한다.
 */
export function buildCutsceneCssVars(): CSSProperties {
  const glass = getCutsceneStage('glass-crack');
  const slowmo = getCutsceneStage('slow-motion');
  const tapeSnap = getCutsceneStage('tape-snap');
  const modalShatter = getCutsceneStage('modal-shatter');
  const vr = getCutsceneStage('vr-powerdown');
  const bloom = getCutsceneStage('light-bloom');
  const reveal = getCutsceneStage('white-reveal');

  const vars: Record<string, string> = {
    '--cs-total': `${CUTSCENE_TOTAL_MS}ms`,
    '--cs-glass-start': `${glass.startMs}ms`,
    '--cs-slowmo-start': `${slowmo.startMs}ms`,
    '--cs-slowmo-dur': `${slowmo.endMs - slowmo.startMs}ms`,
    '--cs-tape-start': `${tapeSnap.startMs}ms`,
    '--cs-tape-stagger': `${CUTSCENE_TAPE_SNAP_STAGGER_MS}ms`,
    '--cs-tape-stretch': `${CUTSCENE_TAPE_STRETCH_MS}ms`,
    '--cs-tape-whip': `${CUTSCENE_TAPE_WHIP_MS}ms`,
    '--cs-modal-shatter-start': `${modalShatter.startMs}ms`,
    '--cs-modal-shatter-dur': `${modalShatter.endMs - modalShatter.startMs}ms`,
    '--cs-vr-start': `${vr.startMs}ms`,
    '--cs-vr-dur': `${vr.endMs - vr.startMs}ms`,
    '--cs-bloom-start': `${bloom.startMs}ms`,
    '--cs-bloom-dur': `${bloom.endMs - bloom.startMs}ms`,
    '--cs-reveal-start': `${reveal.startMs}ms`,
    '--cs-reveal-dur': `${reveal.endMs - reveal.startMs}ms`,
    '--cs-bg-stand-start': `${CUTSCENE_BG_MS.standStart}ms`,
    '--cs-bg-stand-fade': `${CUTSCENE_BG_MS.standFadeIn}ms`,
    '--cs-bg-stand-dur': `${CUTSCENE_BG_MS.standEnd - CUTSCENE_BG_MS.standStart}ms`,
    '--cs-bg-swap-dur': `${CUTSCENE_BG_MS.glitchSwapDuration}ms`,
    '--cs-bg-reach-dur': `${CUTSCENE_BG_MS.shatterStart - CUTSCENE_BG_MS.reachStart}ms`,
    '--cs-bg-shatter-dur': `${CUTSCENE_BG_MS.shatterEnd - CUTSCENE_BG_MS.shatterStart}ms`,
  };

  return vars as CSSProperties;
}
