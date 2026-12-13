import { useEffect, useState } from 'react';
import { GlassPanel } from './GlassPanel';

export interface OrientationCheckInput {
  width: number;
  height: number;
  isCoarsePointer: boolean;
}

/**
 * 모바일 세로 전용 정책:
 * - 가로 방향(width > height)이면서 높이가 600px 이하(스마트폰 가로 회전 및 DevTools 844x390 검수)
 * - 또는 가로 방향이면서 터치 주 입력 기기(태블릿 가로 회전)일 때 안내 표시.
 * - 일반 데스크톱 넓은 창(예: 1280x800, 정밀 포인터)은 중앙 세로 프레임 표시를 위해 차단하지 않음.
 */
export function shouldShowOrientationGuard({
  width,
  height,
  isCoarsePointer,
}: OrientationCheckInput): boolean {
  if (width <= height) return false;
  return height <= 600 || isCoarsePointer;
}

function readCurrentOrientationBlocked(): boolean {
  if (typeof window === 'undefined') return false;
  const isCoarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(hover: none) and (pointer: coarse)').matches
      : false;

  return shouldShowOrientationGuard({
    width: window.innerWidth,
    height: window.innerHeight,
    isCoarsePointer,
  });
}

export function OrientationGuard() {
  const [blocked, setBlocked] = useState<boolean>(readCurrentOrientationBlocked);

  useEffect(() => {
    const update = () => setBlocked(readCurrentOrientationBlocked());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  if (!blocked) return null;

  return (
    <div className="rt-orientation-guard" role="alert" aria-live="assertive">
      <GlassPanel variant="elevated" hudCorners className="rt-orientation-guard__card">
        <div className="rt-orientation-guard__icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="6" y="3" width="12" height="18" rx="2.5" />
            <path d="M11 17h2" />
          </svg>
        </div>
        <h2 className="rt-orientation-guard__title">세로로 돌려 주세요</h2>
        <p className="rt-orientation-guard__desc">
          레트로니아는 모바일 세로 화면 전용으로 설계된 게임입니다.
        </p>
      </GlassPanel>
    </div>
  );
}
