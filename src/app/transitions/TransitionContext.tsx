import { createContext, useContext } from 'react';

export interface ScreenReadyContextValue {
  /** 현재 마운트된 화면이 렌더링 준비를 마쳤음을 전환 레이어에 알립니다. */
  markReady: () => void;
  /** 선택적 로딩 진행률 보고 (0 ~ 1) */
  setProgress: (ratio: number) => void;
  /** 화면 전환 연출이 진행 중인지 여부 */
  isTransitioning: boolean;
  /** 셔터/전환이 완전히 열려 게임을 시작해도 되는지 여부 (직접 진입 시 항상 true) */
  shutterOpen: boolean;
}

const DEFAULT_CONTEXT: ScreenReadyContextValue = {
  markReady: () => {},
  setProgress: () => {},
  isTransitioning: false,
  shutterOpen: true,
};

export const ScreenReadyContext = createContext<ScreenReadyContextValue>(DEFAULT_CONTEXT);

export function useScreenReady(): ScreenReadyContextValue {
  return useContext(ScreenReadyContext);
}
