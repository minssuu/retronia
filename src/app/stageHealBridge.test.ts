import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreateGame, GameStartOptions } from '@/shared/game-interface';
import { createStage11Game } from './stage11Game';
import { createStage12Game } from './stage12Game';
import { createStage21Game } from './stage21Game';
import { createStage31Game, createStage32Game, createStage33Game, createStage35Game } from './stage31Game';
import { HEAL_RESPONSE_TIMEOUT_MS } from './stageHealBridge';

function makeOptions(stageId: string): GameStartOptions {
  return {
    stageId,
    companions: ['log'],
    avatar: { appearanceId: 'lucid_01' },
    seenEventIds: ['__cleared_stage_1_1'],
    data: {
      stage: {
        rewards: { currency: 30, ap: 1, affection: { log: 5 }, itemIds: [] },
        joinedCompanions: [],
      },
    },
    assetBaseUrl: '/assets/game/',
  };
}

const ADAPTER_CASES: Array<{
  label: string;
  stageId: string;
  source: string;
  factory: CreateGame;
}> = [
  { label: 'stage11Game', stageId: 'stage_1_1', source: 'retronia-stage11', factory: createStage11Game },
  { label: 'stage12Game', stageId: 'stage_1_2', source: 'retronia-stage12', factory: createStage12Game },
  { label: 'stage21Game', stageId: 'stage_2_1', source: 'retronia-stage21', factory: createStage21Game },
  { label: 'stage31Game', stageId: 'stage_3_1', source: 'retronia-stage31', factory: createStage31Game },
  { label: 'stage32Game', stageId: 'stage_3_2', source: 'retronia-stage32', factory: createStage32Game },
  { label: 'stage33Game', stageId: 'stage_3_3', source: 'retronia-stage33', factory: createStage33Game },
  { label: 'stage35Game', stageId: 'stage_3_5', source: 'retronia-stage35', factory: createStage35Game },
];

describe('본편 iframe 어댑터 회복팩 브리지 (useItem -> post heal -> healed -> itemUsed)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it.each(ADAPTER_CASES)(
    '$label: useItem(healPack) 전송, ok:true/false 응답 및 1초 타임아웃을 itemUsed로 올린다',
    ({ stageId, source, factory }) => {
      vi.useFakeTimers();
      const host = document.createElement('div');
      document.body.appendChild(host);
      const game = factory(host, makeOptions(stageId));
      const iframe = host.querySelector('iframe')!;
      const sent: Array<Record<string, unknown>> = [];
      vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation((d: unknown) => {
        sent.push(d as Record<string, unknown>);
      });
      const fromGame = (data: object) =>
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { source, ...data },
            source: iframe.contentWindow,
          }),
        );

      const itemUsed = vi.fn();
      game.on('itemUsed', itemUsed);
      expect(typeof game.useItem).toBe('function');

      fromGame({ kind: 'ready' });
      game.start();

      // 1) ok: true 응답 -> itemUsed({ item: 'healPack', ok: true })
      game.useItem!('healPack');
      const healMsg1 = sent.find((m) => m.kind === 'heal');
      expect(healMsg1).toMatchObject({ source: 'retronia-host', kind: 'heal', ratio: 0.3 });
      expect(typeof healMsg1?.id).toBe('string');

      fromGame({ kind: 'healed', id: healMsg1?.id, ok: true, hp: 90 });
      expect(itemUsed).toHaveBeenCalledTimes(1);
      expect(itemUsed).toHaveBeenLastCalledWith({ item: 'healPack', ok: true });

      // 2) ok: false 응답 -> itemUsed({ item: 'healPack', ok: false })
      const before2 = sent.length;
      game.useItem!('healPack');
      const healMsg2 = sent.slice(before2).find((m) => m.kind === 'heal');
      expect(healMsg2?.id).not.toBe(healMsg1?.id);
      fromGame({ kind: 'healed', id: healMsg2?.id, ok: false, hp: 100 });
      expect(itemUsed).toHaveBeenCalledTimes(2);
      expect(itemUsed).toHaveBeenLastCalledWith({ item: 'healPack', ok: false });

      // 3) 1초 무응답 타임아웃 -> itemUsed({ item: 'healPack', ok: false })
      const before3 = sent.length;
      game.useItem!('healPack');
      const healMsg3 = sent.slice(before3).find((m) => m.kind === 'heal');
      expect(healMsg3?.id).toBeTruthy();

      vi.advanceTimersByTime(HEAL_RESPONSE_TIMEOUT_MS - 1);
      expect(itemUsed).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1);
      expect(itemUsed).toHaveBeenCalledTimes(3);
      expect(itemUsed).toHaveBeenLastCalledWith({ item: 'healPack', ok: false });

      // 늦게 도착한 healed 응답은 무시
      fromGame({ kind: 'healed', id: healMsg3?.id, ok: true, hp: 100 });
      expect(itemUsed).toHaveBeenCalledTimes(3);

      game.destroy();
    },
  );
});
