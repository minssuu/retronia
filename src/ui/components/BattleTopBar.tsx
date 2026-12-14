import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AvatarLoadout, StatusEffect } from '@/shared/game-interface';
import { getAppearanceFaceUrl } from '@/services';
import { Button } from './Button';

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
      <span className="rt-status-icon__ring" aria-hidden="true" />
      {!imgFailed ? (
        <img
          src={iconUrl}
          alt=""
          width={16}
          height={16}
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
  onPauseClick,
}: BattleTopBarProps) {
  const portraitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasPortraitDrawer = typeof drawAvatarPortraitFn === 'function';
  const [customFaceLoaded, setCustomFaceLoaded] = useState(false);
  const faceUrl = getAppearanceFaceUrl(avatar.appearanceId);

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

  return (
    <header className="rt-battle-topbar" aria-label="전투 상단 상태 바">
      <div className="rt-battle-topbar__left">
        <div
          className="rt-battle-portrait rt-glass"
          data-testid="lucid-portrait"
          data-portrait-mode={customFaceLoaded ? 'face' : hasPortraitDrawer ? 'canvas' : 'silhouette'}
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
              width="30"
              height="30"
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

        <div className="rt-battle-identity rt-glass">
          <div className="rt-battle-identity__name-row">
            <strong className="rt-battle-identity__name">루시드</strong>
            <span className="rt-pix rt-battle-identity__stage">{stageLabel}</span>
          </div>
          {visibleEffects.length > 0 && (
            <div className="rt-battle-status-row" aria-label="상태 효과">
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
      </div>

      <div className="rt-battle-topbar__right">
        <span
          className="rt-battle-currency rt-glass rt-mono"
          data-testid="battle-currency-gained"
          aria-label={`획득 재화 ${currencyGained}`}
        >
          <span className="rt-battle-currency__coin" aria-hidden="true" />
          {currencyGained}
        </span>

        <Button
          variant="default"
          onClick={onPauseClick}
          aria-label="일시정지"
          className="rt-battle-pause-btn rt-glass rt-press"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1.2" />
            <rect x="14" y="5" width="4" height="14" rx="1.2" />
          </svg>
        </Button>
      </div>
    </header>
  );
}
