/**
 * 필드맵 앰비언트 모션 — 원본 맵 일러스트(1152×2048) 위 캔버스에 그리는 은은한 움직임.
 * 좌표는 전부 원본 맵 픽셀 기준이라 스테이지 노드 위치와 어긋나지 않는다.
 * 승인 목업: 레트로니아/_mockup/map_anim/map_anim_mockup.html (세기 1.0)
 */

export const MAP_W = 1152;
export const MAP_H = 2048;

export type AmbientDraw = (ctx: CanvasRenderingContext2D, t: number, dt: number) => void;
type RGB = readonly [number, number, number];
type Pt = readonly [number, number];

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** 부드러운 의사 노이즈(사인 합), -1..1 */
const wob = (t: number, p = 0) =>
  Math.sin(t * 1.7 + p) * 0.5 + Math.sin(t * 3.13 + p * 2.1) * 0.3 + Math.sin(t * 7.37 + p * 3.7) * 0.2;
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: RGB, a: number, sy = 1) {
  if (a <= 0.003 || r <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, sy);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, rgba(c, a));
  g.addColorStop(0.45, rgba(c, a * 0.45));
  g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

function clipPoly(ctx: CanvasRenderingContext2D, pts: readonly Pt[]) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.clip();
}

function polyline(ctx: CanvasRenderingContext2D, pts: readonly Pt[]) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

const C = {
  white: [255, 255, 255],
  ice: [150, 225, 255],
  cyan: [63, 243, 255],
  aurora: [90, 255, 170],
  violet: [190, 120, 255],
  fire: [255, 150, 50],
  ember: [255, 190, 90],
  warm: [255, 200, 110],
  gold: [255, 200, 80],
  pink: [255, 63, 180],
  magenta: [240, 80, 255],
  red: [255, 60, 60],
  purple: [200, 140, 255],
  smoke: [200, 200, 215],
  boltCore: [240, 220, 255],
  spark: [230, 240, 255],
  sparkGlow: [200, 220, 255],
  coolant: [200, 255, 255],
  teal: [69, 224, 192],
  paper: [240, 232, 210],
  amber: [255, 176, 70],
  coin: [255, 214, 70],
  tilt: [224, 79, 240],
  black: [8, 6, 10],
} as const satisfies Record<string, RGB>;

