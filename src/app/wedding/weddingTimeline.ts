import {
  WEDDING_ART_HEIGHT as ART_H,
  WEDDING_ART_WIDTH as ART_W,
  type WeddingScene,
} from './weddingScenes';

/**
 * 웨딩 컷씬 후반부(암전 → 웨딩 일러스트 공개 → 서약 → 기념 카드) 시간표.
 * 모든 값은 시각 t(초)와 화면 크기만으로 정해지는 순수 계산이라, 어느 순간이든 같은 장면이 나온다.
 */

const BLACKOUT_FADE = 1.5;
const BLACKOUT_HOLD = 1.5;
const REVEAL_FADE = 1.05;
const REVEAL_FOCUS_SEC = 0.8;
/** 완전히 어두워진 직후부터 그림을 암전 뒤에 깔아 두어, 드러나는 순간 멈칫하지 않게 한다 */
const ART_PREPARE_AT = BLACKOUT_FADE + 0.1;
const REVEAL_WAIT = 1.25;
const REVEAL_MOVE = 7.15;
const GLINT_DELAY = 0.55;
const GLINT_SEC = 0.95;
const VOW_WAIT = 1;
const VOW_PAUSE = 1.4;
const VOW_LINE2_CHAR = 0.135;
const VOW_LINE2_ELLIPSIS = 0.45;
const VOW_HOLD = 1.65;
const VOW_ZOOM = 1.02;
const CARD_TEXT_FADE = 0.65;
const CARD_SHRINK_DELAY = 0.3;
const CARD_SHRINK_SEC = 1.85;
const CARD_UI_DELAY = 1.8;
const CARD_UI_SEC = 1.05;

/** wedding.mp3 에서 피아노가 끝나고 팡파르가 터지는 지점(초). 곡을 바꾸면 이 값도 바꾼다 */
export const WEDDING_SONG_HIT_SEC = 18.22;
/** 카드가 시작된 뒤 그림이 액자 자리로 들어앉는 순간. 팡파르를 여기에 맞춘다 */
const CARD_HIT_DELAY = 1.2;

/** 기념 카드 안의 사진 자리 (1080×1920 기준) */
export const WEDDING_CARD_PHOTO = { x: 212, y: 268, width: 656, height: 1166 } as const;

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number) => clamp(v, 0, 1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeInOutQuart = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
};
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 자연 3차 스플라인: 위치·속도·가속도가 모두 이어져 카메라가 꺾이지 않는다 */
function createSpline(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length - 1;
  const h = Array.from({ length: n }, (_, i) => xs[i + 1]! - xs[i]!);
  const mu = new Array<number>(n + 1).fill(0);
  const z = new Array<number>(n + 1).fill(0);
  for (let i = 1; i < n; i++) {
    const alpha =
      (3 / h[i]!) * (ys[i + 1]! - ys[i]!) - (3 / h[i - 1]!) * (ys[i]! - ys[i - 1]!);
    const l = 2 * (xs[i + 1]! - xs[i - 1]!) - h[i - 1]! * mu[i - 1]!;
    mu[i] = h[i]! / l;
    z[i] = (alpha - h[i - 1]! * z[i - 1]!) / l;
  }
  const b = new Array<number>(n).fill(0);
  const c = new Array<number>(n + 1).fill(0);
  const d = new Array<number>(n).fill(0);
  for (let j = n - 1; j >= 0; j--) {
    c[j] = z[j]! - mu[j]! * c[j + 1]!;
    b[j] = (ys[j + 1]! - ys[j]!) / h[j]! - (h[j]! * (c[j + 1]! + 2 * c[j]!)) / 3;
    d[j] = (c[j + 1]! - c[j]!) / (3 * h[j]!);
  }
  return (x) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n]!) return ys[n]!;
    let i = 0;
    while (i < n - 1 && x > xs[i + 1]!) i++;
    const dx = x - xs[i]!;
    return ys[i]! + b[i]! * dx + c[i]! * dx * dx + d[i]! * dx * dx * dx;
  };
}

