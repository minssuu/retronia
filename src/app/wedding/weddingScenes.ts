import type { CompanionId } from '@/ui/tokens';

/** 그림 좌표는 모두 1080×1920 웨딩 일러스트 기준 */
export const WEDDING_ART_WIDTH = 1080;
export const WEDDING_ART_HEIGHT = 1920;

export interface WeddingCameraKey {
  s: number;
  cx: number;
  cy: number;
  zoom: number;
}

export interface WeddingRingGlint {
  x: number;
  y: number;
  angleDeg: number;
  radius: number;
}

export interface WeddingPetalPalette {
  farFill: string;
  midFill: string;
  midShadow: string;
  midStroke: string;
  nearFill: string;
  leafFill?: string;
  leafStroke?: string;
}

export interface WeddingScene {
  pairLabel: string;
  /** 고백 장면 배경을 얼마나 어둡게 덮을지 (0~1) */
  night: number;
  /** 웨딩 그림에서 손·반지 → 눈 → 전체로 물러나는 카메라 */
  keys: readonly WeddingCameraKey[];
  eyeSlowCenter: number;
  glint: WeddingRingGlint | null;
  vowAnchor: { x: number; y: number };
  /** 서약 첫 줄이 드러나는 시간(초). 글자 수에 비례 */
  vowLine1Sec: number;
  petalSeed: number;
  /** 연두 잎으로 바꿔 그릴 꽃잎 번호 */
  leafIds: readonly number[];
  /** 이 범위(얼굴)를 지나는 꽃잎은 옅어진다 */
  face: { xMin: number; xMax: number; yMin: number; yMax: number };
  petal: WeddingPetalPalette;
}

export const WEDDING_SCENES: Record<CompanionId, WeddingScene> = {
  log: {
    pairLabel: 'LOG & LUCID',
    night: 1,
    keys: [
      { s: 0, cx: 265, cy: 1345, zoom: 3.4 },
      { s: 0.25, cx: 330, cy: 1290, zoom: 2.5 },
      { s: 0.52, cx: 400, cy: 1120, zoom: 1.7 },
      { s: 1, cx: 540, cy: 960, zoom: 1 },
    ],
    eyeSlowCenter: 0.38,
    glint: { x: 260, y: 1316, angleDeg: -34, radius: 17 },
    vowAnchor: { x: 540, y: 880 },
    vowLine1Sec: 1.55,
    petalSeed: 20261226,
    leafIds: [],
    face: { xMin: 185, xMax: 830, yMin: 660, yMax: 1340 },
    petal: {
      farFill: '#e4eaf4',
      midFill: '#faf8f4',
      midShadow: '#cfd6e4',
      midStroke: 'rgba(30, 36, 54, 0.42)',
      nearFill: '#fcfbf8',
    },
  },
  crack: {
    pairLabel: 'CRACK & LUCID',
    night: 0.8,
    keys: [
      { s: 0, cx: 800, cy: 1440, zoom: 3.4 },
      { s: 0.25, cx: 740, cy: 1360, zoom: 2.5 },
      { s: 0.52, cx: 620, cy: 1180, zoom: 1.7 },
      { s: 1, cx: 540, cy: 960, zoom: 1 },
    ],
    eyeSlowCenter: 0.38,
    glint: { x: 806, y: 1396, angleDeg: -42, radius: 17 },
    vowAnchor: { x: 540, y: 940 },
    vowLine1Sec: 2.79,
    petalSeed: 20261228,
    leafIds: [4, 5, 6],
    face: { xMin: 200, xMax: 810, yMin: 740, yMax: 1320 },
    petal: {
      farFill: '#ebf2eb',
      midFill: '#fcfcf8',
      midShadow: '#d4dfd2',
      midStroke: 'rgba(42, 62, 46, 0.34)',
      nearFill: '#ffffff',
      leafFill: '#9bd862',
      leafStroke: 'rgba(38, 72, 34, 0.38)',
    },
  },
  cache: {
    pairLabel: 'CACHE & LUCID',
    night: 0.42,
    keys: [
      { s: 0, cx: 560, cy: 1460, zoom: 2.1 },
      { s: 0.28, cx: 510, cy: 1230, zoom: 1.85 },
      { s: 0.56, cx: 480, cy: 1000, zoom: 1.5 },
      { s: 1, cx: 540, cy: 960, zoom: 1 },
    ],
    eyeSlowCenter: 0.36,
    glint: null,
    vowAnchor: { x: 500, y: 820 },
    vowLine1Sec: 2.58,
    petalSeed: 20261227,
    leafIds: [],
    face: { xMin: 180, xMax: 740, yMin: 560, yMax: 1080 },
    petal: {
      farFill: '#e6eff8',
      midFill: '#fcfbf8',
      midShadow: '#d0dced',
      midStroke: 'rgba(38, 52, 78, 0.36)',
      nearFill: '#ffffff',
    },
  },
  tilt: {
    pairLabel: 'TILT & LUCID',
    night: 0.82,
    keys: [
      { s: 0, cx: 800, cy: 1400, zoom: 3.4 },
      { s: 0.25, cx: 740, cy: 1300, zoom: 2.5 },
      { s: 0.52, cx: 620, cy: 1130, zoom: 1.7 },
      { s: 1, cx: 540, cy: 960, zoom: 1 },
    ],
    eyeSlowCenter: 0.38,
    glint: { x: 818, y: 1381, angleDeg: -18, radius: 14 },
    vowAnchor: { x: 520, y: 920 },
    vowLine1Sec: 3.2,
    petalSeed: 20261229,
    leafIds: [],
    face: { xMin: 180, xMax: 820, yMin: 700, yMax: 1290 },
    petal: {
      farFill: '#ece8f0',
      midFill: '#fcfaf6',
      midShadow: '#d9d4df',
      midStroke: 'rgba(48, 34, 46, 0.38)',
      nearFill: '#ffffff',
    },
  },
};
