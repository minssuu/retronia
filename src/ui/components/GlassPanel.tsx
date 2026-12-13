import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export type GlassPanelVariant = 'card' | 'subtle' | 'elevated' | 'sheet' | 'pill';

export interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  variant?: GlassPanelVariant;
  hudCorners?: boolean;
  accentColor?: string;
  padding?: string | number;
  children?: ReactNode;
}

export function GlassPanel({
  variant = 'card',
  hudCorners = false,
  accentColor,
  padding,
  className = '',
  style,
  children,
  ...rest
}: GlassPanelProps) {
  const variantClass = variant === 'card' ? '' : `rt-glass--${variant}`;
  const mergedStyle: CSSProperties = {
    ...(padding !== undefined ? { padding } : {}),
    ...(accentColor ? ({ '--rt-panel-accent': accentColor } as CSSProperties) : {}),
    ...style,
  };

  return (
    <div className={`rt-glass ${variantClass} ${className}`.trim()} style={mergedStyle} {...rest}>
      {hudCorners && (
        <>
          <span className="rt-hud-corner rt-hud-corner--tl" aria-hidden="true" />
          <span className="rt-hud-corner rt-hud-corner--tr" aria-hidden="true" />
          <span className="rt-hud-corner rt-hud-corner--bl" aria-hidden="true" />
          <span className="rt-hud-corner rt-hud-corner--br" aria-hidden="true" />
        </>
      )}
      {children}
    </div>
  );
}
