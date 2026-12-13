export type CompanionId = 'log' | 'crack' | 'cache' | 'tilt';
export type CharacterId = 'lucid' | CompanionId;

export const COMPANION_COLORS: Record<CompanionId, string> = {
  log: '#F2C14E',
  crack: '#B6F23A',
  cache: '#45E0C0',
  tilt: '#E04FF0',
} as const;

export const COMPANION_NAMES: Record<CompanionId, string> = {
  log: '로그',
  crack: '크랙',
  cache: '캐시',
  tilt: '틸트',
} as const;

export const TOKENS = {
  color: {
    bgOuter: '#03050B',
    bgDeep: '#070A14',
    bgBase: '#0B0F1A',
    bgSurface: '#12182A',
    textPrimary: '#EEF3FF',
    textSecondary: '#C9D1E0',
    textMuted: '#9AA6C4',
    textOnAccent: '#04121A',
    accentCyan: '#3DF2FF',
    accentViolet: '#8B5CFF',
    accentIndigo: '#7B74FF',
    success: '#45E0C0',
    warning: '#F2C14E',
    danger: '#FF5D7A',
    lucid: '#3DF2FF',
    companion: COMPANION_COLORS,
  },
  glass: {
    bg: 'rgba(255, 255, 255, 0.075)',
    bgElevated: 'rgba(255, 255, 255, 0.12)',
    bgSheet: 'rgba(14, 18, 34, 0.86)',
    bgInput: 'rgba(3, 6, 14, 0.48)',
    border: 'rgba(255, 255, 255, 0.16)',
    borderStrong: 'rgba(255, 255, 255, 0.28)',
    blurPx: 18,
    backdrop: 'blur(18px) saturate(140%)',
  },
  radius: {
    sm: 10,
    button: 14,
    input: 14,
    card: 24,
    sheet: 28,
    pill: 9999,
  },
  shadow: {
    glass: 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 10px 30px rgba(0, 0, 0, 0.35)',
    sheet: 'inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 -12px 40px rgba(0, 0, 0, 0.5)',
    glowCyan: '0 0 24px rgba(61, 242, 255, 0.35)',
    glowViolet: '0 0 24px rgba(139, 92, 255, 0.35)',
    glowDanger: '0 0 20px rgba(255, 93, 122, 0.32)',
  },
  font: {
    sans: '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
    mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    pixel: '"Galmuri11", "Silkscreen", "JetBrains Mono", monospace',
    display: '"Orbitron", "Pretendard Variable", sans-serif',
    size: {
      xs: 11,
      sm: 13,
      md: 15,
      base: 16,
      lg: 18,
      xl: 22,
      '2xl': 32,
    },
  },
  space: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    '2xl': 24,
    '3xl': 32,
    touchMin: 44,
  },
  motion: {
    fastMs: 160,
    normalMs: 280,
    viewMs: 360,
    typewriterMs: 35,
    springEase: 'cubic-bezier(0.2, 0.9, 0.25, 1.15)',
    pressScale: 0.96,
  },
  zIndex: {
    base: 1,
    hud: 10,
    tabBar: 20,
    backdrop: 40,
    sheet: 50,
    modal: 60,
    toast: 80,
    orientationGuard: 100,
  },
} as const;

export type DesignTokens = typeof TOKENS;
