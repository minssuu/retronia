import { useState, type CSSProperties } from 'react';
import type {
  AvatarLoadout,
  StageObjectiveSnapshot,
  StatusEffect,
} from '@/shared/game-interface';
import type { CompanionId } from '@/ui/tokens';
import { StageObjectivePanel } from './StageObjectivePanel';

export type DrawAvatarPortraitFn = (
  canvas: HTMLCanvasElement,
  avatar: AvatarLoadout,
  assetBaseUrl: string,
) => void;

export interface BattleTopBarProps {
  avatar?: AvatarLoadout;
  assetBaseUrl: string;
  drawAvatarPortraitFn?: DrawAvatarPortraitFn | null;
  statusEffects?: StatusEffect[];
  currencyGained?: number;
  stageLabel?: string;
  waveLabel?: string | null;
  objective?: StageObjectiveSnapshot | null;
  activeCompanion?: CompanionId | null;
  onPauseClick: () => void;
}

const MAX_STATUS_ICONS = 6;

function StatusEffectIcon({
  effect,
  assetBaseUrl,
}: {
  effect: StatusEffect;
  assetBaseUrl: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const progress =
    effect.totalMs > 0 ? Math.max(0, Math.min(1, effect.remainingMs / effect.totalMs)) : 1;
  const normalizedBase = assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`;
  const iconUrl = `${normalizedBase}ui/status/${effect.id}.png`;

  return (
    <span
      className={`rt-status-icon rt-status-icon--${effect.kind}`}
      style={{ '--rt-status-progress': progress } as CSSProperties}
      data-testid={`status-effect-${effect.id}`}
      data-status-kind={effect.kind}
      title={`${effect.id} (${(effect.remainingMs / 1000).toFixed(1)}s)`}
      aria-label={`${effect.kind === 'buff' ? '버프' : '디버프'} ${effect.id} ${(effect.remainingMs / 1000).toFixed(1)}초 남음`}
    >
      {!imgFailed ? (
        <img
          src={iconUrl}
          alt=""
          width={14}
          height={14}
          className="rt-status-icon__img"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span
          className={`rt-status-icon__dot rt-status-icon__dot--${effect.kind}`}
          data-testid={`status-fallback-${effect.id}`}
          aria-hidden="true"
        />
      )}
      <span className="rt-status-icon__bar" aria-hidden="true">
        <i style={{ width: `${Math.round(progress * 100)}%` }} />
      </span>
    </span>
  );
}

/**
 * 모바일 전투 상단 바 (STAGE_OBJECTIVE_HUD v0.2):
 * - 왼쪽: 루시드 얼굴·이름·스테이지 번호 삭제, 스테이지 목표 칸이 왼쪽 전체 사용
 * - 오른쪽: COIN + 일시정지 버튼 유지
 */
export function BattleTopBar({
  assetBaseUrl,
  statusEffects = [],
  currencyGained = 0,
  waveLabel = null,
  objective = null,
  onPauseClick,
}: BattleTopBarProps) {
  const visibleEffects = statusEffects
    .filter((eff) => eff.remainingMs > 0)
    .slice(0, MAX_STATUS_ICONS);

  const paddedCoins = String(Math.max(0, Math.floor(currencyGained))).padStart(6, '0');

  const resolvedObjective: StageObjectiveSnapshot | null =
    objective ??
    (waveLabel
      ? {
          id: 'fallback_wave',
          icon: 'wave',
          text: waveLabel,
          step: 1,
          steps: 1,
        }
      : null);

  return (
    <header className="rt-battle-topbar rt-battle-topbar--objective" aria-label="전투 상단 상태 바">
      <div className="rt-battle-topbar__left rt-battle-topbar__left--objective">
        {resolvedObjective ? (
          <StageObjectivePanel objective={resolvedObjective} variant="mobile" />
        ) : (
          <div className="rt-step rt-obj rt-obj--mobile rt-obj--idle" data-testid="battle-objective-card">
            <span className="rt-arcade rt-battle-sync-text">FIELD READY</span>
          </div>
        )}

        {visibleEffects.length > 0 && (
          <div className="rt-battle-status-row rt-battle-status-row--compact" aria-label="상태 효과">
            {visibleEffects.map((eff) => (
              <StatusEffectIcon
                key={`${eff.id}-${eff.kind}`}
                effect={eff}
                assetBaseUrl={assetBaseUrl}
              />
            ))}
          </div>
        )}
      </div>

      <div className="rt-battle-topbar__right">
        <div
          className="rt-battle-coin-box"
          data-testid="battle-currency-gained"
          aria-label={`획득 재화 ${currencyGained}`}
        >
          <span className="rt-arcade rt-battle-coin-box__label">COIN</span>
          <span className="rt-arcade rt-battle-coin-box__value">{paddedCoins}</span>
        </div>

        <button
          type="button"
          onClick={onPauseClick}
          aria-label="일시정지"
          className="rt-step rt-glass rt-press rt-battle-pause-btn"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 1h4v12H2zM8 1h4v12H8z" fill="#3DF2FF" />
          </svg>
        </button>
      </div>
    </header>
  );
}
