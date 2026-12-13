export const BATTLE_STAGE_RATIO = 0.58;
export const BATTLE_PAD_RATIO = 0.42;
export const MAX_GAME_DPR = 2;
export const DEFAULT_VIRTUAL_HEIGHT = 300;

export interface StageMetrics {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  backingWidth: number;
  backingHeight: number;
  virtualHeight: number;
  virtualWidth: number;
  pixelScale: number;
}

/**
 * 전투 화면 상단(58%) 게임 컨테이너의 실제 CSS 크기와 devicePixelRatio를 바탕으로
 * 캔버스 물리 픽셀(backingWidth/Height)과 논리 시야 크기를 계산합니다.
 */
export function calculateStageMetrics(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio = 1,
  virtualHeight = DEFAULT_VIRTUAL_HEIGHT,
): StageMetrics {
  const safeCssWidth = Math.max(1, Math.round(cssWidth));
  const safeCssHeight = Math.max(1, Math.round(cssHeight));
  const dpr = Math.max(1, Math.min(devicePixelRatio || 1, MAX_GAME_DPR));
  const backingWidth = Math.max(1, Math.round(safeCssWidth * dpr));
  const backingHeight = Math.max(1, Math.round(safeCssHeight * dpr));
  const safeVirtualHeight = Math.max(1, virtualHeight);
  const pixelScale = backingHeight / safeVirtualHeight;
  const virtualWidth = Number((backingWidth / pixelScale).toFixed(2));

  return {
    cssWidth: safeCssWidth,
    cssHeight: safeCssHeight,
    dpr,
    backingWidth,
    backingHeight,
    virtualHeight: safeVirtualHeight,
    virtualWidth,
    pixelScale: Number(pixelScale.toFixed(4)),
  };
}
