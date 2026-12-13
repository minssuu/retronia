import {
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { COMPANION_COLORS, COMPANION_NAMES, TOKENS, type CompanionId } from '@/ui/tokens';

export type BattlePadActionId =
  | 'jump'
  | 'dash'
  | 'attack'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'buff';

export type BattlePadButtonPhase = 'press' | 'release' | 'cancel';

export interface StickAxis {
  x: number;
  y: number;
}

export interface CooldownState {
  remainingMs: number;
  durationMs: number;
}

export type BattlePadCooldowns = Partial<Record<BattlePadActionId, CooldownState>>;

export interface BattlePadProps {
  companionId?: CompanionId;
  cooldowns?: BattlePadCooldowns;
  onStickChange?: (axis: StickAxis) => void;
  onAction?: (action: BattlePadActionId, phase: BattlePadButtonPhase) => void;
}

interface ActionButtonConfig {
  id: BattlePadActionId;
  label: string;
  ariaLabel: string;
  usesCompanionColor: boolean;
  supportsCooldown: boolean;
  icon: ReactNode;
}

const BUTTONS: ActionButtonConfig[] = [
  {
    id: 'attack',
    label: '공격',
    ariaLabel: '기본공격 (동료 호출)',
    usesCompanionColor: true,
    supportsCooldown: false,
    icon: (
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
        <path d="M4 18C9 17 15 12 19 4" />
        <path d="M8 19c5-1 10-5 13-11" opacity="0.55" />
      </svg>
    ),
  },
  {
    id: 'jump',
    label: '점프',
    ariaLabel: '점프',
    usesCompanionColor: false,
    supportsCooldown: false,
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M6 14l6-6 6 6" />
        <path d="M6 19l6-6 6 6" opacity="0.7" />
      </svg>
    ),
  },
  {
    id: 'dash',
    label: '대시',
    ariaLabel: '대시',
    usesCompanionColor: false,
    supportsCooldown: true,
    icon: (
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M5 6l6 6-6 6" />
        <path d="M12 6l6 6-6 6" />
      </svg>
    ),
  },
  {
    id: 'skill1',
    label: '광역',
    ariaLabel: '스킬1 광역 (동료 호출)',
    usesCompanionColor: true,
    supportsCooldown: true,
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
      </svg>
    ),
  },
  {
    id: 'skill2',
    label: '원거리',
    ariaLabel: '스킬2 원거리 (동료 호출)',
    usesCompanionColor: true,
    supportsCooldown: true,
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <path d="M4 12h14" />
        <path d="M14 7l6 5-6 5" />
        <circle cx="5" cy="12" r="2" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'skill3',
    label: '합동',
    ariaLabel: '스킬3 합동공격 (동료 호출)',
    usesCompanionColor: true,
    supportsCooldown: true,
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13 2L4 14h6l-1 8 9-12h-6z" />
      </svg>
    ),
  },
  {
    id: 'buff',
    label: '버프',
    ariaLabel: '지휘 버프',
    usesCompanionColor: false,
    supportsCooldown: true,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M12 4l2.4 5 5.6.8-4 3.9 1 5.5L12 16.6 7 19.2l1-5.5-4-3.9 5.6-.8z" />
      </svg>
    ),
  },
];

const DEADZONE = 0.2;

