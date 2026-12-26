import type { WeddingScene } from './weddingScenes';
import type { WeddingFrame, WeddingPetal } from './weddingTimeline';

/** 꽃잎 한 장을 미리 그려 둔 작은 그림 */
export interface WeddingPetalSprite {
  canvas: HTMLCanvasElement;
  half: number;
}

const BLUR_RATIO = { far: 0.1, mid: 0, near: 0.06 } as const;

function tracePetal(ctx: CanvasRenderingContext2D, r: number, variant: number, leaf: boolean) {
  ctx.beginPath();
  if (leaf) {
    const l = r * 0.92;
    ctx.moveTo(0, -l * 1.15);
    ctx.bezierCurveTo(l * 0.62, -l * 0.42, l * 0.56, l * 0.48, 0, l * 1.05);
    ctx.bezierCurveTo(-l * 0.56, l * 0.48, -l * 0.62, -l * 0.42, 0, -l * 1.15);
  } else if (variant === 0) {
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(r * 0.92, -r * 0.65, r * 0.88, r * 0.52, 0, r * 0.92);
    ctx.bezierCurveTo(-r * 0.72, r * 0.56, -r * 0.78, -r * 0.55, 0, -r);
  } else if (variant === 1) {
    ctx.moveTo(-r * 0.12, -r * 0.98);
    ctx.bezierCurveTo(r * 0.96, -r * 0.42, r * 0.72, r * 0.76, -r * 0.08, r * 0.96);
    ctx.bezierCurveTo(-r * 0.85, r * 0.46, -r * 0.68, -r * 0.58, -r * 0.12, -r * 0.98);
  } else {
    ctx.moveTo(0, -r * 1.05);
    ctx.bezierCurveTo(r * 0.74, -r * 0.48, r * 0.64, r * 0.62, 0, r * 0.95);
    ctx.bezierCurveTo(-r * 0.64, r * 0.62, -r * 0.74, -r * 0.48, 0, -r * 1.05);
  }
  ctx.closePath();
}

/**
 * 꽃잎 그림을 한 번만 만들어 두고 매 프레임 옮겨 그린다.
 * 흐린 꽃잎은 그림자 번짐으로 표현한다 (아이폰은 캔버스 blur 필터를 지원하지 않음).
 */
export function createPetalSprites(
  petals: readonly WeddingPetal[],
  scene: WeddingScene,
  pxPerUnit: number,
): WeddingPetalSprite[] {
  return petals.map((petal) => {
    const r = Math.max(2, petal.size * pxPerUnit);
    const blur = r * BLUR_RATIO[petal.depth];
    const half = Math.ceil(r * 1.2 + blur * 3 + 2);
    const canvas = document.createElement('canvas');
    canvas.width = half * 2;
    canvas.height = half * 2;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { canvas, half };

    const leaf = scene.leafIds.includes(petal.id) && Boolean(scene.petal.leafFill);
    const pal = scene.petal;
    const fill = leaf
      ? pal.leafFill!
      : petal.depth === 'far'
        ? pal.farFill
        : petal.depth === 'near'
          ? pal.nearFill
          : pal.midFill;

    if (blur > 0) {
      const away = half * 4;
      ctx.translate(half - away, half);
      ctx.shadowColor = fill;
      ctx.shadowBlur = blur * 2;
      ctx.shadowOffsetX = away;
      ctx.fillStyle = fill;
      tracePetal(ctx, r, petal.id % 3, leaf);
      ctx.fill();
      return { canvas, half };
    }

    ctx.translate(half, half);
    tracePetal(ctx, r, petal.id % 3, leaf);
    if (leaf) {
      ctx.fillStyle = fill;
    } else {
      const grad = ctx.createLinearGradient(-r * 0.6, -r, r * 0.6, r);
      grad.addColorStop(0, fill);
      grad.addColorStop(0.7, fill);
      grad.addColorStop(1, pal.midShadow);
      ctx.fillStyle = grad;
    }
    ctx.fill();
    ctx.lineWidth = Math.max(0.6, 1.25 * pxPerUnit);
    ctx.strokeStyle = leaf ? (pal.leafStroke ?? pal.midStroke) : pal.midStroke;
    ctx.stroke();
    return { canvas, half };
  });
}

/** 반지 위를 작고 부드럽게 한 번 스치는 빛 */
function drawGlint(ctx: CanvasRenderingContext2D, scene: WeddingScene, frame: WeddingFrame) {
  const spot = scene.glint;
  const alpha = frame.glint;
  if (!spot || alpha <= 0.002) return;
  const { scale } = frame.art;
  const r = spot.radius * scale * 0.54;

  ctx.save();
  ctx.translate(
    frame.rect.x + frame.art.x + spot.x * scale,
    frame.rect.y + frame.art.y + spot.y * scale,
  );
  ctx.rotate((spot.angleDeg * Math.PI) / 180);

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.35);
  glow.addColorStop(0, `rgba(255, 252, 238, ${alpha * 0.85})`);
  glow.addColorStop(0.35, `rgba(250, 234, 190, ${alpha * 0.34})`);
  glow.addColorStop(1, 'rgba(250, 234, 190, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
  ctx.fill();

  const ray = (len: number, thick: number, a: number) => {
    const grad = ctx.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0, 'rgba(255, 250, 232, 0)');
    grad.addColorStop(0.5, `rgba(255, 252, 240, ${a})`);
    grad.addColorStop(1, 'rgba(255, 250, 232, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, thick, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  ray(r * 1.95, r * 0.07, alpha * 0.9);
  ctx.rotate(Math.PI / 2);
  ray(r * 1.35, r * 0.058, alpha * 0.72);
  ctx.restore();
}

/** 화면 크기(px) 좌표로 꽃잎과 반지 빛을 그린다. dpr 은 캔버스 해상도 배율 */
export function drawWeddingFx(
  ctx: CanvasRenderingContext2D,
  scene: WeddingScene,
  frame: WeddingFrame,
  sprites: readonly WeddingPetalSprite[],
  dpr: number,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawGlint(ctx, scene, frame);

  for (const p of frame.petals) {
    const sprite = sprites[p.petal.id];
    if (!sprite) continue;
    const cos = Math.cos(p.rot);
    const sin = Math.sin(p.rot);
    ctx.globalAlpha = p.opacity;
    ctx.setTransform(cos, sin, -sin * p.scaleY, cos * p.scaleY, p.x * dpr, p.y * dpr);
    ctx.drawImage(sprite.canvas, -sprite.half, -sprite.half);
  }
  ctx.globalAlpha = 1;
}