/** 공개 구간 진행 곡선: 천천히 출발하고, 눈이 드러날 때 한 번 더 느려진다 */
function createRevealWarp(eyeCenter: number): (u: number) => number {
  const N = 1200;
  const cdf = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) {
    const u = (i - 0.5) / N;
    const z = (u - eyeCenter) / 0.14;
    cdf[i] =
      cdf[i - 1]! + Math.pow(u, 1.35) * Math.pow(1 - u, 1.8) * (1 - 0.4 * Math.exp(-z * z));
  }
  const total = cdf[N]!;
  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    const pos = u * N;
    const idx = Math.floor(pos);
    return lerp(cdf[idx]!, cdf[idx + 1]!, pos - idx) / total;
  };
}

interface TypeSchedule {
  times: number[];
  duration: number;
}

function buildTypeSchedule(text: string): TypeSchedule {
  let acc = 0;
  const times = Array.from(text).map((ch) => {
    acc += VOW_LINE2_CHAR;
    const at = acc;
    if (ch === '…') acc += VOW_LINE2_ELLIPSIS;
    return at;
  });
  return { times, duration: acc };
}

export type WeddingPetalDepth = 'far' | 'mid' | 'near';

export interface WeddingPetal {
  id: number;
  depth: WeddingPetalDepth;
  x: number;
  initialY: number;
  delay: number;
  size: number;
  speed: number;
  opacity: number;
  sway: number;
  swayFreq: number;
  swayPhase: number;
  rotSpeed: number;
  rotPhase: number;
  flipSpeed: number;
  flipPhase: number;
}

type PetalSpec = Pick<
  WeddingPetal,
  'depth' | 'x' | 'delay' | 'initialY' | 'size' | 'speed' | 'opacity' | 'sway'
>;

// 앞의 3장은 암전 속에서, 나머지 6장은 그림이 드러난 뒤에 떨어진다.
// 가까운 큰 꽃잎은 얼굴을 가리지 않게 양쪽 가장자리로만 지나간다.
const PETAL_SPECS: readonly PetalSpec[] = [
  { depth: 'mid', x: 260, delay: 0.65, initialY: 360, size: 23, speed: 58, opacity: 0.8, sway: 28 },
  { depth: 'mid', x: 820, delay: 0.95, initialY: 760, size: 25, speed: 62, opacity: 0.82, sway: 30 },
  { depth: 'far', x: 540, delay: 1.15, initialY: 1120, size: 15, speed: 38, opacity: 0.48, sway: 20 },
  { depth: 'far', x: 140, delay: 3.05, initialY: -90, size: 13, speed: 34, opacity: 0.42, sway: 18 },
  { depth: 'far', x: 935, delay: 3.55, initialY: -110, size: 15, speed: 40, opacity: 0.46, sway: 22 },
  { depth: 'mid', x: 115, delay: 3.25, initialY: -80, size: 21, speed: 54, opacity: 0.74, sway: 24 },
  { depth: 'mid', x: 955, delay: 4.05, initialY: -100, size: 23, speed: 62, opacity: 0.76, sway: 26 },
  { depth: 'near', x: 92, delay: 3.85, initialY: -120, size: 35, speed: 84, opacity: 0.58, sway: 22 },
  { depth: 'near', x: 988, delay: 4.6, initialY: -140, size: 37, speed: 88, opacity: 0.56, sway: 22 },
];

function buildPetals(seed: number): WeddingPetal[] {
  const rng = createRng(seed);
  return PETAL_SPECS.map((spec, id) => ({
    ...spec,
    id,
    swayFreq: 0.48 + rng() * 0.34,
    swayPhase: rng() * Math.PI * 2,
    rotSpeed: (rng() > 0.5 ? 1 : -1) * (0.28 + rng() * 0.36),
    rotPhase: rng() * Math.PI * 2,
    flipSpeed: 0.7 + rng() * 0.55,
    flipPhase: rng() * Math.PI * 2,
  }));
}

export interface WeddingPetalFrame {
  petal: WeddingPetal;
  x: number;
  y: number;
  rot: number;
  scaleY: number;
  opacity: number;
}

