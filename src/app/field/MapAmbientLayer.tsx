import { useEffect, useRef } from 'react';
import { getReducedMotionPreferred } from '../transitions';
import { MAP_W, createMapAmbient } from './mapAmbient';

interface MapAmbientLayerProps {
  zoneId: string;
}

/** 캔버스 해상도 상한 — 은은한 빛·입자라 고해상도가 필요 없고, 저사양 폰 부담을 줄인다. */
const MAX_DPR = 1.5;

/**
 * 맵 이미지 위에 깔리는 앰비언트 모션 캔버스.
 * - 동작 줄이기 설정, 캔버스 미지원 환경에서는 아무것도 그리지 않음(정지 이미지).
 * - 탭이 숨겨지거나 화면 밖이면 멈춤.
 */
export function MapAmbientLayer({ zoneId }: MapAmbientLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || getReducedMotionPreferred()) return;
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const draw = createMapAmbient(zoneId);
    if (!draw) return;

    let scale = 1;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const w = canvas.clientWidth * dpr;
      const h = canvas.clientHeight * dpr;
      if (w <= 0 || h <= 0) return;
      canvas.width = Math.round(w);
      canvas.height = Math.round(h);
      scale = w / MAP_W;
    };
    resize();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    let visible = true;
    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            visible = entries.some((e) => e.isIntersecting);
          })
        : null;
    io?.observe(canvas);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = window.requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || document.hidden || !ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw(ctx, now / 1000, dt);
      ctx.globalCompositeOperation = 'source-over';
    };
    raf = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
    };
  }, [zoneId]);

  return <canvas ref={canvasRef} className="rt-field__ambient" aria-hidden="true" data-testid="field-map-ambient" />;
}