export function BattlePad({
  companionId = 'log',
  cooldowns = {},
  onStickChange,
  onAction,
}: BattlePadProps) {
  const companionColor = COMPANION_COLORS[companionId];
  const companionName = COMPANION_NAMES[companionId];

  const stickRef = useRef<HTMLDivElement | null>(null);
  const activeStickPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pressedMap, setPressedMap] = useState<Partial<Record<BattlePadActionId, boolean>>>({});

  const updateStickFromEvent = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const radius = rect.width / 2;
    const maxOffset = radius * 0.58;
    let dx = event.clientX - (rect.left + radius);
    let dy = event.clientY - (rect.top + radius);
    const dist = Math.hypot(dx, dy);

    if (dist > maxOffset && dist > 0) {
      dx = (dx / dist) * maxOffset;
      dy = (dy / dist) * maxOffset;
    }

    setKnobOffset({ x: dx, y: dy });

    const normX = maxOffset > 0 ? dx / maxOffset : 0;
    const normY = maxOffset > 0 ? dy / maxOffset : 0;
    const magnitude = Math.hypot(normX, normY);

    if (magnitude < DEADZONE) {
      onStickChange?.({ x: 0, y: 0 });
    } else {
      onStickChange?.({
        x: Math.max(-1, Math.min(1, Number(normX.toFixed(2)))),
        y: Math.max(-1, Math.min(1, Number(normY.toFixed(2)))),
      });
    }
  };

  const resetStick = () => {
    activeStickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onStickChange?.({ x: 0, y: 0 });
  };

  const handleStickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    activeStickPointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateStickFromEvent(event);
  };

  const handleStickMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeStickPointerId.current !== event.pointerId) return;
    updateStickFromEvent(event);
  };

  const handleStickUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeStickPointerId.current !== event.pointerId) return;
    resetStick();
  };

  const handleActionDown = (actionId: BattlePadActionId) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setPressedMap((prev) => ({ ...prev, [actionId]: true }));
    onAction?.(actionId, 'press');
  };

  const handleActionEnd =
    (actionId: BattlePadActionId, phase: 'release' | 'cancel') =>
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      setPressedMap((prev) => {
        if (!prev[actionId]) return prev;
        return { ...prev, [actionId]: false };
      });
      onAction?.(actionId, phase);
    };

  return (
    <div
      className="rt-pad"
      style={{ '--rt-pad-companion': companionColor } as CSSProperties}
      aria-label="전투 게임패드"
    >
      <div className="rt-pad__meta">
        <span className="rt-pad__companion-badge">
          <span className="rt-pad__companion-dot" />
          <span>동행: {companionName}</span>
        </span>
        <span className="rt-mono">7-BTN COMMAND PAD</span>
      </div>

      <div className="rt-pad__left">
        <div
          ref={stickRef}
          className="rt-pad__stick"
          role="application"
          aria-label="이동 가상 스틱"
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
        >
          <div className="rt-pad__stick-ring" aria-hidden="true" />
          <div
            className="rt-pad__knob"
            style={{
              transform: `translate(calc(-50% + ${knobOffset.x}px), calc(-50% + ${knobOffset.y}px))`,
            }}
          />
        </div>
      </div>

      <div className="rt-pad__right" role="group" aria-label="전투 액션 버튼">
        {BUTTONS.map((btn) => {
          const cd = cooldowns[btn.id];
          const remainingMs = cd ? Math.max(0, cd.remainingMs) : 0;
          const durationMs = cd && cd.durationMs > 0 ? cd.durationMs : 1;
          const isCooling = btn.supportsCooldown && remainingMs > 0;
          const progress = isCooling ? Math.max(0, Math.min(1, 1 - remainingMs / durationMs)) : 1;
          const cdColor = btn.usesCompanionColor
            ? companionColor
            : btn.id === 'buff'
              ? TOKENS.color.accentViolet
              : TOKENS.color.accentCyan;

          const classes = [
            'rt-pad-btn',
            `rt-pad-btn--${btn.id}`,
            btn.usesCompanionColor ? 'rt-pad-btn--companion' : '',
            pressedMap[btn.id] ? 'rt-pad-btn--pressed' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={btn.id}
              type="button"
              className={classes}
              aria-label={btn.ariaLabel}
              data-action={btn.id}
              onPointerDown={handleActionDown(btn.id)}
              onPointerUp={handleActionEnd(btn.id, 'release')}
              onPointerCancel={handleActionEnd(btn.id, 'cancel')}
            >
              {btn.supportsCooldown && (
                <span
                  className="rt-pad-btn__cd-ring"
                  style={
                    {
                      '--rt-cd-progress': progress,
                      '--rt-cd-color': cdColor,
                    } as CSSProperties
                  }
                  aria-hidden="true"
                />
              )}
              {btn.icon}
              <span className="rt-pad-btn__label">{btn.label}</span>
              {isCooling && (
                <span className="rt-pad-btn__cd-mask" aria-label={`쿨타임 ${(remainingMs / 1000).toFixed(1)}초`}>
                  {(remainingMs / 1000).toFixed(1)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
