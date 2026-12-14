import { useEffect, useRef } from 'react';
import type { StageResult } from '@/shared/game-interface';
import type { ApplyStageResultOutcome, StageRewardBase } from '@/services/save';
import { DEFAULT_STAGE_ID, getStageById } from '@/services';
import type { RoutePath } from '../router';

/**
 * 임시 전투 (인선 결정 2026-12-14): 새 게임 모듈 대신 이전 프로토타입 모험 게임을 그대로 띄운다.
 * public/adventure/index.html 이 parent.postMessage 로 kill / star / clear / exit 를 보낸다.
 * 끝까지 깨고 나오면(exit completed) 고른 스테이지를 클리어로 기록한다.
 */
export const PROTOTYPE_REWARD = { kill: 5, star: 2 };

export interface PrototypeBattleScreenProps {
  stageId?: string;
  onStageResult?: (result: StageResult, stageBaseRewards: StageRewardBase) => ApplyStageResultOutcome | void;
  onNavigate: (route: RoutePath) => void;
}

export function PrototypeBattleScreen({ stageId, onStageResult, onNavigate }: PrototypeBattleScreenProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stage = getStageById(stageId) ?? getStageById(DEFAULT_STAGE_ID)!;
  const run = useRef({ kills: 0, stars: 0, startedAt: Date.now(), done: false });
  const resultRef = useRef(onStageResult);
  resultRef.current = onStageResult;
  const navRef = useRef(onNavigate);
  navRef.current = onNavigate;

  useEffect(() => {
    run.current = { kills: 0, stars: 0, startedAt: Date.now(), done: false };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      const d = e.data as { source?: string; kind?: string; completed?: boolean } | null;
      if (!d || d.source !== 'retronia-adventure' || run.current.done) return;
      if (d.kind === 'kill') run.current.kills += 1;
      else if (d.kind === 'star') run.current.stars += 1;
      else if (d.kind === 'exit') {
        run.current.done = true;
        if (d.completed) {
          const base = stage.rewards;
          const extra = run.current.kills * PROTOTYPE_REWARD.kill + run.current.stars * PROTOTYPE_REWARD.star;
          resultRef.current?.(
            {
              resultId: `proto_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              stageId: stage.stageId,
              outcome: 'clear',
              elapsedMs: Date.now() - run.current.startedAt,
              rewards: { currency: base.currency + extra, ap: base.ap, affection: base.affection ?? {}, itemIds: base.itemIds ?? [] },
              seenEventIds: [],
              joinedCompanions: stage.joinedCompanions,
            },
            base,
          );
        }
        navRef.current('/story');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [stage]);

  return (
    <div className="rt-proto-battle" style={{ position: 'fixed', inset: 0, background: '#000', zIndex: 5 }}>
      <iframe
        ref={frameRef}
        title={`${stage.shortLabel} 전투 (프로토타입)`}
        src={`${import.meta.env.BASE_URL}adventure/index.html`}
        allow="autoplay; fullscreen"
        style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
        onLoad={() => {
          try {
            frameRef.current?.contentWindow?.focus();
          } catch {
            /* 다른 출처면 무시 */
          }
        }}
      />
    </div>
  );
}
