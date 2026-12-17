import { HEAL_PACK_RATIO } from '@/services';
import type { GameEventMap } from '@/shared/game-interface';

export const HEAL_RESPONSE_TIMEOUT_MS = 1000;

export interface HealedMessage {
  kind?: string;
  id?: string;
  ok?: boolean;
  hp?: number;
}

export interface StageHealBridge {
  requestHeal: () => void;
  handleMessage: (data: HealedMessage) => void;
  destroy: () => void;
}

let healSeq = 0;

/**
 * 본편 iframe 어댑터(1-1·1-2·2-1·3-1~3-3) 공통 회복팩 요청/응답 브리지.
 * - post({ kind: 'heal', ratio: 0.3, id }) 전송 후 1초 내 일치하는 healed 응답 대기
 * - ok:true면 itemUsed(ok:true), ok:false 또는 1초 타임아웃 시 itemUsed(ok:false) 발행
 */
export function createStageHealBridge(
  post: (data: object) => void,
  emitItemUsed: (event: GameEventMap['itemUsed']) => void,
): StageHealBridge {
  let pendingId: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearPending = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingId = null;
  };

  return {
    requestHeal() {
      if (pendingId !== null) return;
      healSeq += 1;
      const id = `heal_${Date.now()}_${healSeq}`;
      pendingId = id;
      post({ kind: 'heal', ratio: HEAL_PACK_RATIO, id });
      timer = setTimeout(() => {
        if (pendingId !== id) return;
        clearPending();
        emitItemUsed({ item: 'healPack', ok: false });
      }, HEAL_RESPONSE_TIMEOUT_MS);
    },
    handleMessage(data) {
      if (pendingId === null || data.id !== pendingId) return;
      clearPending();
      emitItemUsed({ item: 'healPack', ok: Boolean(data.ok) });
    },
    destroy() {
      clearPending();
    },
  };
}
