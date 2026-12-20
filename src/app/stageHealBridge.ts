import { HEAL_PACK_RATIO } from '@/services';
import type { BattleItemId, GameEventMap } from '@/shared/game-interface';

export const HEAL_RESPONSE_TIMEOUT_MS = 1000;

export interface HealedMessage {
  kind?: string;
  id?: string;
  item?: string;
  ok?: boolean;
  hp?: number;
}

export interface StageHealBridge {
  /** 회복팩 요청 (requestItem('healPack')과 같음) */
  requestHeal: () => void;
  requestItem: (item: BattleItemId) => void;
  handleMessage: (data: HealedMessage) => void;
  destroy: () => void;
}

const BATTLE_ITEMS: readonly BattleItemId[] = ['healPack', 'shieldChip', 'overclockAmpule'];

export function isBattleItem(item: unknown): item is BattleItemId {
  return BATTLE_ITEMS.includes(item as BattleItemId);
}

let itemSeq = 0;

/**
 * 본편 iframe 어댑터 공통 보급품 요청/응답 브리지.
 * - 회복팩: post({ kind: 'heal', ratio: 0.3, id }) → healed 응답
 * - 방어 칩·오버클럭 앰플: post({ kind: 'item', item, id }) → itemDone 응답
 * - 1초 안에 같은 id 응답이 없으면 itemUsed(ok:false)
 * 아이템마다 대기 요청은 1개씩만 둔다.
 */
export function createStageHealBridge(
  post: (data: object) => void,
  emitItemUsed: (event: GameEventMap['itemUsed']) => void,
): StageHealBridge {
  const pending = new Map<string, { item: BattleItemId; timer: ReturnType<typeof setTimeout> }>();

  const settle = (id: string, ok: boolean) => {
    const entry = pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(id);
    emitItemUsed({ item: entry.item, ok });
  };

  const requestItem = (item: BattleItemId) => {
    for (const entry of pending.values()) {
      if (entry.item === item) return;
    }
    itemSeq += 1;
    const id = `${item === 'healPack' ? 'heal' : item}_${Date.now()}_${itemSeq}`;
    const timer = setTimeout(() => settle(id, false), HEAL_RESPONSE_TIMEOUT_MS);
    pending.set(id, { item, timer });
    if (item === 'healPack') post({ kind: 'heal', ratio: HEAL_PACK_RATIO, id });
    else post({ kind: 'item', item, id });
  };

  return {
    requestHeal: () => requestItem('healPack'),
    requestItem,
    handleMessage(data) {
      if (typeof data.id !== 'string') return;
      settle(data.id, Boolean(data.ok));
    },
    destroy() {
      for (const entry of pending.values()) clearTimeout(entry.timer);
      pending.clear();
    },
  };
}
