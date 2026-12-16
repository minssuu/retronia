import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { playUiSfx, type SfxId } from '@/app/audio';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'ghost';
export type ButtonSize = 'md' | 'lg';
export type ButtonAccent = 'cyan' | 'pink';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  accent?: ButtonAccent;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
  hapticMs?: number;
  sfx?: SfxId | 'none';
  children?: ReactNode;
}

function triggerHaptic(ms: number) {
  if (ms <= 0) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore on browsers that block or do not support vibration
  }
}

export function Button({
  variant = 'default',
  accent = 'cyan',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled = false,
  hapticMs = 6,
  sfx = 'tap',
  className = '',
  onClick,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    triggerHaptic(hapticMs);
    if (sfx !== 'none') {
      playUiSfx(sfx);
    }
    onClick?.(event);
  };

  const classes = [
    'rt-btn',
    variant !== 'ghost' ? 'rt-step' : '',
    `rt-btn--${variant}`,
    variant === 'primary' && accent === 'pink' ? 'rt-btn--primary-pink' : '',
    size === 'lg' ? 'rt-btn--lg' : '',
    fullWidth ? 'rt-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-sfx-handled="true"
      onClick={handleClick}
      {...rest}
    >
      {loading && <span className="rt-spinner" aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}
