import { useEffect, useMemo, useRef } from 'react';
import { CUTSCENE_V4_CONFIG } from './cutsceneTimeline';

export interface LucidCrackSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly startDist: number;
  readonly endDist: number;
  readonly isBranch: boolean;
}

export interface LucidGlassShard {
  readonly id: number;
  /** Local polygon vertices relative to text-box top-left */
  readonly points: readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
  /** Centroid relative to text-box top-left */
  readonly cx: number;
  readonly cy: number;
  /** Bounding size for atlas packing */
  readonly radius: number;
  /** Distance from crack impact point (px) */
  readonly distFromImpact: number;
  /** Departure time in ms (250ms ~ 500ms, center-outward stagger) */
  readonly departMs: number;
  /** Lifetime after departure (clamped so departMs + lifeMs <= totalDurationMs - 40) */
  readonly lifeMs: number;
  /** Initial outward velocity (px/s) */
  readonly vx: number;
  readonly vy: number;
  /** Gentle gravity (px/s^2) */
  readonly gravity: number;
  /** Angular velocity (rad/s) */
  readonly vRot: number;
  /** Final scale factor */
  readonly endScale: number;
  /** Subtle edge flash peak intensity */
  readonly edgeGlow: number;
}

export interface LucidSparkleDust {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly spawnMs: number;
  readonly lifeMs: number;
  readonly vx: number;
  readonly vy: number;
  readonly gravity: number;
  readonly phase: number;
  readonly warmRed: boolean;
}

export interface LucidFractureModel {
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly impactX: number;
  readonly impactY: number;
  readonly maxCrackDist: number;
  readonly cracks: readonly LucidCrackSegment[];
  readonly shards: readonly LucidGlassShard[];
  readonly dust: readonly LucidSparkleDust[];
}

