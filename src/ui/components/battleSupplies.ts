/** 전투 보급품 버튼(방어 칩·오버클럭 앰플) 공용 정의. 회복팩은 기존 전용 버튼을 쓴다. */
export type SupplyItemId = 'shieldChip' | 'overclockAmpule';

export interface BattleSupplyDef {
  id: SupplyItemId;
  label: string;
  /** PC 키 */
  key: 'R' | 'T';
  color: string;
  iconFile: string;
}

export interface BattleSupplyState extends BattleSupplyDef {
  /** 이번 판 남은 사용 수: min(보유, 전투당 제한 - 사용 수) */
  availableUses: number;
  /** 효과 남은 시간(ms, 방어 칩). 0이면 꺼짐 */
  activeRemainingMs: number;
  activeTotalMs: number;
  /** 전투 응답 대기 중 */
  pending: boolean;
}

export const SUPPLY_ITEMS: readonly BattleSupplyDef[] = [
  { id: 'shieldChip', label: '방어', key: 'R', color: '#2ee6ff', iconFile: 'shieldChip.png' },
  { id: 'overclockAmpule', label: 'SP', key: 'T', color: '#ffd23f', iconFile: 'overclockAmpule.png' },
];

export function isSupplyDisabled(state: BattleSupplyState, paused: boolean): boolean {
  return paused || state.pending || state.availableUses <= 0 || state.activeRemainingMs > 0;
}
