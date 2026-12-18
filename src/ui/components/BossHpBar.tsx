import { useEffect, useRef, useState } from 'react';
import type { BossHudSnapshot } from '@/shared/game-interface';

/** 루시드 HP(BattleGaugeStrip)와 같은 블록 게이지 문법: 깎인 유리 카드 · 2px 간격 블록 · 픽셀 라벨 · 세 자리 숫자 */
const BLOCK_COUNT = 20;
const HIT_FLASH_MS = 420;

export function BossHpBar({ boss }: { boss: BossHudSnapshot }) {
  const ratio = boss.hpMax > 0 ? Math.max(0, Math.min(1, boss.hp / boss.hpMax)) : 0;
  const filled = Math.ceil(ratio * BLOCK_COUNT);
  const pct = String(Math.ceil(ratio * 100)).padStart(3, '0');

  // 방금 깎인 블록은 잠깐 하얗게 남았다가 꺼진다
  const prevFilledRef = useRef(filled);
  const [lost, setLost] = useState<{ from: number; to: number } | null>(null);
  useEffect(() => {
    const prev = prevFilledRef.current;
    prevFilledRef.current = filled;
    if (filled >= prev) return;
    setLost({ from: filled, to: prev });
    const timer = window.setTimeout(() => setLost(null), HIT_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [filled]);

  // 페이즈 경계 블록(그 블록 왼쪽 끝에 눈금)
  const tickBlocks = new Set(boss.phaseAt.map((at) => Math.round(at * BLOCK_COUNT)));
  const mode = boss.groggy ? 'groggy' : boss.phase > 1 ? 'rage' : 'normal';

  return (
    <div
      className={`rt-step rt-glass rt-boss-bar rt-boss-bar--${mode}`}
      role="group"
      aria-label={`보스 ${boss.name} 체력 ${Number(pct)}%, 페이즈 ${boss.phase}/${boss.phaseCount}${boss.groggy ? ', 그로기' : ''}`}
      data-testid="boss-hp-bar"
      data-mode={mode}
    >
      <div className="rt-boss-bar__head">
        <span className="rt-arcade rt-boss-bar__tag">BOSS</span>
        <span className="rt-boss-bar__name">{boss.name}</span>
        <span className="rt-boss-bar__phase" aria-hidden="true">
          {Array.from({ length: boss.phaseCount }, (_, i) => (
            <i key={i} className={i < boss.phase ? 'is-on' : undefined} />
          ))}
        </span>
        {boss.groggy ? <span className="rt-arcade rt-boss-bar__groggy">GROGGY</span> : null}
      </div>
      <div className="rt-boss-bar__row">
        <div className="rt-gauge-blocks rt-boss-bar__blocks" aria-hidden="true">
          {Array.from({ length: BLOCK_COUNT }, (_, i) => {
            const cls = ['rt-gauge-block'];
            if (i < filled) cls.push('rt-boss-block--on');
            else if (lost && i >= lost.from && i < lost.to) cls.push('rt-boss-block--lost');
            if (tickBlocks.has(i)) cls.push('rt-boss-block--tick');
            return <span key={i} className={cls.join(' ')} />;
          })}
        </div>
        <span className="rt-arcade rt-boss-bar__val">{pct}</span>
      </div>
    </div>
  );
}
