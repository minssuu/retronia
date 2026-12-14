import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { HintEvent, InputCommand } from '@/shared/game-interface';
import { COMPANION_COLORS, COMPANION_NAMES, TOKENS, type CompanionId } from '@/ui/tokens';
import { isPointInsideRect } from './battlePadInput';

export interface BattleGaugeStripProps {
  hp: number;
  hpMax: number;
  spValue: number;
  spMax: number;
  ultimateReady: boolean;
  ultimateDisabled?: boolean;
  activeCompanion: CompanionId | null;
  activeHint?: HintEvent | null;
  paused?: boolean;
  onInput?: (command: InputCommand) => void;
}

export function BattleGaugeStrip({
  hp,
  hpMax,
  spValue,
  spMax,
  ultimateReady,
  ultimateDisabled = false,
  activeCompanion,
  activeHint = null,
  paused = false,
  onInput,
}: BattleGaugeStripProps) {
  const safeHpMax = Math.max(1, hpMax);
  const safeSpMax = Math.max(1, spMax);
  const hpRatio = Math.max(0, Math.min(1, hp / safeHpMax));
  const spRatio = Math.max(0, Math.min(1, spValue / safeSpMax));
  const isLowHp = hpRatio <= 0.3;

  const prevSpRef = useRef(spValue);
  const [spFlash, setSpFlash] = useState(false);

  const activePointerIdRef = useRef<number | null>(null);
  const [ultimatePressed, setUltimatePressed] = useState(false);

  // SP가 차오를 때 짧게 반짝임
  useEffect(() => {
    if (spValue > prevSpRef.current) {
      setSpFlash(true);
      const timer = window.setTimeout(() => setSpFlash(false), 260);
      prevSpRef.current = spValue;
      return () => window.clearTimeout(timer);
    }
    prevSpRef.current = spValue;
  }, [spValue]);

  // 정지 또는 필살기 사라짐 시 포인터 상태 초기화
  useEffect(() => {
    if ((!paused && ultimateReady && !ultimateDisabled) || activePointerIdRef.current === null) {
      return;
    }
    activePointerIdRef.current = null;
    setUltimatePressed(false);
    onInput?.({ kind: 'button', button: 'ultimate', phase: 'cancel' });
  }, [paused, ultimateReady, ultimateDisabled, onInput]);

  const handleUltimateDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (paused || ultimateDisabled || !ultimateReady) return;
    event.preventDefault();
    if (activePointerIdRef.current !== null) return;
    activePointerIdRef.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // ignore in jsdom
    }
    setUltimatePressed(true);
    onInput?.({ kind: 'button', button: 'ultimate', phase: 'press' });
  };

  const handleUltimateMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!isPointInsideRect(event.clientX, event.clientY, rect)) {
      activePointerIdRef.current = null;
      try {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      } catch {
        // ignore
      }
      setUltimatePressed(false);
      onInput?.({ kind: 'button', button: 'ultimate', phase: 'cancel' });
    }
  };

  const handleUltimateEnd =
    (phase: 'release' | 'cancel') => (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (activePointerIdRef.current !== event.pointerId) return;
      event.preventDefault();
      activePointerIdRef.current = null;
      setUltimatePressed(false);
      onInput?.({ kind: 'button', button: 'ultimate', phase });
    };

  const companionColor = activeCompanion
    ? COMPANION_COLORS[activeCompanion]
    : TOKENS.color.textMuted;
  const companionName = activeCompanion ? COMPANION_NAMES[activeCompanion] : '없음';
  const showUltimateHint = Boolean(activeHint?.show && activeHint.target === 'ultimate');

  return (
    <section className="rt-gauge-strip" aria-label="체력 및 SP 게이지">
      {ultimateReady && (
        <div className="rt-ultimate-anchor">
          {showUltimateHint && activeHint && (
            <div
              className="rt-pad-hint-banner rt-ultimate-hint-bubble"
              role="status"
              aria-live="polite"
              data-testid="battle-hint-bubble"
              data-hint-target="ultimate"
            >
              <span className="rt-pad-hint-banner__dot" aria-hidden="true" />
              <span>{activeHint.text}</span>
            </div>
          )}
          <button
            type="button"
            className={`rt-ultimate-btn rt-press ${ultimatePressed ? 'rt-ultimate-btn--pressed' : ''} ${showUltimateHint ? 'rt-pad-hint-target' : ''}`.trim()}
            disabled={ultimateDisabled}
            data-action="ultimate"
            data-hinted={showUltimateHint ? 'true' : undefined}
            aria-label="필살기 발동"
            onPointerDown={handleUltimateDown}
            onPointerMove={handleUltimateMove}
            onPointerUp={handleUltimateEnd('release')}
            onPointerCancel={handleUltimateEnd('cancel')}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6L12 2z" />
            </svg>
            <span className="rt-ultimate-btn__label">필살기</span>
          </button>
        </div>
      )}

      <div className="rt-gauge-card rt-glass">
        <div
          className="rt-gauge-companion-chip rt-glass"
          style={{ '--rt-chip-color': companionColor } as CSSProperties}
          data-testid="gauge-companion-chip"
        >
          <span className="rt-gauge-companion-chip__dot" aria-hidden="true" />
          <span className="rt-gauge-companion-chip__name">{companionName}</span>
        </div>

        <div className="rt-gauge-bars">
          <div className="rt-gauge-row">
            <span className="rt-gauge-row__label rt-pix">HP</span>
            <div
              className={`rt-gauge-track ${isLowHp ? 'rt-gauge-track--low' : ''}`.trim()}
              role="progressbar"
              aria-label="루시드 체력"
              aria-valuemin={0}
              aria-valuemax={safeHpMax}
              aria-valuenow={hp}
            >
              <i
                className="rt-gauge-fill rt-gauge-fill--hp"
                style={{ width: `${Math.round(hpRatio * 100)}%` }}
              />
            </div>
            <span className="rt-gauge-row__val rt-mono" data-testid="hud-hp-value">
              {hp}/{safeHpMax}
            </span>
          </div>

          <div className="rt-gauge-row">
            <span className="rt-gauge-row__label rt-pix">SP</span>
            <div
              className={`rt-gauge-track ${spFlash ? 'rt-gauge-track--sp-flash' : ''} ${ultimateReady ? 'rt-gauge-track--sp-ready' : ''}`.trim()}
              role="progressbar"
              aria-label="SP 게이지"
              aria-valuemin={0}
              aria-valuemax={safeSpMax}
              aria-valuenow={spValue}
            >
              <i
                className="rt-gauge-fill rt-gauge-fill--sp"
                style={{ width: `${Math.round(spRatio * 100)}%` }}
              />
            </div>
            <span className="rt-gauge-row__val rt-mono" data-testid="hud-sp-value">
              {Math.floor(spValue)}/{safeSpMax}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
