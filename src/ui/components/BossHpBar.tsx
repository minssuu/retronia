import type { BossHudSnapshot } from '@/shared/game-interface';

/** 전투 화면 위쪽 보스 체력 바 — 이름 · 페이즈 · 남은 체력 · 페이즈 눈금 · 그로기 표시 */
export function BossHpBar({ boss }: { boss: BossHudSnapshot }) {
  const ratio = boss.hpMax > 0 ? Math.max(0, Math.min(1, boss.hp / boss.hpMax)) : 0;
  const pct = Math.ceil(ratio * 100);
  return (
    <div
      className={`rt-boss-bar ${boss.groggy ? 'rt-boss-bar--groggy' : ''} ${
        boss.phase > 1 ? 'rt-boss-bar--rage' : ''
      }`.trim()}
      role="group"
      aria-label={`보스 ${boss.name} 체력 ${pct}%, 페이즈 ${boss.phase}/${boss.phaseCount}`}
      data-testid="boss-hp-bar"
    >
      <div className="rt-boss-bar__head">
        <span className="rt-boss-bar__name">{boss.name}</span>
        <span className="rt-boss-bar__phase" aria-hidden="true">
          {Array.from({ length: boss.phaseCount }, (_, i) => (
            <i key={i} className={i < boss.phase ? 'is-on' : undefined} />
          ))}
          <b>PHASE {boss.phase}</b>
        </span>
        {boss.groggy ? <span className="rt-boss-bar__groggy">GROGGY</span> : null}
        <span className="rt-boss-bar__pct">{pct}%</span>
      </div>
      <div className="rt-boss-bar__track" aria-hidden="true">
        <div className="rt-boss-bar__lag" style={{ width: `${ratio * 100}%` }} />
        <div className="rt-boss-bar__fill" style={{ width: `${ratio * 100}%` }} />
        {boss.phaseAt.map((at) => (
          <span key={at} className="rt-boss-bar__tick" style={{ left: `${at * 100}%` }} />
        ))}
      </div>
    </div>
  );
}
