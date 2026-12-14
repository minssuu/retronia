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
      <div className="rt-step rt-glass rt-minimap__bar">
        <span className="rt-arcade rt-minimap__tag">MAP</span>
        <div className="rt-minimap__track">
          <div className="rt-minimap__ground" aria-hidden="true" />

          <div
            className="rt-minimap__viewport"
            style={{ left: `${viewLeft}%`, width: `${viewWidth}%` }}
            data-testid="minimap-viewport"
            aria-hidden="true"
          />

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
                />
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

          {minimap.enemies.map((ex, idx) => (
            <span
              key={`enemy-${idx}`}
              className="rt-minimap__dot rt-minimap__dot--enemy"
              style={{ left: `${toPercent(ex, len)}%` }}
              data-testid="minimap-enemy"
              aria-hidden="true"
            />
          ))}

          {companionPct !== null && (
            <span
              className="rt-minimap__dot rt-minimap__dot--companion"
              style={{ left: `${companionPct}%`, background: companionColor }}
              data-testid="minimap-companion"
              aria-hidden="true"
            />
          )}

          <span
            className="rt-minimap__dot rt-minimap__dot--lucid"
            style={{ left: `${lucidPct}%` }}
            data-testid="minimap-lucid"
            aria-hidden="true"
          />
        </div>
      </div>
    </section>
  );
}
