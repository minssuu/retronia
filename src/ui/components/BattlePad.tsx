import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { ButtonId, InputCommand } from '@/shared/game-interface';
import { COMPANION_COLORS, COMPANION_NAMES, TOKENS, type CompanionId } from '@/ui/tokens';
import { computeStickFromPoint, isPointInsideRect } from './battlePadInput';

export type BattlePadActionId = ButtonId;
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
  /** 현재 동행 동료. 없으면 null(공격/스킬 버튼 기본 중립 톤). */
  companionId?: CompanionId | null;
  cooldowns?: BattlePadCooldowns;
  disabledButtons?: BattlePadActionId[];
  /** 정지(일시정지·결과 표시 등) 시 모든 포인터 상태를 초기화하고 입력을 막습니다. */
  paused?: boolean;
  /** GAME_INTERFACE InputCommand 직접 전달 콜백 */
  onInput?: (command: InputCommand) => void;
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

export function BattlePad({
  companionId = 'log',
  cooldowns = {},
  disabledButtons = [],
  paused = false,
  onInput,
  onStickChange,
  onAction,
}: BattlePadProps) {
  const companionColor = companionId ? COMPANION_COLORS[companionId] : TOKENS.color.textSecondary;
  const companionName = companionId ? COMPANION_NAMES[companionId] : '동행 없음';
  const disabledSet = useMemo(() => new Set<BattlePadActionId>(disabledButtons), [disabledButtons]);

  const stickRef = useRef<HTMLDivElement | null>(null);
  const activeStickPointerId = useRef<number | null>(null);
  const lastAxisRef = useRef<StickAxis>({ x: 0, y: 0 });
  /** pointerId -> actionId (멀티터치 동시 입력 추적) */
  const activeButtonPointersRef = useRef<Map<number, BattlePadActionId>>(new Map());

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pressedMap, setPressedMap] = useState<Partial<Record<BattlePadActionId, boolean>>>({});

  const emitAxisIfChanged = useCallback(
    (next: StickAxis) => {
      const prev = lastAxisRef.current;
      if (prev.x === next.x && prev.y === next.y) return;
      lastAxisRef.current = next;
      onStickChange?.(next);
      onInput?.({ kind: 'axis', x: next.x, y: next.y });
    },
    [onInput, onStickChange],
  );

  const emitButton = useCallback(
    (action: BattlePadActionId, phase: BattlePadButtonPhase) => {
      onAction?.(action, phase);
      onInput?.({ kind: 'button', button: action, phase });
    },
    [onAction, onInput],
  );

  const syncPressedMap = useCallback(() => {
    const next: Partial<Record<BattlePadActionId, boolean>> = {};
    for (const action of activeButtonPointersRef.current.values()) {
      next[action] = true;
    }
    setPressedMap(next);
  }, []);

  const resetStick = useCallback(() => {
    activeStickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    emitAxisIfChanged({ x: 0, y: 0 });
  }, [emitAxisIfChanged]);

  // 정지 시 포인터 상태 전체 초기화 (GAME_MODULE.md 규약)
  useEffect(() => {
    if (!paused) return;
    if (activeStickPointerId.current !== null) {
      activeStickPointerId.current = null;
      setKnobOffset({ x: 0, y: 0 });
      emitAxisIfChanged({ x: 0, y: 0 });
    }
    if (activeButtonPointersRef.current.size > 0) {
      const actions = Array.from(activeButtonPointersRef.current.values());
      activeButtonPointersRef.current.clear();
      setPressedMap({});
      for (const act of actions) {
        emitButton(act, 'cancel');
      }
    }
  }, [paused, emitAxisIfChanged, emitButton]);

  // 누르고 있는 버튼이 비활성화 목록에 들어가면 즉시 cancel 처리
  useEffect(() => {
    if (disabledSet.size === 0 || activeButtonPointersRef.current.size === 0) return;
    const toCancel: Array<[number, BattlePadActionId]> = [];
    for (const [pid, act] of activeButtonPointersRef.current.entries()) {
      if (disabledSet.has(act)) {
        toCancel.push([pid, act]);
      }
    }
    if (toCancel.length === 0) return;
    for (const [pid, act] of toCancel) {
      activeButtonPointersRef.current.delete(pid);
      emitButton(act, 'cancel');
    }
    syncPressedMap();
  }, [disabledSet, emitButton, syncPressedMap]);

  const updateStickFromEvent = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const result = computeStickFromPoint(event.clientX, event.clientY, rect);

    if (!result.insideBounds) {
      // 스틱 영역 이탈 시 즉시 축 0 및 노브 복귀
      try {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      } catch {
        // ignore
      }
      resetStick();
      return;
    }

    setKnobOffset({ x: result.knobX, y: result.knobY });
    emitAxisIfChanged({ x: result.axisX, y: result.axisY });
  };

  const handleStickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (paused) return;
    event.preventDefault();
    if (activeStickPointerId.current !== null && activeStickPointerId.current !== event.pointerId) {
      return;
    }
    activeStickPointerId.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // ignore in jsdom / unsupported environments
    }
    updateStickFromEvent(event);
  };

  const handleStickMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (paused || activeStickPointerId.current !== event.pointerId) return;
    updateStickFromEvent(event);
  };

  const handleStickEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeStickPointerId.current !== event.pointerId) return;
    resetStick();
  };

  const handleActionDown =
    (actionId: BattlePadActionId) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (paused || disabledSet.has(actionId)) return;
      event.preventDefault();
      if (activeButtonPointersRef.current.has(event.pointerId)) return;

      activeButtonPointersRef.current.set(event.pointerId, actionId);
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // ignore in jsdom
      }
      syncPressedMap();
      emitButton(actionId, 'press');
    };

  const handleActionMove =
    (actionId: BattlePadActionId) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (activeButtonPointersRef.current.get(event.pointerId) !== actionId) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (!isPointInsideRect(event.clientX, event.clientY, rect)) {
        // 손가락이 버튼 밖으로 나가면 cancel
        activeButtonPointersRef.current.delete(event.pointerId);
        try {
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        } catch {
          // ignore
        }
        syncPressedMap();
        emitButton(actionId, 'cancel');
      }
    };

  const handleActionEnd =
    (actionId: BattlePadActionId, phase: 'release' | 'cancel') =>
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (activeButtonPointersRef.current.get(event.pointerId) !== actionId) return;
      event.preventDefault();
      activeButtonPointersRef.current.delete(event.pointerId);
      syncPressedMap();
      emitButton(actionId, phase);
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
          onPointerUp={handleStickEnd}
          onPointerCancel={handleStickEnd}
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
          const isDisabled = disabledSet.has(btn.id);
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
            isDisabled ? 'rt-pad-btn--disabled' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={btn.id}
              type="button"
              className={classes}
              aria-label={btn.ariaLabel}
              aria-disabled={isDisabled || undefined}
              disabled={isDisabled}
              data-action={btn.id}
              onPointerDown={handleActionDown(btn.id)}
              onPointerMove={handleActionMove(btn.id)}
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
