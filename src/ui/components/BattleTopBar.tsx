import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AvatarLoadout, StatusEffect } from '@/shared/game-interface';
import { DEFAULT_APPEARANCE_ID, getAppearanceFaceUrl } from '@/services';
import { COMPANION_COLORS, COMPANION_NAMES, type CompanionId } from '@/ui/tokens';

export type DrawAvatarPortraitFn = (
  canvas: HTMLCanvasElement,
  avatar: AvatarLoadout,
  assetBaseUrl: string,
) => void;

export interface BattleTopBarProps {
  avatar: AvatarLoadout;
  assetBaseUrl: string;
  drawAvatarPortraitFn?: DrawAvatarPortraitFn | null;
  statusEffects?: StatusEffect[];
  currencyGained?: number;
  stageLabel?: string;
  waveLabel?: string | null;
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

export function BattleTopBar({
  avatar,
  assetBaseUrl,
  drawAvatarPortraitFn = null,
  statusEffects = [],
  currencyGained = 0,
  stageLabel = '1-1',
  waveLabel = null,
  activeCompanion = 'log',
  onPauseClick,
}: BattleTopBarProps) {
  const portraitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasPortraitDrawer = typeof drawAvatarPortraitFn === 'function';
  const [customFaceLoaded, setCustomFaceLoaded] = useState(false);
  // 옷장 삭제(2026-12-18): 루시드 초상화는 기본 외형 고정
  const faceUrl = getAppearanceFaceUrl(DEFAULT_APPEARANCE_ID);

  useEffect(() => {
    setCustomFaceLoaded(false);
  }, [faceUrl]);

  useEffect(() => {
    const canvas = portraitCanvasRef.current;
    if (!canvas || !drawAvatarPortraitFn) return;
    try {
      drawAvatarPortraitFn(canvas, avatar, assetBaseUrl);
    } catch {
      // Fallback stays safe if canvas context is unavailable in tests
    }
  }, [drawAvatarPortraitFn, avatar, assetBaseUrl]);

  const visibleEffects = statusEffects
    .filter((eff) => eff.remainingMs > 0)
    .slice(0, MAX_STATUS_ICONS);

  const paddedCoins = String(Math.max(0, Math.floor(currencyGained))).padStart(6, '0');
  const companionName = activeCompanion ? COMPANION_NAMES[activeCompanion] : null;
  const companionColor = activeCompanion ? COMPANION_COLORS[activeCompanion] : '#7C86AD';

  return (
    <header className="rt-battle-topbar" aria-label="전투 상단 상태 바">
      <div className="rt-battle-topbar__left">
        <div className="rt-battle-portrait-drop">
          <div className="rt-step rt-holo rt-battle-portrait-holo">
            <div
              className="rt-step rt-battle-portrait"
              data-testid="lucid-portrait"
              data-portrait-mode={
                customFaceLoaded ? 'face' : hasPortraitDrawer ? 'canvas' : 'silhouette'
              }
            >
              {hasPortraitDrawer ? (
                <canvas
                  ref={portraitCanvasRef}
                  width={48}
                  height={48}
                  className="rt-battle-portrait__canvas"
                  aria-label="루시드 초상화"
                />
              ) : (
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="rt-battle-portrait__silhouette"
                  aria-label="루시드 실루엣"
                >
                  <circle cx="12" cy="8.5" r="4.2" />
                  <path d="M4.5 20c.8-4 3.6-6.2 7.5-6.2s6.7 2.2 7.5 6.2H4.5z" />
                </svg>
              )}
              <img
                src={faceUrl}
                alt="루시드 얼굴"
                className={`rt-battle-portrait__face ${customFaceLoaded ? 'rt-battle-portrait__face--ready' : ''}`.trim()}
                onLoad={() => setCustomFaceLoaded(true)}
                onError={() => setCustomFaceLoaded(false)}
              />
            </div>
          </div>
        </div>

        <div className="rt-battle-identity">
          <div className="rt-battle-identity__name-row">
            <strong className="rt-battle-identity__name rt-glitch-text">루시드</strong>
            <span className="rt-holo rt-arcade rt-battle-identity__stage">{stageLabel}</span>
            {companionName && (
              <span
                className="rt-battle-companion-tag"
                style={{ '--rt-chip-color': companionColor } as CSSProperties}
                data-testid="gauge-companion-chip"
              >
                <span className="rt-battle-companion-tag__dot" aria-hidden="true" />
                {companionName}
              </span>
            )}
          </div>
          <div className="rt-battle-status-line">
            {waveLabel ? (
              <span className="rt-arcade rt-battle-sync-text" data-testid="battle-wave-label">
                {waveLabel}
              </span>
            ) : visibleEffects.length > 0 ? (
              <div className="rt-battle-status-row" aria-label="상태 효과">
                {visibleEffects.map((eff) => (
                  <StatusEffectIcon
                    key={`${eff.id}-${eff.kind}`}
                    effect={eff}
                    assetBaseUrl={assetBaseUrl}
                  />
                ))}
              </div>
            ) : (
              <span className="rt-arcade rt-battle-sync-text">SYNC 98% · FIELD</span>
            )}
          </div>
        </div>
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