export interface WeddingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WeddingFrame {
  blackout: number;
  artVisible: boolean;
  /** 화면에서 웨딩 그림이 차지하는 사각형 (px) */
  rect: WeddingRect;
  /** 그림을 rect 안에 놓는 위치와 배율 (그림 1px → 화면 px) */
  art: { x: number; y: number; scale: number };
  /** 초점이 맞기 전의 부드러운 그림이 얼마나 겹쳐 있는지 (1 → 0) */
  soft: number;
  glint: number;
  vow: {
    shade: number;
    vignette: number;
    line1Opacity: number;
    line1Reveal: number;
    line2Opacity: number;
    line2Chars: number;
  };
  card: { active: boolean; backdrop: number; frame: number; caption: number; ui: number };
  petals: WeddingPetalFrame[];
}

export interface WeddingMarks {
  /** 웨딩 곡을 처음부터 틀기 시작하는 시각 */
  music: number;
  reveal: number;
  revealEnd: number;
  vowLine1: number;
  vowLine2: number;
  card: number;
  cardUi: number;
  end: number;
}

export interface WeddingTimeline {
  marks: WeddingMarks;
  petals: WeddingPetal[];
  evaluate: (t: number, width: number, height: number) => WeddingFrame;
}

/** 9:16 카드 무대를 화면 가운데에 맞춘 배율과 여백 */
export function getWeddingStage(width: number, height: number) {
  const unit = Math.min(width / ART_W, height / ART_H);
  return { unit, x: (width - ART_W * unit) / 2, y: (height - ART_H * unit) / 2 };
}