export interface BuildFractureOptions {
  readonly boxWidth?: number;
  readonly boxHeight?: number;
  readonly crackDurationMs?: number;
  readonly totalDurationMs?: number;
  readonly alphaSampler?: (x: number, y: number) => boolean;
  readonly seed?: number;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fallback glyph coverage mask for 3-character Korean title ('루시드') when 2D canvas
 * pixel readback is unavailable (e.g., jsdom tests). Matches the 3-character layout.
 */
function fallbackLucidGlyphMask(x: number, y: number, w: number, h: number): boolean {
  const cy = h * 0.5;
  if (Math.abs(y - cy) > 17) return false;
  const glyphWidth = 31;
  const stride = 44;
  const startX = w * 0.5 - stride;
  for (let i = 0; i < 3; i++) {
    const gx = startX + i * stride;
    if (Math.abs(x - gx) <= glyphWidth * 0.5) {
      return true;
    }
  }
  return false;
}

/**
 * Generates deterministic crack web, 80~140 fine polygonal glass shards (2~10px, denser
 * near the impact point slightly right of center), and 16 tiny sparkle dust particles.
 */
export function buildLucidFractureModel(options: BuildFractureOptions = {}): LucidFractureModel {
  const boxWidth = options.boxWidth ?? 216;
  const boxHeight = options.boxHeight ?? 76;
  const crackDurationMs = options.crackDurationMs ?? CUTSCENE_V4_CONFIG.lucidCrackDurationMs;
  const totalDurationMs =
    options.totalDurationMs ??
    CUTSCENE_V4_CONFIG.subLucidShatterEndMs - CUTSCENE_V4_CONFIG.subLucidShatterStartMs;
  const rng = createRng(options.seed ?? 0x52455434);
  const sampler =
    options.alphaSampler ?? ((x: number, y: number) => fallbackLucidGlyphMask(x, y, boxWidth, boxHeight));

  // Impact origin: slightly right of center on '루시드'
  const impactX = boxWidth * 0.5 + 16;
  const impactY = boxHeight * 0.5 - 2;

  // 1) Crack lines radiating from impact point + branching secondary fractures
  const cracks: LucidCrackSegment[] = [];
  const primaryRayCount = 15;
  let maxCrackDist = 1;

  for (let i = 0; i < primaryRayCount; i++) {
    const baseAngle = (i / primaryRayCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const totalLen = 36 + rng() * 68;
    const segCount = 3 + Math.floor(rng() * 3);
    let px = impactX;
    let py = impactY;
    let angle = baseAngle;
    let distAcc = 0;

    for (let s = 0; s < segCount; s++) {
      const segLen = (totalLen / segCount) * (0.72 + rng() * 0.56);
      angle += (rng() - 0.5) * 0.34;
      const nx = px + Math.cos(angle) * segLen;
      const ny = py + Math.sin(angle) * segLen;
      const nextDist = distAcc + segLen;
      cracks.push({
        x1: px,
        y1: py,
        x2: nx,
        y2: ny,
        startDist: distAcc,
        endDist: nextDist,
        isBranch: false,
      });
      maxCrackDist = Math.max(maxCrackDist, nextDist);

      // Branching micro-crack off primary rays
      if (s >= 1 && rng() < 0.72) {
        const branchDir = rng() < 0.5 ? -1 : 1;
        const bAngle = angle + branchDir * (0.45 + rng() * 0.65);
        const bLen = 8 + rng() * 18;
        const bx = nx + Math.cos(bAngle) * bLen;
        const by = ny + Math.sin(bAngle) * bLen;
        cracks.push({
          x1: nx,
          y1: ny,
          x2: bx,
          y2: by,
          startDist: nextDist,
          endDist: nextDist + bLen,
          isBranch: true,
        });
        maxCrackDist = Math.max(maxCrackDist, nextDist + bLen);
      }

      px = nx;
      py = ny;
      distAcc = nextDist;
    }
  }

  // 2) Variable-density jittered triangulation (finer near impactX/impactY: 3.5~5px, outer: 7~9.5px)
  const buildShardsWithScale = (densityScale: number): LucidGlassShard[] => {
    const xs: number[] = [];
    const ys: number[] = [];

    let xCursor = 16;
    while (xCursor < boxWidth - 16) {
      xs.push(xCursor);
      const dx = Math.abs(xCursor - impactX);
      const t = Math.min(1, dx / 85);
      const step = (4.6 + t * 4.4) * densityScale;
      xCursor += step;
    }
    xs.push(boxWidth - 16);

    let yCursor = 10;
    while (yCursor < boxHeight - 10) {
      ys.push(yCursor);
      const dy = Math.abs(yCursor - impactY);
      const t = Math.min(1, dy / 30);
      const step = (4.5 + t * 3.6) * densityScale;
      yCursor += step;
    }
    ys.push(boxHeight - 10);

    const cols = xs.length;
    const rows = ys.length;
    const grid: Array<Array<[number, number]>> = [];

    for (let r = 0; r < rows; r++) {
      const rowPts: Array<[number, number]> = [];
      for (let c = 0; c < cols; c++) {
        const bx = xs[c]!;
        const by = ys[r]!;
        const cellW = c < cols - 1 ? xs[c + 1]! - bx : 6;
        const cellH = r < rows - 1 ? ys[r + 1]! - by : 6;
        const jitterX = c === 0 || c === cols - 1 ? 0 : (rng() - 0.5) * cellW * 0.56;
        const jitterY = r === 0 || r === rows - 1 ? 0 : (rng() - 0.5) * cellH * 0.56;
        rowPts.push([bx + jitterX, by + jitterY]);
      }
      grid.push(rowPts);
    }

    const rawTris: Array<
      readonly [readonly [number, number], readonly [number, number], readonly [number, number]]
    > = [];

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const p00 = grid[r]![c]!;
        const p10 = grid[r]![c + 1]!;
        const p01 = grid[r + 1]![c]!;
        const p11 = grid[r + 1]![c + 1]!;
        if (rng() < 0.5) {
          rawTris.push([p00, p10, p11], [p00, p11, p01]);
        } else {
          rawTris.push([p00, p10, p01], [p10, p11, p01]);
        }
      }
    }

    const hitTris: Array<{
      pts: readonly [readonly [number, number], readonly [number, number], readonly [number, number]];
      cx: number;
      cy: number;
      radius: number;
      dist: number;
    }> = [];

    for (const tri of rawTris) {
      const [a, b, d] = tri;
      const cx = (a[0] + b[0] + d[0]) / 3;
      const cy = (a[1] + b[1] + d[1]) / 3;

      // Sample centroid + 3 edge-inward points so thin strokes of '루시드' are reliably captured
      const hits =
        sampler(cx, cy) ||
        sampler((cx + a[0]) * 0.5, (cy + a[1]) * 0.5) ||
        sampler((cx + b[0]) * 0.5, (cy + b[1]) * 0.5) ||
        sampler((cx + d[0]) * 0.5, (cy + d[1]) * 0.5);

      if (!hits) continue;

      const rA = Math.hypot(a[0] - cx, a[1] - cy);
      const rB = Math.hypot(b[0] - cx, b[1] - cy);
      const rD = Math.hypot(d[0] - cx, d[1] - cy);
      const radius = Math.max(rA, rB, rD, 2);
      const dist = Math.hypot(cx - impactX, cy - impactY);
      hitTris.push({ pts: tri, cx, cy, radius, dist });
    }

    const maxDist = Math.max(1, ...hitTris.map((t) => t.dist));
    const maxFinishMs = Math.max(crackDurationMs + 500, totalDurationMs - 40);

    return hitTris.map((tri, id) => {
      const normDist = tri.dist / maxDist;
      // Staggered departure: center-right breaks first at 250ms, outer follows up to +240ms
      const departMs = crackDurationMs + normDist * 240 + rng() * 18;
      const availableLife = Math.max(520, maxFinishMs - departMs);
      const lifeMs = Math.min(availableLife, 820 + rng() * 260);

      const angle = Math.atan2(tri.cy - impactY, tri.cx - impactX) + (rng() - 0.5) * 0.45;
      // Gentle outward burst (stronger near impact, soft overall so shards never fly wildly off-screen)
      const popSpeed = 16 + (1 - normDist) * 26 + rng() * 16;
      const vx = Math.cos(angle) * popSpeed;
      const vy = Math.sin(angle) * popSpeed * 0.65 - (6 + rng() * 16);
      const gravity = 115 + rng() * 58;
      const vRot = (rng() < 0.5 ? -1 : 1) * (0.9 + rng() * 2.4);
      const endScale = 0.44 + rng() * 0.24;
      const edgeGlow = 0.55 + rng() * 0.45;

      return {
        id,
        points: tri.pts,
        cx: tri.cx,
        cy: tri.cy,
        radius: tri.radius,
        distFromImpact: tri.dist,
        departMs,
        lifeMs,
        vx,
        vy,
        gravity,
        vRot,
        endScale,
        edgeGlow,
      };
    });
  };