/* ───────── 1구역 · 로그의 영지 ───────── */
function makeZone1(): AmbientDraw {
  const snow = Array.from({ length: 170 }, () => ({
    x: rnd(0, MAP_W), y: rnd(0, MAP_H), r: rnd(1.4, 3.6), v: rnd(40, 95), ph: rnd(0, TAU), a: rnd(0.45, 0.9),
  }));
  const streaks = Array.from({ length: 46 }, () => ({
    x: rnd(95, 235), y: rnd(1340, 1700), l: rnd(26, 70), v: rnd(260, 380), w: rnd(1.5, 3.2), a: rnd(0.12, 0.32),
  }));
  const braziers: Pt[] = [[660, 1768], [815, 1818]];
  const embers = Array.from({ length: 16 }, (_, i) => ({ src: i % 2, x: 0, y: 0, life: rnd(0, 1.6), max: rnd(1.0, 1.8), vx: rnd(-8, 8) }));
  const fogs = [
    { y: 1140, x0: 300, x1: 760, rx: 200, ry: 34, v: 14, a: 0.1 },
    { y: 1210, x0: 360, x1: 720, rx: 160, ry: 26, v: -10, a: 0.08 },
    { y: 640, x0: 240, x1: 560, rx: 170, ry: 30, v: 9, a: 0.09 },
    { y: 330, x0: 0, x1: 360, rx: 190, ry: 36, v: 8, a: 0.1 },
    { y: 320, x0: 780, x1: 1152, rx: 200, ry: 36, v: -7, a: 0.09 },
  ].map((f) => ({ ...f, off: rnd(0, 1) }));
  const crystals = [[432, 390, 46, 0], [640, 420, 40, 1.3], [352, 845, 62, 2.1], [142, 928, 72, 0.6], [1052, 1172, 56, 2.9], [862, 955, 36, 1.8]] as const;
  const runes = [[1045, 578, 34, 0], [842, 605, 24, 1.4], [1075, 676, 30, 2.4], [445, 352, 16, 0.8], [512, 356, 14, 2]] as const;

  return (ctx, t, dt) => {
    // 협곡 안개
    for (const f of fogs) {
      const span = f.x1 - f.x0 + f.rx * 2;
      for (let k = 0; k < 2; k++) {
        const x = f.x0 - f.rx + ((((f.off * span + t * f.v + (k * span) / 2) % span) + span) % span);
        const edge = Math.min(1, (x - (f.x0 - f.rx)) / f.rx, (f.x1 + f.rx - x) / f.rx);
        glow(ctx, x, f.y + Math.sin(t * 0.3 + k) * 6, f.rx, C.white, f.a * Math.max(0, edge), f.ry / f.rx);
      }
    }

    ctx.globalCompositeOperation = 'screen';
    // 오로라 빛 띠
    ctx.save();
    clipPoly(ctx, [[0, 495], [180, 500], [300, 560], [305, 665], [200, 672], [0, 690]]);
    for (let i = 0; i < 4; i++) {
      const cx = ((t * 22 + i * 95) % 420) - 60;
      const g = ctx.createLinearGradient(cx - 70, 0, cx + 70, 0);
      const col = i % 2 ? C.violet : C.aurora;
      const a = 0.16 + 0.08 * Math.sin(t * 0.8 + i * 1.7);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(0.5, rgba(col, a));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx - 70, 470 + Math.sin(t * 0.7 + i) * 18);
      ctx.lineTo(cx + 70, 480 + Math.sin(t * 0.7 + i + 1) * 18);
      ctx.lineTo(cx + 50, 700);
      ctx.lineTo(cx - 90, 700);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 폭포 물줄기 + 물보라
    ctx.save();
    clipPoly(ctx, [[96, 1338], [178, 1348], [198, 1455], [192, 1560], [238, 1598], [238, 1702], [118, 1702], [124, 1572], [104, 1452]]);
    ctx.lineCap = 'round';
    for (const s of streaks) {
      s.y += s.v * dt;
      if (s.y > 1720) { s.y = 1330 - s.l; s.x = rnd(95, 235); }
      ctx.strokeStyle = rgba(C.white, s.a);
      ctx.lineWidth = s.w;
      polyline(ctx, [[s.x, s.y], [s.x + 1, s.y + s.l]]);
    }
    ctx.restore();
    glow(ctx, 175, 1700, 90, C.white, 0.2 + 0.06 * wob(t * 0.8, 1), 0.45);
    glow(ctx, 185, 1585, 60, C.white, 0.14 + 0.05 * wob(t * 0.9, 2), 0.5);

    // 동굴 · 수정 빛 맥박 + 가끔 별빛
    glow(ctx, 555, 365, 130, C.ice, 0.2 + 0.1 * Math.sin((t * TAU) / 4.5), 0.8);
    for (const [x, y, r, p] of crystals) {
      glow(ctx, x, y, r, C.ice, 0.2 + 0.14 * Math.sin((t * TAU) / 3.6 + p));
      const tw = Math.max(0, Math.sin(t * 1.3 + p * 2.7)) ** 24;
      if (tw > 0.02) {
        ctx.strokeStyle = rgba(C.white, tw * 0.9);
        ctx.lineWidth = 1.6;
        const sx = x + Math.sin(p * 5) * r * 0.3, sy = y - r * 0.35, L = 10 + tw * 8;
        ctx.beginPath();
        ctx.moveTo(sx - L, sy); ctx.lineTo(sx + L, sy);
        ctx.moveTo(sx, sy - L); ctx.lineTo(sx, sy + L);
        ctx.stroke();
      }
    }
    // 나무 룬 · 호박 수정
    for (const [x, y, r, p] of runes) glow(ctx, x, y, r, C.gold, 0.22 + 0.16 * Math.sin((t * TAU) / 3.2 + p));
    // 화로 · 횃불 · 창문
    braziers.forEach(([x, y], i) => glow(ctx, x, y - 6, 70, C.fire, 0.42 + 0.14 * wob(t * 2.2, i * 3)));
    for (const [x, y, p] of [[693, 1726, 0], [843, 1770, 1]] as const) glow(ctx, x, y, 34, C.fire, 0.38 + 0.15 * wob(t * 2.6, p + 5));
    for (const [x, y, p] of [[855, 1565, 0], [938, 1560, 1], [908, 1520, 2], [1050, 1625, 3]] as const) {
      glow(ctx, x, y, 22, C.warm, 0.22 + 0.08 * wob(t * 1.4, p));
    }
    // 화로 불티
    for (const e of embers) {
      e.life += dt;
      if (e.life > e.max) {
        const b = braziers[e.src]!;
        e.life = 0; e.max = rnd(1.0, 1.8); e.x = b[0] + rnd(-10, 10); e.y = b[1] - 18; e.vx = rnd(-10, 10);
      }
      if (!e.x) continue;
      const k = e.life / e.max;
      ctx.fillStyle = rgba(C.ember, (1 - k) * 0.85);
      ctx.beginPath();
      ctx.arc(e.x + e.vx * e.life + Math.sin(e.life * 6) * 3, e.y - e.life * 55, 2.2 * (1 - k * 0.5), 0, TAU);
      ctx.fill();
    }

    // 눈발
    ctx.globalCompositeOperation = 'source-over';
    for (const s of snow) {
      s.y += s.v * dt;
      s.x += (14 + Math.sin(t * 0.6 + s.ph) * 10) * dt;
      if (s.y > MAP_H + 6) { s.y = -6; s.x = rnd(-50, MAP_W); }
      if (s.x > MAP_W + 6) s.x = -6;
      ctx.fillStyle = rgba(C.white, s.a);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
  };
}

/* ───────── 2구역 · 크랙의 구역 ───────── */
function makeZone2(): AmbientDraw {
  type Bolt = { age: number; paths: Pt[][] };
  let bolt: Bolt | null = null;
  let nextBolt = 1.2;
  const boltPaths: [Pt, Pt][] = [[[515, 230], [418, 298]], [[648, 238], [732, 296]], [[540, 150], [606, 120]], [[500, 270], [440, 330]]];
  const makeBolt = ([a, b]: [Pt, Pt]): Pt[] => {
    const pts: Pt[] = [a];
    const n = 7;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      pts.push([a[0] + (b[0] - a[0]) * k + rnd(-14, 14), a[1] + (b[1] - a[1]) * k + rnd(-14, 14)]);
    }
    pts.push(b);
    return pts;
  };
  const pickPath = () => boltPaths[Math.floor(Math.random() * boltPaths.length)]!;
  const beamP = Array.from({ length: 22 }, () => ({ x: rnd(338, 422), y: rnd(1590, 1830), v: rnd(40, 90), s: rnd(2, 4) }));
  const cubeP = Array.from({ length: 10 }, () => ({ x: rnd(220, 440), y: rnd(1300, 1520), v: rnd(10, 22), s: rnd(5, 9), ph: rnd(0, TAU) }));
  const bubbles = ([[415, 470, 490, 575], [717, 753, 498, 570], [790, 825, 482, 545]] as const).flatMap(([x0, x1, y0, y1]) =>
    Array.from({ length: 6 }, () => ({ x0, x1, y0, y1, x: rnd(x0 + 6, x1 - 6), y: rnd(y0, y1), v: rnd(18, 40), r: rnd(1.6, 3.2) })),
  );
  const coolant = Array.from({ length: 34 }, (_, i) => {
    const R = i % 3 === 0 ? ([296, 326, 625, 800] as const) : ([712, 798, 602, 770] as const);
    return { R, x: rnd(R[0], R[1]), y: rnd(R[2], R[3]), l: rnd(20, 48), v: rnd(160, 240), a: rnd(0.15, 0.35) };
  });
  const smokeSrc: Pt[] = [[38, 765], [446, 760], [490, 758]];
  const smoke = Array.from({ length: 18 }, (_, i) => ({ src: i % 3, life: rnd(0, 4), max: rnd(3.2, 4.6) }));
  const cars = [
    { y: 300, v: 26, x: 200, c: C.cyan },
    { y: 360, v: -18, x: 900, c: C.pink },
  ];
  const neons = [
    { x: 1065, y: 870, r: 62, c: C.magenta, p: 0, sy: 1 },
    { x: 380, y: 1042, r: 50, c: C.cyan, p: 1, sy: 1 },
    { x: 175, y: 1046, r: 40, c: C.magenta, p: 2, sy: 1 },
    { x: 200, y: 1612, r: 58, c: C.pink, p: 3, sy: 1 },
    { x: 150, y: 1525, r: 64, c: C.cyan, p: 4, sy: 1 },
    { x: 948, y: 1925, r: 52, c: C.cyan, p: 5, sy: 1.6 },
    { x: 130, y: 1645, r: 30, c: C.cyan, p: 6, sy: 1 },
    { x: 35, y: 1690, r: 40, c: C.pink, p: 7, sy: 1 },
    { x: 568, y: 930, r: 34, c: C.cyan, p: 8, sy: 1 },
  ];
  const antennas = [[612, 80, 0], [530, 110, 0.5], [403, 242, 1.1], [749, 243, 1.6], [150, 168, 0.3], [193, 155, 0.9], [1052, 512, 1.3], [1013, 1130, 0.7], [1128, 1430, 1.9]] as const;

  return (ctx, t, dt) => {
    ctx.globalCompositeOperation = 'screen';
    // 하늘 격자 스캔
    const sy = ((t * 40) % 360) - 30;
    const g = ctx.createLinearGradient(0, sy - 24, 0, sy + 24);
    g.addColorStop(0, rgba(C.purple, 0));
    g.addColorStop(0.5, rgba(C.purple, 0.1));
    g.addColorStop(1, rgba(C.purple, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, sy - 24, MAP_W, 48);

    // 안테나 적색등
    for (const [x, y, p] of antennas) glow(ctx, x, y, 16, C.red, 0.75 * ((t * 0.9 + p) % 1.6 < 0.5 ? 1 : 0.15));

    // 서버 타워 번개 (몇 초에 한 번)
    nextBolt -= dt;
    if (!bolt && nextBolt <= 0) {
      bolt = { age: 0, paths: [makeBolt(pickPath()), ...(Math.random() < 0.5 ? [makeBolt(pickPath())] : [])] };
    }
    glow(ctx, 570, 260, 150, C.purple, 0.06, 0.8);
    if (bolt) {
      const b: Bolt = bolt;
      const prevAge = b.age;
      b.age += dt;
      if (prevAge < 0.11 && b.age >= 0.11) b.paths = b.paths.map((p) => makeBolt([p[0]!, p[p.length - 1]!]));
      const flick = b.age < 0.07 || (b.age > 0.11 && b.age < 0.19);
      if (flick) {
        glow(ctx, 570, 250, 200, C.purple, 0.22, 0.7);
        ctx.lineJoin = 'round';
        for (const pts of b.paths) {
          ctx.strokeStyle = rgba(C.purple, 0.18);
          ctx.lineWidth = 8;
          polyline(ctx, pts);
          ctx.strokeStyle = rgba(C.boltCore, 0.95);
          ctx.lineWidth = 2.2;
          polyline(ctx, pts);
        }
      }
      if (b.age > 0.24) { bolt = null; nextBolt = rnd(2.2, 4.5); }
    }

    // 홀로그램 탑: 링을 도는 빛 + 맥박 + 큐브 반짝
    glow(ctx, 980, 420, 170, C.cyan, 0.1 + 0.05 * Math.sin(t * 1.4), 1.2);
    for (const [cy, rx, ry, sp, ph] of [[365, 82, 19, 0.9, 0], [462, 70, 15, -1.2, 2]] as const) {
      for (let k = 0; k < 14; k++) {
        const ang = t * sp + ph - k * 0.06 * Math.sign(sp);
        const front = Math.sin(ang) > -0.2 ? 1 : 0.35;
        glow(ctx, 980 + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, 10 - k * 0.4, C.cyan, (0.9 - k * 0.06) * front);
      }
    }
    for (const [x, y, p] of [[990, 268, 0], [1030, 300, 1], [940, 272, 2], [1052, 250, 3]] as const) {
      glow(ctx, x, y + Math.sin(t * 1.5 + p) * 3, 18, C.cyan, 0.25 + 0.2 * Math.sin(t * 2 + p));
    }

    // 큰 홀로 큐브: 스캔 라인 + 가끔 글리치 + 떠오르는 작은 큐브
    glow(ctx, 330, 1415, 160, C.cyan, 0.13 + 0.06 * Math.sin((t * TAU) / 3));
    ctx.save();
    clipPoly(ctx, [[255, 1360], [328, 1322], [405, 1362], [405, 1450], [330, 1495], [255, 1452]]);
    const scanY = 1500 - ((t * 70) % 200);
    const sg = ctx.createLinearGradient(0, scanY - 14, 0, scanY + 14);
    sg.addColorStop(0, rgba(C.cyan, 0));
    sg.addColorStop(0.5, rgba(C.cyan, 0.55));
    sg.addColorStop(1, rgba(C.cyan, 0));
    ctx.fillStyle = sg;
    ctx.fillRect(250, scanY - 14, 160, 28);
    if (t % 3.7 < 0.12) {
      ctx.fillStyle = rgba(C.white, 0.35);
      ctx.fillRect(250, 1360 + ((t * 997) % 110), 160, 5);
      ctx.fillRect(250, 1380 + ((t * 613) % 90), 160, 3);
    }
    ctx.restore();
    ctx.lineWidth = 1.6;
    for (const q of cubeP) {
      q.y -= q.v * dt;
      if (q.y < 1290) { q.y = 1525; q.x = rnd(220, 440); }
      ctx.strokeStyle = rgba(C.cyan, Math.min(1, (1525 - q.y) / 40, (q.y - 1290) / 60) * 0.7);
      ctx.strokeRect(q.x + Math.sin(t + q.ph) * 6 - q.s / 2, q.y - q.s / 2, q.s, q.s);
    }

    // 텔레포트 패드 빛기둥 + 상승 입자
    const pulse = 0.5 + 0.5 * Math.sin((t * TAU) / 2.6);
    const bg = ctx.createLinearGradient(0, 1590, 0, 1840);
    bg.addColorStop(0, rgba(C.cyan, 0));
    bg.addColorStop(1, rgba(C.cyan, 0.1 + 0.14 * pulse));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(342, 1590); ctx.lineTo(418, 1590); ctx.lineTo(438, 1835); ctx.lineTo(322, 1835);
    ctx.closePath();
    ctx.fill();
    glow(ctx, 380, 1836, 100, C.cyan, 0.22 + 0.22 * pulse, 0.33);
    for (const b of beamP) {
      b.y -= b.v * dt;
      if (b.y < 1585) { b.y = 1830; b.x = rnd(338, 422); }
      ctx.fillStyle = rgba(C.cyan, Math.min(1, (b.y - 1585) / 80) * 0.8);
      ctx.fillRect(b.x, b.y, b.s * 0.6, b.s * 2.2);
    }

    // 네온 간판: 숨쉬기 + 가끔 깜빡 꺼짐
    for (const n of neons) {
      const cyc = (t * 0.37 + n.p * 0.61) % 5.5;
      const off = cyc < 0.28 && Math.floor(t * 18) % 2 === 0;
      glow(ctx, n.x, n.y, n.r, n.c, off ? 0 : 0.3 + 0.07 * Math.sin(t * 3 + n.p), 1 / n.sy);
    }
    // 라멘 등불 · 가로등 · 기차 창문
    for (const [x, y, p] of [[436, 1632, 0], [526, 1668, 1], [560, 1668, 2]] as const) glow(ctx, x, y, 24, C.red, 0.38 + 0.12 * wob(t * 1.6, p));
    glow(ctx, 790, 1648, 60, C.warm, 0.26 + 0.04 * wob(t, 9));
    for (let i = 0; i < 6; i++) glow(ctx, 820 + i * 34, 1535 + i * 15, 16, C.warm, 0.25 + 0.2 * Math.max(0, Math.sin(t * 1.1 + i * 1.3)));
    // 변압기 스파크
    if (t % 2.9 < 0.16) {
      ctx.strokeStyle = rgba(C.spark, 0.9);
      ctx.lineWidth = 1.6;
      const pts: Pt[] = [[1060, 1225]];
      let x = 1060, y = 1225;
      for (let i = 0; i < 5; i++) { x += rnd(-8, 12); y += rnd(10, 18); pts.push([x, y]); }
      polyline(ctx, pts);
      glow(ctx, 1075, 1260, 40, C.sparkGlow, 0.35);
    }

    // 탱크 거품
    ctx.strokeStyle = rgba(C.white, 0.55);
    ctx.lineWidth = 1.2;
    for (const b of bubbles) {
      b.y -= b.v * dt;
      if (b.y < b.y0) { b.y = b.y1; b.x = rnd(b.x0 + 6, b.x1 - 6); }
      ctx.beginPath();
      ctx.arc(b.x + Math.sin(t * 3 + b.y) * 1.5, b.y, b.r, 0, TAU);
      ctx.stroke();
    }
    // 냉각수 흐름
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    for (const s of coolant) {
      s.y += s.v * dt;
      if (s.y > s.R[3]) { s.y = s.R[2] - s.l; s.x = rnd(s.R[0], s.R[1]); }
      ctx.strokeStyle = rgba(C.coolant, s.a);
      polyline(ctx, [[s.x, Math.max(s.y, s.R[2])], [s.x, Math.min(s.y + s.l, s.R[3])]]);
    }

    // 비행차 불빛
    for (const c of cars) {
      c.x += c.v * dt;
      if (c.x > MAP_W + 40) c.x = -40;
      if (c.x < -40) c.x = MAP_W + 40;
      const cy = c.y + Math.sin(t * 0.8 + c.y) * 4;
      glow(ctx, c.x, cy, 16, c.c, 0.8);
      glow(ctx, c.x - Math.sign(c.v) * 22, cy, 26, c.c, 0.18, 0.4);
    }

    // 굴뚝 연기
    ctx.globalCompositeOperation = 'source-over';
    for (const s of smoke) {
      s.life += dt;
      if (s.life > s.max) { s.life = 0; s.max = rnd(3.2, 4.6); }
      const k = s.life / s.max;
      const [sx, sy0] = smokeSrc[s.src]!;
      glow(ctx, sx + k * 30 + Math.sin(s.life * 1.3 + s.src) * 6, sy0 - k * 110, 14 + k * 30, C.smoke, 0.22 * (1 - k) * Math.min(1, k * 6));
    }
  };
}

/** 글리치 픽셀 블록 — 검정 + 붉은 사각 조각만 쓴다(인선 규칙). 균열에서 천천히 흘러나와 사라진다. */
type GlitchBit = { x: number; y: number; vx: number; vy: number; s: number; life: number; max: number; red: boolean };
function makeGlitchBits(n: number, spawn: () => Pt): { tick: (ctx: CanvasRenderingContext2D, dt: number) => void } {
  const bits: GlitchBit[] = Array.from({ length: n }, () => ({ x: 0, y: 0, vx: 0, vy: 0, s: 0, life: rnd(0, 3), max: 0, red: false }));
  const reset = (b: GlitchBit) => {
    const [x, y] = spawn();
    b.x = x; b.y = y; b.vx = rnd(-12, 12); b.vy = rnd(-22, -6); b.s = rnd(4, 9); b.life = 0; b.max = rnd(2.2, 3.6); b.red = Math.random() < 0.45;
  };
  return {
    tick(ctx, dt) {
      for (const b of bits) {
        b.life += dt;
        if (b.life > b.max || !b.max) { reset(b); continue; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        const k = b.life / b.max;
        const a = Math.min(1, k * 5) * (1 - k);
        ctx.fillStyle = b.red ? rgba(C.red, a * 0.85) : rgba(C.black, a * 0.8);
        const s = Math.round(b.s);
        ctx.fillRect(Math.round(b.x), Math.round(b.y), s, s);
      }
    },
  };
}

/* ───────── 3구역 · 캐시의 아카이브 ───────── */
function makeZone3(): AmbientDraw {
  const vault = makeGlitchBits(18, () => [rnd(560, 640), rnd(330, 430)]);
  const papers = Array.from({ length: 9 }, () => ({
    x: rnd(0, MAP_W), y: rnd(0, MAP_H), v: rnd(10, 20), sway: rnd(14, 26), ph: rnd(0, TAU), rot: rnd(0, TAU), vr: rnd(-0.6, 0.6),
  }));
  const motes = Array.from({ length: 40 }, () => ({ x: rnd(0, MAP_W), y: rnd(0, MAP_H), v: rnd(6, 16), s: rnd(1.5, 3), ph: rnd(0, TAU) }));
  const domeStars = Array.from({ length: 16 }, () => ({ x: rnd(880, 1070), y: rnd(490, 600), p: rnd(0, TAU), sp: rnd(0.8, 1.6) }));
  // 서버 랙 LED: [x0, y0, 세로 개수, 간격]
  const racks = [[226, 420, 6, 13], [280, 410, 6, 13], [362, 360, 7, 13], [410, 345, 7, 13], [790, 360, 6, 18], [860, 350, 6, 18], [930, 340, 6, 18], [970, 330, 6, 18]] as const;
  const scanners = [[180, 945, 0], [270, 905, 1.3], [420, 958, 2.4]] as const;
  const lamps = [[95, 945], [272, 850], [182, 1622], [625, 1622], [232, 1770], [333, 1480], [615, 1525], [482, 1625], [200, 1525]] as const;
  const holos = [[780, 478, 0], [1052, 455, 1.7], [862, 1052, 0.9], [860, 1196, 2.6], [1105, 22, 1.2], [1048, 1005, 3.1]] as const;
  const steam = Array.from({ length: 10 }, () => ({ life: rnd(0, 4), max: rnd(3.4, 4.8) }));

  return (ctx, t, dt) => {
    ctx.globalCompositeOperation = 'screen';
    // 금고 균열: 붉은 맥박
    glow(ctx, 598, 385, 120, C.red, 0.22 + 0.1 * Math.sin((t * TAU) / 3.8), 1.1);
    glow(ctx, 598, 385, 55, C.red, 0.3 + 0.12 * wob(t * 0.7, 2));
    // 경보등
    for (const [x, y, p] of [[178, 382, 0], [688, 340, 0.8]] as const) glow(ctx, x, y, 26, C.red, 0.7 * ((t * 0.6 + p) % 2 < 0.9 ? 1 : 0.18));
    // 서버 랙 LED — 캐시 청록, 가끔 하나씩 깜빡
    for (let r = 0; r < racks.length; r++) {
      const [x, y0, n, gap] = racks[r]!;
      for (let i = 0; i < n; i++) {
        const on = Math.sin(t * (0.9 + ((r * 7 + i * 3) % 5) * 0.23) + r * 1.7 + i * 2.3) > -0.2;
        if (!on) continue;
        const col = (r + i) % 5 === 0 ? C.amber : C.teal;
        ctx.fillStyle = rgba(col, 0.75);
        ctx.fillRect(x, y0 + i * gap, 4, 3);
        glow(ctx, x + 2, y0 + i * gap + 1, 7, col, 0.35);
      }
    }
    // 천문대 돔 별빛 + 도는 행성 빛
    for (const s of domeStars) {
      const a = Math.max(0, Math.sin(t * s.sp + s.p)) ** 6;
      if (a > 0.03) glow(ctx, s.x, s.y, 6, C.white, a * 0.9);
    }
    const orb = t * 0.5;
    glow(ctx, 985 + Math.cos(orb) * 34, 578 + Math.sin(orb) * 10, 9, C.gold, Math.sin(orb) > -0.3 ? 0.7 : 0.25);
    glow(ctx, 988, 578, 40, C.gold, 0.14 + 0.05 * Math.sin(t * 1.1));
    // 홀로그램 패널: 숨쉬기 + 가끔 가로 노이즈
    for (const [x, y, p] of holos) {
      glow(ctx, x, y, 48, C.teal, 0.16 + 0.07 * Math.sin(t * 1.3 + p));
      if ((t * 0.45 + p * 0.37) % 4.2 < 0.1) {
        ctx.fillStyle = rgba(C.white, 0.35);
        ctx.fillRect(x - 36, y - 12 + ((t * 431) % 24), 72, 2);
      }
    }
    // 필사실 스캐너 빛: 위에서 아래로 훑기
    for (const [x, y, p] of scanners) {
      const k = ((t * 0.55 + p) % 1.8) / 1.8;
      const a = Math.sin(k * Math.PI);
      ctx.save();
      const g = ctx.createLinearGradient(x, y - 60, x, y + 20);
      g.addColorStop(0, rgba(C.teal, 0));
      g.addColorStop(1, rgba(C.teal, 0.25 * a));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 60); ctx.lineTo(x + 6, y - 60); ctx.lineTo(x + 34, y + 20); ctx.lineTo(x - 34, y + 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = rgba(C.teal, 0.55 * a);
      ctx.fillRect(x - 30, y - 50 + k * 66, 60, 2);
    }
    // 열람실 등불
    lamps.forEach(([x, y], i) => glow(ctx, x, y, 26, C.warm, 0.26 + 0.07 * wob(t * 0.9, i * 1.9)));
    // 중앙 홀로 큐브: 빛기둥 맥박 + 위아래 훑는 선 + 콘솔 고리
    const pulse = 0.5 + 0.5 * Math.sin((t * TAU) / 3.2);
    glow(ctx, 408, 1630, 120, C.teal, 0.16 + 0.1 * pulse);
    glow(ctx, 410, 1735, 90, C.teal, 0.2 + 0.18 * pulse, 0.35);
    ctx.save();
    clipPoly(ctx, [[372, 1600], [410, 1582], [448, 1600], [448, 1652], [410, 1672], [372, 1652]]);
    const sy = 1672 - ((t * 36) % 92);
    ctx.fillStyle = rgba(C.white, 0.4);
    ctx.fillRect(368, sy, 84, 2);
    ctx.restore();
    for (let k = 0; k < 10; k++) {
      const ang = t * 0.8 - k * 0.07;
      glow(ctx, 410 + Math.cos(ang) * 70, 1738 + Math.sin(ang) * 16, 8 - k * 0.5, C.teal, (0.75 - k * 0.06) * (Math.sin(ang) > -0.2 ? 1 : 0.35));
    }
    // 떠다니는 데이터 먼지
    for (const m of motes) {
      m.y -= m.v * dt;
      if (m.y < -4) { m.y = MAP_H + 4; m.x = rnd(0, MAP_W); }
      const a = 0.25 + 0.25 * Math.sin(t * 1.4 + m.ph);
      ctx.fillStyle = rgba(C.teal, a);
      ctx.fillRect(m.x + Math.sin(t * 0.5 + m.ph) * 8, m.y, m.s, m.s);
    }

    ctx.globalCompositeOperation = 'source-over';
    // 금고에서 새어 나오는 글리치 조각
    vault.tick(ctx, dt);
    // 굴뚝 김
    for (const s of steam) {
      s.life += dt;
      if (s.life > s.max) { s.life = 0; s.max = rnd(3.4, 4.8); }
      const k = s.life / s.max;
      glow(ctx, 36 + k * 24 + Math.sin(s.life * 1.2) * 5, 1258 - k * 90, 10 + k * 22, C.smoke, 0.2 * (1 - k) * Math.min(1, k * 6));
    }
    // 흩날리는 종이
    for (const p of papers) {
      p.y += p.v * dt;
      p.rot += p.vr * dt;
      if (p.y > MAP_H + 20) { p.y = -20; p.x = rnd(0, MAP_W); }
      const x = p.x + Math.sin(t * 0.4 + p.ph) * p.sway;
      ctx.save();
      ctx.translate(x, p.y);
      ctx.rotate(Math.sin(p.rot) * 0.6);
      ctx.scale(Math.cos(t * 0.7 + p.ph), 1);
      ctx.fillStyle = rgba(C.paper, 0.72);
      ctx.fillRect(-7, -9, 14, 18);
      ctx.fillStyle = rgba([150, 140, 120], 0.5);
      ctx.fillRect(-4, -5, 8, 1.5);
      ctx.fillRect(-4, -1, 8, 1.5);
      ctx.fillRect(-4, 3, 6, 1.5);
      ctx.restore();
    }
  };
}

/* ───────── 4구역 · 1UP 랜드 (틸트) ───────── */
function makeZone4(): AmbientDraw {
  const boss = makeGlitchBits(22, () => [rnd(470, 690), rnd(120, 440)]);
  const sparkles = Array.from({ length: 22 }, () => ({ x: rnd(0, MAP_W), y: rnd(0, 620), p: rnd(0, TAU), sp: rnd(0.5, 1.1) }));
  const bubbles = Array.from({ length: 9 }, () => ({ x: rnd(0, MAP_W), y: rnd(300, MAP_H), v: rnd(14, 26), r: rnd(7, 15), ph: rnd(0, TAU) }));
  const hearts = Array.from({ length: 6 }, () => ({ x: rnd(0, MAP_W), y: rnd(100, 1000), v: rnd(8, 14), ph: rnd(0, TAU) }));
  const notes = Array.from({ length: 6 }, (_, i) => ({ life: i * 0.9, max: rnd(4, 5.5), x0: rnd(780, 1000), c: [C.pink, C.cyan, C.coin, C.violet][i % 4]! }));
  let shoot: { x: number; y: number; age: number } | null = null;
  let nextShoot = 2.5;
  const falls = Array.from({ length: 26 }, () => ({ x: rnd(284, 340), y: rnd(1320, 1500), l: rnd(14, 34), v: rnd(140, 220) }));
  const pathDots: Pt[] = [[455, 1995], [490, 1960], [560, 1925], [610, 1880], [610, 1830], [560, 1790], [470, 1760], [405, 1715], [410, 1660], [470, 1625], [540, 1605], [600, 1590], [660, 1520], [690, 1470], [640, 1430], [570, 1405], [520, 1375], [520, 1330], [560, 1300], [600, 1260], [650, 1235], [700, 1215], [735, 1190]];
  const cabinets = [[123, 1865], [183, 1822], [246, 1803], [323, 1908], [385, 1895], [1030, 1820], [1080, 1838], [826, 1905], [885, 1925]] as const;
  const glints = [[300, 1170], [345, 1222], [880, 1155], [990, 1400], [168, 1440], [460, 1545], [632, 1540], [588, 1565], [938, 1320], [208, 1300]] as const;
  const PAC = [C.pink, C.cyan, C.coin, C.tilt] as const;

  const pixelStar = (x: number, y: number, s: number, c: RGB, a: number) => {
    ctx0!.fillStyle = rgba(c, a);
    ctx0!.fillRect(x - s / 2, y - s * 1.5, s, s * 3);
    ctx0!.fillRect(x - s * 1.5, y - s / 2, s * 3, s);
  };
  let ctx0: CanvasRenderingContext2D | null = null;

  return (ctx, t, dt) => {
    ctx0 = ctx;
    ctx.globalCompositeOperation = 'screen';
    // 하늘 반짝이 (픽셀 십자)
    for (const s of sparkles) {
      const a = Math.max(0, Math.sin(t * s.sp + s.p)) ** 4;
      if (a > 0.04) {
        pixelStar(s.x, s.y, 3, C.white, a * 0.85);
        glow(ctx, s.x, s.y, 10, C.pink, a * 0.35);
      }
    }
    // 별똥별 (몇 초에 한 번, 분홍 꼬리)
    nextShoot -= dt;
    if (!shoot && nextShoot <= 0) shoot = { x: rnd(150, 1000), y: rnd(60, 260), age: 0 };
    if (shoot) {
      shoot.age += dt;
      const k = shoot.age / 1.1;
      const hx = shoot.x - k * 260, hy = shoot.y + k * 110;
      const a = Math.sin(Math.min(1, k) * Math.PI);
      ctx.strokeStyle = rgba(C.pink, 0.6 * a);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      polyline(ctx, [[hx, hy], [hx + 90, hy - 38]]);
      glow(ctx, hx, hy, 14, C.white, 0.9 * a);
      if (k >= 1) { shoot = null; nextShoot = rnd(4, 7.5); }
    }
    // 보스 오락기: 화면 붉은 눈 맥박 + 균열 붉은 빛
    const eye = 0.5 + 0.5 * Math.sin((t * TAU) / 2.8);
    glow(ctx, 548, 198, 26, C.red, 0.35 + 0.35 * eye);
    glow(ctx, 600, 198, 26, C.red, 0.35 + 0.35 * eye);
    glow(ctx, 575, 230, 90, C.red, 0.1 + 0.08 * eye);
    for (const [x, y, p] of [[455, 470, 0], [560, 460, 1.1], [680, 470, 2.2], [760, 545, 3.1], [320, 470, 4.2], [520, 520, 5]] as const) {
      glow(ctx, x, y, 36, C.red, 0.12 + 0.12 * Math.max(0, Math.sin(t * 0.9 + p)));
    }
    // 하이스코어 별: 빛살 회전 + 반짝
    ctx.save();
    ctx.translate(900, 478);
    ctx.rotate(t * 0.25);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      const g = ctx.createLinearGradient(0, 0, 0, -120);
      g.addColorStop(0, rgba(C.coin, 0.22));
      g.addColorStop(1, rgba(C.coin, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.lineTo(0, -120);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    glow(ctx, 900, 478, 80, C.coin, 0.25 + 0.1 * Math.sin(t * 1.6));
    // 무지개 계단 반짝 (아래에서 위로 한 칸씩)
    for (let i = 0; i < 7; i++) {
      const a = Math.max(0, Math.sin(t * 1.2 - i * 0.45)) ** 3;
      glow(ctx, 830 + i * 14, 830 - i * 26, 22, C.white, a * 0.35);
    }
    // 미로: 네온 숨쉬기 + 도트가 차례로 켜짐
    glow(ctx, 640, 1000, 330, C.cyan, 0.06 + 0.04 * Math.sin(t * 0.8), 0.45);
    for (let i = 0; i < 14; i++) {
      const x = 420 + ((i * 47) % 560), y = 930 + ((i * 73) % 170);
      const on = (t * 2 - i * 0.35) % 4 < 2.2;
      if (on) glow(ctx, x, y, 8, C.coin, 0.55);
    }
    // 동전 폭포
    ctx.save();
    clipPoly(ctx, [[280, 1310], [350, 1310], [350, 1505], [270, 1505]]);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    for (const f of falls) {
      f.y += f.v * dt;
      if (f.y > 1510) { f.y = 1300 - f.l; f.x = rnd(284, 340); }
      ctx.strokeStyle = rgba(C.white, 0.35);
      polyline(ctx, [[f.x, f.y], [f.x, f.y + f.l]]);
    }
    ctx.restore();
    glow(ctx, 310, 1510, 70, C.coin, 0.28 + 0.08 * wob(t, 3), 0.45);
    // 동전 번쩍 (가끔 하나씩)
    glints.forEach(([x, y], i) => {
      const a = Math.max(0, Math.sin(t * 0.9 + i * 2.1)) ** 16;
      if (a > 0.03) pixelStar(x, y, 3, C.white, a);
    });
    // 길 위 금빛 점: 오락실 → 위쪽으로 차례로 흐르는 불빛
    pathDots.forEach(([x, y], i) => {
      const k = ((t * 6 - i) % pathDots.length + pathDots.length) % pathDots.length;
      const a = k < 3 ? 1 - k / 3 : 0;
      if (a > 0) glow(ctx, x, y, 14, C.coin, 0.6 * a);
    });
    // 오락실 1UP: 네온 아치 색 순환 + 입구 빛
    const arch = PAC[Math.floor(t / 1.6) % PAC.length]!;
    glow(ctx, 790, 1605, 110, arch, 0.18 + 0.06 * Math.sin(t * 2), 0.7);
    glow(ctx, 770, 1790, 70, C.tilt, 0.24 + 0.08 * Math.sin(t * 1.3), 0.6);
    // 오락기 화면 깜빡
    cabinets.forEach(([x, y], i) => {
      const c = PAC[i % PAC.length]!;
      const flick = (t * 0.7 + i * 0.53) % 3 < 0.08 ? 0.1 : 1;
      glow(ctx, x, y, 20, c, (0.3 + 0.1 * Math.sin(t * 2.4 + i)) * flick);
    });

    ctx.globalCompositeOperation = 'source-over';
    // 보스 균열에서 흘러나오는 글리치 블록
    boss.tick(ctx, dt);
    // 비눗방울 (위로 천천히)
    ctx.lineWidth = 2;
    for (const b of bubbles) {
      b.y -= b.v * dt;
      if (b.y < -20) { b.y = MAP_H + 20; b.x = rnd(0, MAP_W); }
      const x = b.x + Math.sin(t * 0.6 + b.ph) * 12;
      ctx.strokeStyle = rgba(C.white, 0.55);
      ctx.beginPath();
      ctx.arc(x, b.y, b.r, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = rgba(C.white, 0.6);
      ctx.fillRect(x - b.r * 0.45, b.y - b.r * 0.55, 3, 3);
    }
    // 픽셀 하트
    for (const h of hearts) {
      h.y -= h.v * dt;
      if (h.y < -10) { h.y = 1100; h.x = rnd(0, MAP_W); }
      const x = Math.round(h.x + Math.sin(t * 0.7 + h.ph) * 10), y = Math.round(h.y);
      ctx.fillStyle = rgba(C.pink, 0.55 + 0.2 * Math.sin(t * 2 + h.ph));
      ctx.fillRect(x - 6, y - 3, 4, 4); ctx.fillRect(x + 2, y - 3, 4, 4);
      ctx.fillRect(x - 6, y + 1, 12, 3); ctx.fillRect(x - 3, y + 4, 6, 3);
    }
    // 음표 (타워 옆에서 떠오름)
    for (const n of notes) {
      n.life += dt;
      if (n.life > n.max) { n.life = 0; n.max = rnd(4, 5.5); n.x0 = rnd(780, 1000); }
      const k = n.life / n.max;
      const a = Math.min(1, k * 4) * (1 - k);
      const x = Math.round(n.x0 + Math.sin(n.life * 1.4) * 14), y = Math.round(760 - k * 260);
      ctx.fillStyle = rgba(n.c, 0.85 * a);
      ctx.fillRect(x, y, 7, 6);
      ctx.fillRect(x + 5, y - 16, 2, 18);
      ctx.fillRect(x + 7, y - 16, 5, 3);
    }
  };
}

const FACTORIES: Record<string, () => AmbientDraw> = {
  zone_1: makeZone1,
  zone_2: makeZone2,
  zone_3: makeZone3,
  zone_4: makeZone4,
};

/** 존 ID에 맞는 앰비언트 그리기 함수. 없는 존이면 null(정지 이미지만). */
export function createMapAmbient(zoneId: string): AmbientDraw | null {
  const f = FACTORIES[zoneId];
  return f ? f() : null;
}