export function createWeddingTimeline(scene: WeddingScene, vowLine2: string): WeddingTimeline {
  const line2 = buildTypeSchedule(vowLine2);

  const reveal = BLACKOUT_FADE + BLACKOUT_HOLD;
  const moveStart = reveal + REVEAL_WAIT;
  const revealEnd = moveStart + REVEAL_MOVE;
  const vowLine1 = revealEnd + VOW_WAIT;
  const vowLine2At = vowLine1 + scene.vowLine1Sec + VOW_PAUSE;
  const vowLine2End = vowLine2At + line2.duration;
  const card = vowLine2End + VOW_HOLD;
  const music = card + CARD_HIT_DELAY - WEDDING_SONG_HIT_SEC;
  const shrinkStart = card + CARD_SHRINK_DELAY;
  const cardUi = card + CARD_UI_DELAY;
  const end = cardUi + CARD_UI_SEC;

  const ks = scene.keys.map((k) => k.s);
  const splineX = createSpline(ks, scene.keys.map((k) => k.cx));
  const splineY = createSpline(ks, scene.keys.map((k) => k.cy));
  const splineZoom = createSpline(ks, scene.keys.map((k) => Math.log(k.zoom)));
  const warp = createRevealWarp(scene.eyeSlowCenter);
  const petals = buildPetals(scene.petalSeed);

  function camera(t: number): { cx: number; cy: number; zoom: number } {
    if (t < revealEnd) {
      const s = warp((t - moveStart) / REVEAL_MOVE);
      return { cx: splineX(s), cy: splineY(s), zoom: Math.exp(splineZoom(s)) };
    }
    if (t < card) {
      const p = easeInOutSine((t - vowLine2At) / (line2.duration + 0.6));
      return {
        cx: lerp(ART_W / 2, scene.vowAnchor.x, p),
        cy: lerp(ART_H / 2, scene.vowAnchor.y, p),
        zoom: lerp(1, VOW_ZOOM, p),
      };
    }
    const p = easeInOutCubic((t - shrinkStart) / CARD_SHRINK_SEC);
    return {
      cx: lerp(scene.vowAnchor.x, ART_W / 2, p),
      cy: lerp(scene.vowAnchor.y, ART_H / 2, p),
      zoom: lerp(VOW_ZOOM, 1, p),
    };
  }

  function evaluate(t: number, width: number, height: number): WeddingFrame {
    const stage = getWeddingStage(width, height);

    let blackout = 0;
    if (t < reveal) blackout = easeInOutSine(t / BLACKOUT_FADE);
    else if (t < reveal + REVEAL_FADE) blackout = 1 - easeOutCubic((t - reveal) / REVEAL_FADE);

    const shrink = t >= shrinkStart ? easeInOutQuart((t - shrinkStart) / CARD_SHRINK_SEC) : 0;
    const rect: WeddingRect = {
      x: lerp(0, stage.x + WEDDING_CARD_PHOTO.x * stage.unit, shrink),
      y: lerp(0, stage.y + WEDDING_CARD_PHOTO.y * stage.unit, shrink),
      width: lerp(width, WEDDING_CARD_PHOTO.width * stage.unit, shrink),
      height: lerp(height, WEDDING_CARD_PHOTO.height * stage.unit, shrink),
    };

    // 홈 일러스트처럼 화면을 꽉 채우고(cover), 카메라는 그림 밖으로 나가지 않는다.
    const cam = camera(t);
    const cover = Math.max(rect.width / ART_W, rect.height / ART_H);
    const scale = cover * Math.max(1, cam.zoom);
    const halfW = rect.width / (2 * scale);
    const halfH = rect.height / (2 * scale);
    const cx = clamp(cam.cx, halfW, ART_W - halfW);
    const cy = clamp(cam.cy, halfH, ART_H - halfH);

    const glintP = (t - reveal - GLINT_DELAY) / GLINT_SEC;
    const glint =
      scene.glint && glintP > 0 && glintP < 1
        ? Math.pow(Math.sin(Math.PI * glintP), 1.6) * 0.72
        : 0;

    const textOut = t >= card ? 1 - easeInOutCubic((t - card) / CARD_TEXT_FADE) : 1;
    const line1P = clamp01((t - vowLine1) / scene.vowLine1Sec);
    const line2Elapsed = t - vowLine2At;
    let line2Chars = 0;
    while (line2Chars < line2.times.length && line2Elapsed >= line2.times[line2Chars]!) line2Chars++;
    const vignetteIn = easeInOutSine(line2Elapsed / (line2.duration + 0.5));
    const vignetteOut = t >= shrinkStart ? 1 - easeInOutCubic((t - shrinkStart) / 0.9) : 1;

    const petalFrames: WeddingPetalFrame[] = [];
    for (const petal of petals) {
      const dt = t - petal.delay;
      if (dt <= 0) continue;
      const cycle = ART_H + 260;
      const px = petal.x + Math.sin(dt * petal.swayFreq + petal.swayPhase) * petal.sway;
      const py = ((petal.initialY + dt * petal.speed + 120) % cycle) - 120;
      const overFace =
        t >= reveal &&
        t < card &&
        petal.depth !== 'far' &&
        px > scene.face.xMin &&
        px < scene.face.xMax &&
        py > scene.face.yMin &&
        py < scene.face.yMax;
      petalFrames.push({
        petal,
        x: (px / ART_W) * width,
        y: (py / ART_H) * height,
        rot: petal.rotPhase + dt * petal.rotSpeed,
        scaleY: 0.52 + 0.48 * Math.cos(dt * petal.flipSpeed + petal.flipPhase),
        opacity:
          petal.opacity * easeOutCubic(dt / 1.1) * (overFace ? 0.25 : 1) * (t < reveal ? 0.78 : 1),
      });
    }

    return {
      blackout,
      artVisible: t >= ART_PREPARE_AT,
      rect,
      art: { x: rect.width / 2 - cx * scale, y: rect.height / 2 - cy * scale, scale },
      soft: 1 - easeInOutSine((t - reveal) / REVEAL_FOCUS_SEC),
      glint,
      vow: {
        shade: easeOutCubic((t - vowLine1 + 0.35) / 0.85) * textOut,
        vignette: vignetteIn * vignetteOut,
        line1Opacity: easeOutCubic(line1P / 0.55) * textOut,
        line1Reveal: easeOutCubic(line1P),
        line2Opacity: easeOutCubic(line2Elapsed / 0.35) * textOut,
        line2Chars,
      },
      card: {
        active: t >= shrinkStart,
        backdrop: easeOutCubic(shrink / 0.7),
        frame: easeOutCubic((shrink - 0.15) / 0.65),
        caption: easeOutCubic((shrink - 0.55) / 0.45),
        ui: easeOutCubic((t - cardUi) / CARD_UI_SEC),
      },
      petals: petalFrames,
    };
  }

  return {
    marks: { music, reveal, revealEnd, vowLine1, vowLine2: vowLine2At, card, cardUi, end },
    petals,
    evaluate,
  };
}