  // Auto-tune density into the 80~140 shard sweet spot
  let density = 1.0;
  let shards = buildShardsWithScale(density);
  for (let attempt = 0; attempt < 6; attempt++) {
    if (shards.length >= 86 && shards.length <= 134) break;
    if (shards.length > 134) {
      density *= Math.sqrt(shards.length / 112);
    } else if (shards.length < 86) {
      density *= Math.sqrt(Math.max(20, shards.length) / 110);
    }
    shards = buildShardsWithScale(density);
  }

  // Hard cap at 140 just in case
  if (shards.length > 140) {
    const stride = shards.length / 132;
    const trimmed: LucidGlassShard[] = [];
    for (let i = 0; i < 132; i++) {
      trimmed.push(shards[Math.min(shards.length - 1, Math.floor(i * stride))]!);
    }
    shards = trimmed;
  }

  // 3) 16 tiny sparkle dust particles (1~2px)
  const dustCount = 16;
  const dust: LucidSparkleDust[] = [];
  for (let i = 0; i < dustCount; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 4 + rng() * 56;
    const sx = Math.max(18, Math.min(boxWidth - 18, impactX + Math.cos(ang) * rad));
    const sy = Math.max(12, Math.min(boxHeight - 12, impactY + Math.sin(ang) * rad * 0.42));
    const spawnMs = crackDurationMs - 15 + rng() * 170;
    const maxDustLife = Math.max(420, totalDurationMs - 60 - spawnMs);
    const lifeMs = Math.min(maxDustLife, 680 + rng() * 340);
    const speed = 18 + rng() * 36;

    dust.push({
      x: sx,
      y: sy,
      size: rng() < 0.55 ? 1.3 : 2.0,
      spawnMs,
      lifeMs,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed * 0.55 - (8 + rng() * 14),
      gravity: 65 + rng() * 45,
      phase: rng() * Math.PI * 2,
      warmRed: rng() < 0.45,
    });
  }

  return {
    boxWidth,
    boxHeight,
    impactX,
    impactY,
    maxCrackDist,
    cracks,
    shards,
    dust,
  };
}

