import { useEffect, useRef } from 'react';

/** 바깥 그리드 색: 평소 남색 / 위험구역 경고·컷신 중 검정 / NULL 페이지 붉은색 */
export type PcBackdropTone = 'navy' | 'dark' | 'red';

/** 화면이 떠 있는 동안 바깥 그리드 색을 정한다. 화면을 떠나면 남색으로 돌아간다. */
export function usePcBackdropTone(tone: PcBackdropTone) {
  useEffect(() => {
    document.documentElement.dataset.pcTone = tone;
  }, [tone]);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.pcTone;
    },
    [],
  );
}

/**
 * PC 화면에서 모바일 틀 바깥 여백을 채우는 홀로그램 그리드 (인선 요청 2026-12-19).
 * 마우스를 따라 희미한 빛이 천천히 따라오고, 빛이 닿는 곳의 격자선이 살짝 밝아진다.
 * 터치 기기(정밀 포인터 없음)에서는 빛을 끄고 격자만 둔다.
 * 위험구역에서는 검정 → 붉은 그리드로 바뀐다 (인선 2026-12-23, usePcBackdropTone).
 */
export function PcBackdrop() {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    const fine =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
    if (!fine) return;

    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 2;
    let x = tx;
    let y = ty;
    let alpha = 0;
    let targetAlpha = 0;
    let raf = 0;

    const tick = () => {
      // 느리고 부드럽게 따라오기
      x += (tx - x) * 0.12;
      y += (ty - y) * 0.12;
      alpha += (targetAlpha - alpha) * 0.08;
      el.style.setProperty('--mx', `${x.toFixed(1)}px`);
      el.style.setProperty('--my', `${y.toFixed(1)}px`);
      el.style.setProperty('--glow', alpha.toFixed(3));
      const settled =
        Math.abs(tx - x) < 0.3 && Math.abs(ty - y) < 0.3 && Math.abs(targetAlpha - alpha) < 0.002;
      raf = settled ? 0 : window.requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!raf) raf = window.requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      tx = e.clientX;
      ty = e.clientY;
      targetAlpha = 1;
      kick();
    };
    const onLeave = () => {
      targetAlpha = 0;
      kick();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return (
    <div ref={ref} className="rt-pc-backdrop" aria-hidden="true" data-testid="pc-backdrop">
      <div className="rt-pc-backdrop__grid" />
      <div className="rt-pc-backdrop__lit" />
      <div className="rt-pc-backdrop__glow" />
      <div className="rt-pc-backdrop__dark" />
      <div className="rt-pc-backdrop__red">
        <div className="rt-pc-backdrop__grid" />
        <div className="rt-pc-backdrop__lit" />
        <div className="rt-pc-backdrop__glow" />
      </div>
    </div>
  );
}
