import { createContext } from 'react';
import { getLucidBody } from '@/services';

/** 스테이지 주소에 붙이는 루시드 외형. 여자(기본)는 붙이지 않는다. */
export function lucidQs(appearanceId: string | null | undefined): string {
  return getLucidBody(appearanceId) === 'm' ? '&lucid=m' : '';
}

export type SelectAppearance = (appearanceId: string) => void | Promise<void>;

/** 설정 시트는 여러 화면에서 열리므로 외형 저장 함수는 컨텍스트로 내려 준다. */
export const SelectAppearanceContext = createContext<SelectAppearance>(() => {});