function drawSpacedLucidText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  letterSpacing: number,
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + letterSpacing * Math.max(0, chars.length - 1);
  let cursorX = centerX - totalWidth * 0.5;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i]!, cursorX, centerY);
    cursorX += widths[i]! + letterSpacing;
  }
}

export interface LucidShatterCanvasProps {
  text?: string;
  durationMs?: number;
  crackDurationMs?: number;
}

/**
 * '루시드' 캔버스 기반 유리 산산조각 연출 (13.0~14.6s):
 * - 0.00~0.25s: 가운데 약간 오른쪽에서 1px 흰빛 도는 붉은 금 확산
 * - 0.25~1.60s: 80~140개 보로노이/삼각형 유리 조각 + 반짝이 가루 16개 낙하·회전·흐려짐·소멸
 * - 60fps 최적화를 위해 각 조각을 시작 시 2단 아틀라스(선명 + 흐림)에 1회 구워
 *   매 프레임 ctx.clip / ctx.filter 없이 drawImage만 수행한다.
 */
export function LucidShatterCanvas({
  text = '루시드',
  durationMs = CUTSCENE_V4_CONFIG.subLucidShatterEndMs - CUTSCENE_V4_CONFIG.subLucidShatterStartMs,
  crackDurationMs = CUTSCENE_V4_CONFIG.lucidCrackDurationMs,
}: LucidShatterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Pre-build fallback model synchronously so tests & initial mount immediately expose shard count >= 80
  const fallbackModel = useMemo(
    () =>
      buildLucidFractureModel({
        crackDurationMs,
        totalDurationMs: durationMs,
      }),
    [crackDurationMs, durationMs],
  );

  const shardCountRef = useRef<number>(fallbackModel.shards.length);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const rect = container.getBoundingClientRect();
    const viewW = Math.max(240, Math.round(rect.width || 390));
    const viewH = Math.max(400, Math.round(rect.height || 844));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const boxW = 216;
    const boxH = 76;
    const boxLeft = viewW * 0.5 - boxW * 0.5;
    const boxTop = viewH * 0.48 - boxH * 0.5;

    // 1) Bake sharp text offscreen canvas (matches .rt-cs17-subtitle--lucid at t=100% of flicker)
    const textCanvas = document.createElement('canvas');
    textCanvas.width = Math.round(boxW * dpr);
    textCanvas.height = Math.round(boxH * dpr);
    const tCtx = textCanvas.getContext('2d');
    if (!tCtx) return;

    tCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tCtx.font = '800 34px "Nanum Myeongjo", Georgia, serif';
    tCtx.fillStyle = '#ffffff';
    tCtx.shadowColor = 'rgba(255, 42, 54, 0.85)';
    tCtx.shadowBlur = 14;
    drawSpacedLucidText(tCtx, text, boxW * 0.5, boxH * 0.5, 10);
    // Second crisp core pass
    tCtx.shadowColor = 'rgba(255, 224, 228, 0.72)';
    tCtx.shadowBlur = 5;
    tCtx.fillStyle = '#fff3f5';
    drawSpacedLucidText(tCtx, text, boxW * 0.5, boxH * 0.5, 10);

    // 2) Bake softly blurred text offscreen canvas ONCE (zero per-frame blur filter cost!)
    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = textCanvas.width;
    blurCanvas.height = textCanvas.height;
    const bCtx = blurCanvas.getContext('2d');
    if (bCtx) {
      bCtx.save();
      if ('filter' in bCtx) {
        bCtx.filter = `blur(${(2.4 * dpr).toFixed(1)}px)`;
      }
      bCtx.drawImage(textCanvas, 0, 0);
      bCtx.restore();
    }

    // 3) Read glyph alpha mask at 1x CSS coords for accurate shard extraction
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = boxW;
    maskCanvas.height = boxH;
    const mCtx = maskCanvas.getContext('2d');
    let alphaSampler: ((x: number, y: number) => boolean) | undefined;
    if (mCtx) {
      mCtx.font = '800 34px "Nanum Myeongjo", Georgia, serif';
      mCtx.fillStyle = '#ffffff';
      drawSpacedLucidText(mCtx, text, boxW * 0.5, boxH * 0.5, 10);
      try {
        const imgData = mCtx.getImageData(0, 0, boxW, boxH).data;
        alphaSampler = (x: number, y: number) => {
          const ix = Math.round(x);
          const iy = Math.round(y);
          if (ix < 0 || ix >= boxW || iy < 0 || iy >= boxH) return false;
          return (imgData[(iy * boxW + ix) * 4 + 3] ?? 0) > 22;
        };
      } catch {
        alphaSampler = undefined;
      }
    }

    const model = buildLucidFractureModel({
      boxWidth: boxW,
      boxHeight: boxH,
      crackDurationMs,
      totalDurationMs: durationMs,
      alphaSampler,
    });
    shardCountRef.current = model.shards.length;
    container.dataset.shardCount = String(model.shards.length);

    // 4) Pre-bake every shard onto a single 2-row sprite atlas (sharp + soft) to avoid per-frame clip()
    const cellCss = 24;
    const cellPx = Math.round(cellCss * dpr);
    const cols = 16;
    const rows = Math.ceil(model.shards.length / cols);
    const atlasSharp = document.createElement('canvas');
    atlasSharp.width = cols * cellPx;
    atlasSharp.height = Math.max(1, rows) * cellPx;
    const asCtx = atlasSharp.getContext('2d');

    const atlasSoft = document.createElement('canvas');
    atlasSoft.width = atlasSharp.width;
    atlasSoft.height = atlasSharp.height;
    const afCtx = atlasSoft.getContext('2d');

    const bakeAtlas = (target: CanvasRenderingContext2D | null, source: HTMLCanvasElement) => {
      if (!target) return;
      target.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (let i = 0; i < model.shards.length; i++) {
        const sh = model.shards[i]!;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const ox = col * cellCss + cellCss * 0.5;
        const oy = row * cellCss + cellCss * 0.5;

        target.save();
        target.beginPath();
        target.moveTo(ox + (sh.points[0][0] - sh.cx), oy + (sh.points[0][1] - sh.cy));
        target.lineTo(ox + (sh.points[1][0] - sh.cx), oy + (sh.points[1][1] - sh.cy));
        target.lineTo(ox + (sh.points[2][0] - sh.cx), oy + (sh.points[2][1] - sh.cy));
        target.closePath();
        target.clip();
        target.drawImage(source, 0, 0, source.width, source.height, ox - sh.cx, oy - sh.cy, boxW, boxH);
        target.restore();
      }
    };

    bakeAtlas(asCtx, textCanvas);
    bakeAtlas(afCtx, bCtx ? blurCanvas : textCanvas);

    // Tiny scratch buffer for crack-clipped text during 0 ~ 0.25s
    const crackBuf = document.createElement('canvas');
    crackBuf.width = textCanvas.width;
    crackBuf.height = textCanvas.height;
    const cCtx = crackBuf.getContext('2d');

    let rafId = 0;
    let startTime = performance.now();
    let prevTime = startTime;
    let slowFrameStreak = 0;
    let perfLiteMode = false;

    const renderFrame = (now: number) => {
      const dtMs = now - prevTime;
      prevTime = now;
      if (dtMs > 34) {
        slowFrameStreak += 1;
        if (slowFrameStreak >= 3) perfLiteMode = true;
      } else {
        slowFrameStreak = 0;
      }

      const elapsed = now - startTime;
      ctx!.clearRect(0, 0, viewW, viewH);

      if (elapsed >= durationMs) {
        return;
      }

      // Phase 1 (0 ~ 250ms): Intact text + 1px whitish-red glass cracks spreading from center-right
      if (elapsed < crackDurationMs) {
        const u = Math.max(0, Math.min(1, elapsed / crackDurationMs));
        const eased = 1 - Math.pow(1 - u, 3);
        const currentDist = eased * model.maxCrackDist * 1.15;

        if (cCtx) {
          cCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          cCtx.clearRect(0, 0, boxW, boxH);
          cCtx.globalCompositeOperation = 'source-over';
          cCtx.drawImage(textCanvas, 0, 0, textCanvas.width, textCanvas.height, 0, 0, boxW, boxH);

          // Draw 1px whitish-red cracks strictly inside glyph silhouette first
          cCtx.globalCompositeOperation = 'source-atop';
          cCtx.lineCap = 'round';
          for (const seg of model.cracks) {
            if (seg.startDist > currentDist) continue;
            const segSpan = Math.max(0.01, seg.endDist - seg.startDist);
            const segT = Math.min(1, (currentDist - seg.startDist) / segSpan);
            const ex = seg.x1 + (seg.x2 - seg.x1) * segT;
            const ey = seg.y1 + (seg.y2 - seg.y1) * segT;

            // Dark fracture core inside letter
            cCtx.strokeStyle = 'rgba(20, 0, 4, 0.72)';
            cCtx.lineWidth = seg.isBranch ? 0.9 : 1.3;
            cCtx.beginPath();
            cCtx.moveTo(seg.x1, seg.y1);
            cCtx.lineTo(ex, ey);
            cCtx.stroke();

            // 1px whitish-red glint along the crack
            cCtx.strokeStyle = 'rgba(255, 224, 228, 0.96)';
            cCtx.lineWidth = 1;
            cCtx.beginPath();
            cCtx.moveTo(seg.x1, seg.y1);
            cCtx.lineTo(ex, ey);
            cCtx.stroke();
          }
          ctx!.drawImage(crackBuf, 0, 0, crackBuf.width, crackBuf.height, boxLeft, boxTop, boxW, boxH);
        } else {
          ctx!.drawImage(textCanvas, 0, 0, textCanvas.width, textCanvas.height, boxLeft, boxTop, boxW, boxH);
        }

        // Subtle luminous 1px glint right over crack rays + impact point spark
        ctx!.save();
        ctx!.translate(boxLeft, boxTop);
        const glintAlpha = Math.sin(u * Math.PI) * 0.85;
        ctx!.strokeStyle = `rgba(255, 212, 218, ${(glintAlpha * 0.78).toFixed(3)})`;
        ctx!.shadowColor = 'rgba(255, 42, 54, 0.9)';
        ctx!.shadowBlur = 4;
        ctx!.lineWidth = 1;
        ctx!.beginPath();
        for (const seg of model.cracks) {
          if (seg.isBranch || seg.startDist > currentDist) continue;
          const segSpan = Math.max(0.01, seg.endDist - seg.startDist);
          const segT = Math.min(1, (currentDist - seg.startDist) / segSpan);
          ctx!.moveTo(seg.x1, seg.y1);
          ctx!.lineTo(seg.x1 + (seg.x2 - seg.x1) * segT, seg.y1 + (seg.y2 - seg.y1) * segT);
        }
        ctx!.stroke();

        // Impact micro-spark
        const sparkR = 5 + u * 6;
        const grad = ctx!.createRadialGradient(
          model.impactX,
          model.impactY,
          0,
          model.impactX,
          model.impactY,
          sparkR,
        );
        grad.addColorStop(0, `rgba(255, 245, 246, ${(glintAlpha * 0.95).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(255, 68, 82, ${(glintAlpha * 0.52).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 42, 54, 0)');
        ctx!.fillStyle = grad;
        ctx!.beginPath();
        ctx!.arc(model.impactX, model.impactY, sparkR, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.restore();

        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      // Phase 2 (250 ~ 1600ms): 80~140 shards detach center-outward, pop slightly, drift down, rotate, blur & vanish
      const totalShards = model.shards.length;

      for (let i = 0; i < totalShards; i++) {
        // Under extreme CPU throttling, keep at least 60 shards active while dropping every 3rd tail shard
        if (perfLiteMode && totalShards >= 90 && i % 3 === 2) continue;
        const sh = model.shards[i]!;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const sx = col * cellPx;
        const sy = row * cellPx;

        if (elapsed < sh.departMs) {
          // Still briefly hanging in place while crack wave reaches outer edges
          ctx!.save();
          ctx!.globalAlpha = 0.98;
          ctx!.drawImage(
            atlasSharp,
            sx,
            sy,
            cellPx,
            cellPx,
            boxLeft + sh.cx - cellCss * 0.5,
            boxTop + sh.cy - cellCss * 0.5,
            cellCss,
            cellCss,
          );
          ctx!.restore();
          continue;
        }

        const ageMs = elapsed - sh.departMs;
        if (ageMs >= sh.lifeMs) continue;

        const p = ageMs / sh.lifeMs;
        const tSec = ageMs * 0.001;
        // Exponential air damping for natural light-glass drift
        const damp = (1 - Math.exp(-1.55 * tSec)) / 1.55;
        const dx = sh.vx * damp;
        const dy = sh.vy * damp + 0.5 * sh.gravity * tSec * tSec;
        const rot = sh.vRot * tSec;
        const scale = 1 - (1 - sh.endScale) * Math.pow(p, 1.25);

        // Smooth fade out so 100% vanish cleanly before 1.6s
        const alpha = Math.pow(1 - p, 1.55);
        if (alpha <= 0.01) continue;

        // Cross-fade sharp -> soft blurred atlas sprite as shard falls (zero runtime blur filter)
        const blurMix = Math.min(1, Math.pow(p, 1.15) * 1.15);
        const px = boxLeft + sh.cx + dx;
        const py = boxTop + sh.cy + dy;

        ctx!.save();
        ctx!.translate(px, py);
        ctx!.rotate(rot);
        ctx!.scale(scale, scale);

        const sharpAlpha = alpha * (1 - blurMix);
        if (sharpAlpha > 0.01) {
          ctx!.globalAlpha = sharpAlpha;
          ctx!.drawImage(
            atlasSharp,
            sx,
            sy,
            cellPx,
            cellPx,
            -cellCss * 0.5,
            -cellCss * 0.5,
            cellCss,
            cellCss,
          );
        }

        const softAlpha = alpha * blurMix;
        if (softAlpha > 0.01) {
          ctx!.globalAlpha = softAlpha;
          ctx!.drawImage(
            atlasSoft,
            sx,
            sy,
            cellPx,
            cellPx,
            -cellCss * 0.5,
            -cellCss * 0.5,
            cellCss,
            cellCss,
          );
        }

        // Very thin red edge glow on freshly broken shard edge, fading away smoothly
        if (!perfLiteMode && p < 0.48) {
          const rimAlpha = (1 - p / 0.48) * 0.55 * sh.edgeGlow;
          ctx!.globalAlpha = rimAlpha;
          ctx!.strokeStyle = 'rgba(255, 62, 76, 0.9)';
          ctx!.lineWidth = 0.75;
          ctx!.beginPath();
          ctx!.moveTo(sh.points[0][0] - sh.cx, sh.points[0][1] - sh.cy);
          ctx!.lineTo(sh.points[1][0] - sh.cx, sh.points[1][1] - sh.cy);
          ctx!.lineTo(sh.points[2][0] - sh.cx, sh.points[2][1] - sh.cy);
          ctx!.closePath();
          ctx!.stroke();
        }

        ctx!.restore();
      }

      // Tiny sparkle dust (1~2px, 16 particles)
      if (!perfLiteMode) {
        for (const d of model.dust) {
          const ageMs = elapsed - d.spawnMs;
          if (ageMs < 0 || ageMs >= d.lifeMs) continue;
          const p = ageMs / d.lifeMs;
          const tSec = ageMs * 0.001;
          const damp = (1 - Math.exp(-1.9 * tSec)) / 1.9;
          const x = boxLeft + d.x + d.vx * damp;
          const y = boxTop + d.y + d.vy * damp + 0.5 * d.gravity * tSec * tSec;
          const twinkle = 0.55 + 0.45 * Math.sin(tSec * 18 + d.phase);
          const a = Math.pow(1 - p, 1.4) * twinkle;
          if (a <= 0.02) continue;

          ctx!.fillStyle = d.warmRed
            ? `rgba(255, 76, 88, ${(a * 0.9).toFixed(3)})`
            : `rgba(255, 232, 236, ${(a * 0.95).toFixed(3)})`;
          ctx!.fillRect(x - d.size * 0.5, y - d.size * 0.5, d.size, d.size);
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    startTime = performance.now();
    prevTime = startTime;
    rafId = requestAnimationFrame(renderFrame);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [text, durationMs, crackDurationMs]);

  return (
    <div
      ref={containerRef}
      className="rt-cs-lucid-shatter-stage"
      data-testid="world-restricted-subtitle"
      data-shatter-engine="canvas"
      data-shard-count={shardCountRef.current}
    >
      <span className="rt-cs17-sr-only">{text}</span>
      <canvas
        ref={canvasRef}
        className="rt-cs-lucid-shatter-canvas"
        data-testid="world-lucid-shatter-canvas"
        aria-hidden="true"
      />
    </div>
  );
}
