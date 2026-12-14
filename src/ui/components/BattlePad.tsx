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
import type { ButtonId, CooldownButtonId, HintEvent, InputCommand } from '@/shared/game-interface';
import { COMPANION_COLORS, TOKENS, type CompanionId } from '@/ui/tokens';
import { computeStickFromPoint, isPointInsideRect } from './battlePadInput';

export type BattlePadActionId = CooldownButtonId;
export type BattlePadButtonPhase = 'press' | 'release' | 'cancel';

export interface StickAxis {
  x: number;
  y: number;
}

export interface CooldownState {
  remainingMs: number;
  durationMs: number;
}

export interface ActiveBuffState {
  remainingMs: number;
  totalMs: number;
}

export type BattlePadCooldowns = Partial<Record<BattlePadActionId, CooldownState>>;

export interface BattlePadProps {
  /** 현재 동행 동료. 없으면 null(공격/스킬 버튼 기본 중립 톤). */
  companionId?: CompanionId | null;
  cooldowns?: BattlePadCooldowns;
  /** 일시적으로 사용 불가인 버튼 (흐림 표시) */
  disabledButtons?: ButtonId[];
  /** 스테이지 진행상 아직 열리지 않은 버튼 (자물쇠 표시, 누름 차단) */
  lockedButtons?: ButtonId[];
  /** 활성 버프 남은 시간 */
  buff?: ActiveBuffState | null;
  /** 튜토리얼 안내 강조 대상 및 말풍선 문구 (ultimate 제외) */
  activeHint?: HintEvent | null;
  /** 정지(일시정지·대화·결과 표시 등) 시 모든 포인터 상태를 초기화하고 입력을 막습니다. */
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
  group: 'companion' | 'mobility' | 'buff';
  supportsCooldown: boolean;
  icon: ReactNode;
}

const LOCK_ICON = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

const BUTTON_BY_ID: Record<BattlePadActionId, ActionButtonConfig> = {
  buff: {
    id: 'buff',
    label: '버프',
    ariaLabel: '지휘 버프',
    group: 'buff',
    supportsCooldown: true,
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M12 4l2.4 5 5.6.8-4 3.9 1 5.5L12 16.6 7 19.2l1-5.5-4-3.9 5.6-.8z" />
      </svg>
    ),
  },
  jump: {
    id: 'jump',
    label: '점프',
    ariaLabel: '점프',
    group: 'mobility',
    supportsCooldown: false,
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M6 14l6-6 6 6" />
        <path d="M6 19l6-6 6 6" opacity="0.7" />
      </svg>
    ),
  },
  dash: {
    id: 'dash',
    label: '대시',
    ariaLabel: '대시',
    group: 'mobility',
    supportsCooldown: true,
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        <path d="M5 6l6 6-6 6" />
        <path d="M12 6l6 6-6 6" />
      </svg>
    ),
  },
  skill1: {
    id: 'skill1',
    label: '광역',
    ariaLabel: '스킬1 광역 (동료 호출)',
    group: 'companion',
    supportsCooldown: true,
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
      </svg>
    ),
  },
  skill2: {
    id: 'skill2',
    label: '원거리',
    ariaLabel: '스킬2 원거리 (동료 호출)',
    group: 'companion',
    supportsCooldown: true,
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <path d="M4 12h14" />
        <path d="M14 7l6 5-6 5" />
        <circle cx="5" cy="12" r="2" fill="currentColor" />
      </svg>
    ),
  },
  skill3: {
    id: 'skill3',
    label: '합동',
    ariaLabel: '스킬3 합동공격 (동료 호출)',
    group: 'companion',
    supportsCooldown: true,
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d="M13 2L4 14h6l-1 8 9-12h-6z" />
      </svg>
    ),
  },
  attack: {
    id: 'attack',
    label: '공격',
    ariaLabel: '기본공격 (동료 호출)',
    group: 'companion',
    supportsCooldown: false,
    icon: (
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
        <path d="M4 18C9 17 15 12 19 4" />
        <path d="M8 19c5-1 10-5 13-11" opacity="0.5" />
      </svg>
    ),
  },
};

/** BATTLE_HUD.md §④ 3줄 배치: [버프][점프][대시] / [광역][원거리] / [합동][공격] */
const BUTTON_ROWS: BattlePadActionId[][] = [
  ['buff', 'jump', 'dash'],
  ['skill1', 'skill2'],
  ['skill3', 'attack'],
];

