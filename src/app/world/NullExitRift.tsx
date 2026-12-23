import { useEffect, useRef } from 'react';

/**
 * NULL 페이지 나가기 "균열 틈으로 귀환" (인선 2안 2026-12-24).
 * 검붉은 줄로 찢기고 → 가라앉고 → 균열이 벌어지며 그 틈으로 밝은 세계관 화면이 보인다.
 * 화면 자체의 어두워짐·색 돌아오기는 app.css 의 rt-null-collapse / rt-world-return 이 맡는다.
 */
export const NULL_EXIT_MS = {
  /** NULL 화면이 완전히 가려져 치워도 되는 시점 */
  swap: 800,
  /** 균열이 벌어지기 시작하는 시점 (배경음·바깥 그리드도 이때 바뀐다) */
  open: 900,
  /** 이때부터 화면을 다시 누를 수 있다 */
  interactive: 2050,
  total: 2300,
} as const;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);

interface Tear {
  y: number;
  h: number;
  seed: number;
  dir: number;
  tone: number;
}
interface Slab {
  y: number;
  h: number;
  cx: number;
  delay: number;
  scale: number;
}

function createShapes(w: number, h: number) {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const tears: Tear[] = Array.from({ length: 26 }, () => ({
    y: rnd() * h,
    h: 3 + rnd() * 26,
    seed: rnd(),
    dir: rnd() > 0.5 ? 1 : -1,
    tone: rnd(),
  }));
  const slabs: Slab[] = [];
  for (let y = 0; y < h; ) {
    const slabH = 10 + Math.floor(rnd() * 5) * 7;
    slabs.push({
      y,
      h: slabH,
      cx: w * 0.5 + (rnd() - 0.5) * w * 0.23,
      delay: rnd() * 0.34 + (Math.abs(y + slabH / 2 - h * 0.42) / h) * 0.32,
      scale: 0.92 + rnd() * 0.16,
    });
    y += slabH;
  }
  return { tears, slabs };
}

/** ctx.filter(blur)는 iOS 사파리에서 안 되므로, 작게 그린 뒤 두 배씩 늘려 부드럽게 번지게 한다 */
function createSoftPainter(w: number, h: number) {
  const make = (div: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w / div));
    canvas.height = Math.max(1, Math.ceil(h / div));
    return { canvas, ctx: canvas.getContext('2d'), div };
  };
  const levels = [16, 8, 4, 2].map(make);
  return (
    target: CanvasRenderingContext2D,
    startDiv: 16 | 8 | 4,
    comp: GlobalCompositeOperation,
    color: string,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ) => {
    let prev: HTMLCanvasElement | null = null;
    for (const { canvas, ctx, div } of levels) {
      if (div > startDiv || !ctx) continue;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (prev) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(prev, 0, 0, canvas.width, canvas.height);
      } else {
        ctx.setTransform(1 / div, 0, 0, 1 / div, 0, 0);
        ctx.fillStyle = color;
        paint(ctx);
      }
      prev = canvas;
    }
    if (!prev) return;
    target.save();
    target.globalCompositeOperation = comp;
    target.imageSmoothingEnabled = true;
    target.drawImage(prev, 0, 0, w, h);
    target.restore();
  };
}

export function NullExitRift() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = (canvas.width = canvas.clientWidth || 390);
    const h = (canvas.height = canvas.clientHeight || 844);
    const { tears, slabs } = createShapes(w, h);
    const paintSoft = createSoftPainter(w, h);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);

      // 검은 줄·붉은 줄로 찢김 (점점 거세짐)
      const tear = seg(t, 0.04, 0.8);
      if (t < 0.8) {
        const count = Math.floor(tear * tears.length);
        for (let i = 0; i < count; i++) {
          const b = tears[i]!;
          const step = Math.floor(t * 14 + b.seed * 9);
          if ((step * 7 + i * 3) % 5 >= 3) continue;
          const x = ((((step * 53 * b.dir + i * 97) % w) + w) % w) - w * 0.3;
          ctx.fillStyle =
            b.tone < 0.55
              ? `rgba(6, 0, 3, ${0.55 + 0.4 * tear})`
              : `rgba(${Math.round(150 + b.tone * 70)}, 8, 22, ${0.28 + 0.34 * tear})`;
          ctx.fillRect(x, b.y, w * (0.35 + b.seed * 0.65), b.h);
        }
      }

      // 검붉게 가라앉음 → 균열이 벌어짐
      const cover = smooth(seg(t, 0.4, 0.78));
      const open = seg(t, 0.9, 2.05);
      if (cover <= 0 || open >= 1) return;
      ctx.fillStyle = `rgba(7, 0, 4, ${cover})`;
      ctx.fillRect(0, 0, w, h);
      if (open <= 0) return;
      const paintSlabs = (grow: number) => (c: CanvasRenderingContext2D) => {
        for (const slab of slabs) {
          const o = smooth(clamp01((open * 1.55 - slab.delay) / 0.95));
          if (o <= 0) continue;
          const half = (o * w * 0.86 + grow * Math.min(1, o * 8)) * slab.scale;
          c.fillRect(slab.cx - half, slab.y - 2 - grow * 0.4, half * 2, slab.h + 4 + grow * 0.8);
        }
      };
      const glow = 0.8 * (1 - smooth(seg(t, 1.55, 2.05)));
      paintSoft(ctx, 16, 'source-over', `rgba(196, 10, 28, ${glow})`, paintSlabs(20));
      paintSoft(ctx, 8, 'destination-out', '#000', paintSlabs(0));
    };

    let raf = 0;
    let start: number | null = null;
    const frame = (now: number) => {
      start ??= now;
      const t = (now - start) / 1000;
      draw(t);
      if (t * 1000 < NULL_EXIT_MS.total) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className="rt-null-exit" aria-hidden="true" data-testid="world-null-exit-rift" />;
}
