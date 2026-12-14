import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { HintEvent, InputCommand } from '@/shared/game-interface';
import type { CompanionId } from '@/ui/tokens';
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

const BLOCK_COUNT = 12;

export function BattleGaugeStrip({
  hp,
  hpMax,
  spValue,
  spMax,
  ultimateReady,
  ultimateDisabled = false,
  activeHint = null,
  paused = false,
  onInput,
}: BattleGaugeStripProps) {
  const safeHpMax = Math.max(1, hpMax);
  const safeSpMax = Math.max(1, spMax);
  const hpRatio = Math.max(0, Math.min(1, hp / safeHpMax));
  const spRatio = Math.max(0, Math.min(1, spValue / safeSpMax));
  const hpBlocks = Math.round(hpRatio * BLOCK_COUNT);
  const spBlocks = Math.round(spRatio * BLOCK_COUNT);
  const spPercent = Math.round(spRatio * 100);
  const isLowHp = hpRatio <= 0.3;

  const prevSpRef = useRef(spValue);
  const [spFlash, setSpFlash] = useState(false);

  const activePointerIdRef = useRef<number | null>(null);
  const [ultimatePressed, setUltimatePressed] = useState(false);

  useEffect(() => {
    if (spValue > prevSpRef.current) {
      setSpFlash(true);
      const timer = window.setTimeout(() => setSpFlash(false), 260);
      prevSpRef.current = spValue;
      return () => window.clearTimeout(timer);
    }
    prevSpRef.current = spValue;
  }, [spValue]);

  const canPressUltimate = !paused && ultimateReady && !ultimateDisabled;

  useEffect(() => {
    if (canPressUltimate || activePointerIdRef.current === null) {
      return;
    }
    activePointerIdRef.current = null;
    setUltimatePressed(false);
    onInput?.({ kind: 'button', button: 'ultimate', phase: 'cancel' });
  }, [canPressUltimate, onInput]);

  const handleUltimateDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!canPressUltimate) return;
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

  const showUltimateHint = Boolean(activeHint?.show && activeHint.target === 'ultimate');
  const paddedHp = String(Math.max(0, Math.round(hp))).padStart(3, '0');
  const paddedSp = String(Math.max(0, Math.floor(spValue))).padStart(3, '0');

  return (
    <section className="rt-gauge-strip" aria-label="체력 및 SP 게이지">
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

      <div className="rt-step rt-glass rt-gauge-card">
        <div className="rt-gauge-bars">
          <div className="rt-gauge-row">
            <span className="rt-gauge-row__label rt-arcade rt-gauge-row__label--hp">HP</span>
            <div
              className={`rt-gauge-blocks ${isLowHp ? 'rt-gauge-blocks--low' : ''}`.trim()}
              role="progressbar"
              aria-label="루시드 체력"
              aria-valuemin={0}
              aria-valuemax={safeHpMax}
              aria-valuenow={hp}
            >
              {Array.from({ length: BLOCK_COUNT }, (_, i) => (
                <span
                  key={`hp-${i}`}
                  className={`rt-gauge-block ${i < hpBlocks ? 'rt-gauge-block--hp' : ''}`.trim()}
                />
              ))}
            </div>
            <span className="rt-gauge-row__val rt-arcade" data-testid="hud-hp-value">
              {paddedHp}
            </span>
          </div>

          <div className="rt-gauge-row">
            <span className="rt-gauge-row__label rt-arcade rt-gauge-row__label--sp">SP</span>
            <div
              className={`rt-gauge-blocks ${spFlash ? 'rt-gauge-blocks--sp-flash' : ''} ${ultimateReady ? 'rt-gauge-blocks--sp-ready' : ''}`.trim()}
              role="progressbar"
              aria-label="SP 게이지"
              aria-valuemin={0}
              aria-valuemax={safeSpMax}
              aria-valuenow={spValue}
            >
              {Array.from({ length: BLOCK_COUNT }, (_, i) => (
                <span
                  key={`sp-${i}`}
                  className={`rt-gauge-block ${i < spBlocks ? 'rt-gauge-block--sp' : ''}`.trim()}
                />
              ))}
            </div>
            <span className="rt-gauge-row__val rt-arcade" data-testid="hud-sp-value">
              {paddedSp}
            </span>
          </div>
        </div>

        <button
          type="button"
          className={`rt-step rt-press rt-ultimate-btn ${ultimateReady ? 'rt-ultimate-btn--ready' : ''} ${ultimatePressed ? 'rt-ultimate-btn--pressed' : ''} ${showUltimateHint ? 'rt-pad-hint-target' : ''}`.trim()}
          disabled={!ultimateReady || ultimateDisabled}
          data-action="ultimate"
          data-ready={ultimateReady ? 'true' : 'false'}
          data-hinted={showUltimateHint ? 'true' : undefined}
          aria-label="필살기 발동"
          onPointerDown={handleUltimateDown}
          onPointerMove={handleUltimateMove}
          onPointerUp={handleUltimateEnd('release')}
          onPointerCancel={handleUltimateEnd('cancel')}
        >
          <span className="rt-arcade rt-ultimate-btn__pct">F · {spPercent}%</span>
          <span className="rt-ultimate-btn__label">필살기</span>
        </button>
      </div>
    </section>
  );
}