export function BattlePad({
  companionId = 'log',
  cooldowns = {},
  disabledButtons = [],
  lockedButtons = [],
  buff = null,
  activeHint = null,
  paused = false,
  onInput,
  onStickChange,
  onAction,
}: BattlePadProps) {
  const companionColor = companionId ? COMPANION_COLORS[companionId] : TOKENS.color.textSecondary;
  const lockedSet = useMemo(() => new Set<ButtonId>(lockedButtons), [lockedButtons]);
  const blockedSet = useMemo(
    () => new Set<ButtonId>([...disabledButtons, ...lockedButtons]),
    [disabledButtons, lockedButtons],
  );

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

  // 정지 시 포인터 상태 전체 초기화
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

  // 누르고 있는 버튼이 잠금/비활성화 목록에 들어가면 즉시 cancel 처리
  useEffect(() => {
    if (blockedSet.size === 0 || activeButtonPointersRef.current.size === 0) return;
    const toCancel: Array<[number, BattlePadActionId]> = [];
    for (const [pid, act] of activeButtonPointersRef.current.entries()) {
      if (blockedSet.has(act)) {
        toCancel.push([pid, act]);
      }
    }
    if (toCancel.length === 0) return;
    for (const [pid, act] of toCancel) {
      activeButtonPointersRef.current.delete(pid);
      emitButton(act, 'cancel');
    }
    syncPressedMap();
  }, [blockedSet, emitButton, syncPressedMap]);

  const updateStickFromEvent = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const result = computeStickFromPoint(event.clientX, event.clientY, rect);

    if (!result.insideBounds) {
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
      // ignore in jsdom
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
      if (paused || blockedSet.has(actionId)) return;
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

  const showPadHint = Boolean(activeHint && activeHint.show && activeHint.target !== 'ultimate');
  const stickHinted = showPadHint && activeHint?.target === 'stick';
  const buffActive = Boolean(buff && buff.remainingMs > 0);

  return (
    <div
      className="rt-pad"
      style={{ '--rt-pad-companion': companionColor } as CSSProperties}
      aria-label="전투 게임패드"
    >
      {showPadHint && activeHint && (
        <div className="rt-pad__hint-row">
          <div
            className="rt-pad-hint-banner"
            role="status"
            aria-live="polite"
            data-testid="battle-hint-bubble"
            data-hint-target={activeHint.target}
          >
            <span className="rt-pad-hint-banner__dot" aria-hidden="true" />
            <span>{activeHint.text}</span>
          </div>
        </div>
      )}

      <div className="rt-pad__controls">
        <div className="rt-pad__left">
          <div
            ref={stickRef}
            className={`rt-pad__stick rt-glass ${stickHinted ? 'rt-pad-hint-target' : ''}`.trim()}
            role="application"
            aria-label="이동 가상 스틱"
            data-hinted={stickHinted ? 'true' : undefined}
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
          {BUTTON_ROWS.map((row, rowIndex) => (
            <div
              key={`pad-row-${rowIndex}`}
              className={`rt-pad__row rt-pad__row--${rowIndex + 1}`}
              data-pad-row={rowIndex + 1}
            >
              {row.map((actionId) => {
                const btn = BUTTON_BY_ID[actionId];
                const cd = cooldowns[btn.id];
                const remainingMs = cd ? Math.max(0, cd.remainingMs) : 0;
                const durationMs = cd && cd.durationMs > 0 ? cd.durationMs : 1;
                const isLocked = lockedSet.has(btn.id);
                const isDisabled = !isLocked && blockedSet.has(btn.id);
                const isCooling = !isLocked && btn.supportsCooldown && remainingMs > 0;
                const isHinted = showPadHint && activeHint?.target === btn.id;
                const isBuffRunning = btn.id === 'buff' && buffActive;

                const progress = isCooling
                  ? Math.max(0, Math.min(1, 1 - remainingMs / durationMs))
                  : 1;
                const cdColor =
                  btn.group === 'companion'
                    ? companionColor
                    : btn.group === 'buff'
                      ? TOKENS.color.accentViolet
                      : '#45E088';

                const classes = [
                  'rt-pad-btn',
                  'rt-press',
                  btn.id !== 'attack' ? 'rt-glass' : '',
                  `rt-pad-btn--${btn.id}`,
                  !isLocked ? `rt-pad-btn--group-${btn.group}` : '',
                  pressedMap[btn.id] ? 'rt-pad-btn--pressed' : '',
                  isLocked ? 'rt-pad-btn--locked' : '',
                  isDisabled ? 'rt-pad-btn--disabled' : '',
                  isHinted ? 'rt-pad-hint-target' : '',
                  isBuffRunning ? 'rt-pad-btn--buff-active' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={classes}
                    aria-label={isLocked ? `${btn.ariaLabel} (잠김)` : btn.ariaLabel}
                    aria-disabled={isLocked || isDisabled || undefined}
                    disabled={isLocked || isDisabled}
                    data-action={btn.id}
                    data-locked={isLocked ? 'true' : undefined}
                    data-hinted={isHinted ? 'true' : undefined}
                    onPointerDown={handleActionDown(btn.id)}
                    onPointerMove={handleActionMove(btn.id)}
                    onPointerUp={handleActionEnd(btn.id, 'release')}
                    onPointerCancel={handleActionEnd(btn.id, 'cancel')}
                  >
                    {btn.supportsCooldown && !isLocked && (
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
                    {isLocked ? (
                      <span className="rt-pad-btn__lock-icon" aria-label="잠김">
                        {LOCK_ICON}
                      </span>
                    ) : (
                      btn.icon
                    )}
                    {isCooling && (
                      <span
                        className="rt-pad-btn__cd-mask rt-mono"
                        aria-label={`쿨타임 ${(remainingMs / 1000).toFixed(1)}초`}
                      >
                        {(remainingMs / 1000).toFixed(1)}
                      </span>
                    )}
                    <small className="rt-pad-btn__label">{btn.label}</small>
                    {isBuffRunning && buff && (
                      <span
                        className="rt-pad-btn__buff-timer rt-glass rt-mono"
                        data-testid="buff-remaining-badge"
                        aria-label={`버프 남은 시간 ${(buff.remainingMs / 1000).toFixed(1)}초`}
                      >
                        {(buff.remainingMs / 1000).toFixed(1)}s
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
