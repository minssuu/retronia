import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export type GlassPanelVariant = 'card' | 'subtle' | 'elevated' | 'sheet' | 'pill';

export interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  variant?: GlassPanelVariant;
  /** 2px 흐르는 홀로그램 테두리 적용 여부 */
  holo?: boolean;
  hudCorners?: boolean;
  accentColor?: string;
  padding?: string | number;
  children?: ReactNode;
}

export function GlassPanel({
  variant = 'card',
  holo = false,
  hudCorners: _hudCorners = false,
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

  if (holo) {
    return (
      <div className="rt-holo-drop">
        <div className="rt-step rt-holo rt-holo-frame">
          <div
            className={`rt-step rt-glass rt-holo-frame__inner ${variantClass} ${className}`.trim()}
            style={mergedStyle}
            {...rest}
          >
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rt-step rt-glass ${variantClass} ${className}`.trim()}
      style={mergedStyle}
      {...rest}
    >
      {children}
    </div>
  );
}
