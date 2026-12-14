import type { MinimapSnapshot } from '@/shared/game-interface';
import { COMPANION_COLORS, type CompanionId } from '@/ui/tokens';

export interface BattleMinimapProps {
  minimap?: MinimapSnapshot | null;
  activeCompanion?: CompanionId | null;
}

function toPercent(x: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(100, (x / length) * 100));
}

export function BattleMinimap({ minimap, activeCompanion = 'log' }: BattleMinimapProps) {
  if (!minimap || minimap.length <= 0) {
    return null;
  }

  const len = minimap.length;
  const viewLeft = toPercent(minimap.view.left, len);
  const viewRight = toPercent(minimap.view.right, len);
  const viewWidth = Math.max(3, viewRight - viewLeft);
  const lucidPct = toPercent(minimap.lucidX, len);
  const companionPct =
    minimap.companionX !== null ? toPercent(minimap.companionX, len) : null;
  const companionColor = activeCompanion ? COMPANION_COLORS[activeCompanion] : '#F2C14E';

  return (
    <section
      className="rt-minimap"
      aria-label="스테이지 미니맵"
      data-testid="battle-minimap"
    >
      <div className="rt-minimap__track rt-glass">
        {/* 바닥선 */}
        <div className="rt-minimap__ground" aria-hidden="true" />

        {/* 현재 화면 구간 괄호 */}
        <div
          className="rt-minimap__viewport"
          style={{ left: `${viewLeft}%`, width: `${viewWidth}%` }}
          data-testid="minimap-viewport"
          aria-hidden="true"
        />

        {/* 스테이지 마커: 웨이브(마름모), 벽(세로선, 열리면 숨김), 끝(깃발) */}
        {minimap.markers.map((marker, idx) => {
          const left = toPercent(marker.x, len);
          if (marker.kind === 'gate') {
            if (marker.cleared) return null;
            return (
              <span
                key={`gate-${idx}-${marker.x}`}
                className="rt-minimap__gate"
                style={{ left: `${left}%` }}
                data-testid="minimap-gate"
                aria-hidden="true"
              />
            );
          }
          if (marker.kind === 'goal') {
            return (
              <span
                key={`goal-${idx}-${marker.x}`}
                className="rt-minimap__goal"
                style={{ left: `${left}%` }}
                data-testid="minimap-goal"
                aria-hidden="true"
              >
                <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor">
                  <rect x="1" y="1" width="1.6" height="12" rx="0.8" />
                  <path d="M2.6 1.5L11 4.2L2.6 7V1.5z" />
                </svg>
              </span>
            );
          }
          return (
            <span
              key={`wave-${idx}-${marker.x}`}
              className={`rt-minimap__wave ${marker.cleared ? 'rt-minimap__wave--cleared' : ''}`.trim()}
              style={{ left: `${left}%` }}
              data-testid="minimap-wave"
              data-cleared={marker.cleared ? 'true' : 'false'}
              aria-hidden="true"
            />
          );
        })}

        {/* 적 점 (붉은색) */}
        {minimap.enemies.map((ex, idx) => (
          <span
            key={`enemy-${idx}`}
            className="rt-minimap__dot rt-minimap__dot--enemy"
            style={{ left: `${toPercent(ex, len)}%` }}
            data-testid="minimap-enemy"
            aria-hidden="true"
          />
        ))}

        {/* 동료 점 (금색/동료색, 작게) */}
        {companionPct !== null && (
          <span
            className="rt-minimap__dot rt-minimap__dot--companion"
            style={{ left: `${companionPct}%`, background: companionColor }}
            data-testid="minimap-companion"
            aria-hidden="true"
          />
        )}

        {/* 루시드 점 (시안) */}
        <span
          className="rt-minimap__dot rt-minimap__dot--lucid"
          style={{ left: `${lucidPct}%` }}
          data-testid="minimap-lucid"
          aria-hidden="true"
        />
      </div>
    </section>
  );
}
