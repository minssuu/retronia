import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  ButtonId,
  CooldownButtonId,
  HintEvent,
  InputCommand,
  TiltBuffKind,
  TiltHudSnapshot,
} from '@/shared/game-interface';
import { COMPANION_COLORS, TOKENS, type CompanionId } from '@/ui/tokens';
import { computeStickFromPoint, isPointInsideRect } from './battlePadInput';
import { createStickJump } from './stickJump';
import { HealPackIcon } from './HealPackIcon';
import { isSupplyDisabled, type BattleSupplyState, type SupplyItemId } from './battleSupplies';
import { getShopIconUrl } from '@/services';

export type BattlePadActionId = CooldownButtonId;
export type BattlePadButtonPhase = 'press' | 'release' | 'cancel';

export interface BattleHealPackState {
  /** 이번 판 남은 사용 가능 수: min(보유, 3 - 이번 판 사용 수) */
  availableUses: number;
  /** 10초 쿨타임 남은 시간(ms). 0이면 사용 가능 */
  cooldownRemainingMs: number;
  /** 총 쿨타임(ms, 기본 10000) */
  cooldownTotalMs: number;
  /** iframe 응답 대기 중 */
  pending?: boolean;
}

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
  /** 현재 동행 동료. 없으면 null */
  companionId?: CompanionId | null;
  cooldowns?: BattlePadCooldowns;
  /** 일시적으로 사용 불가인 버튼 (흐림 표시) */
  disabledButtons?: ButtonId[];
  /** 스테이지 진행상 아직 열리지 않은 버튼 (자물쇠 표시, 누름 차단) */
  lockedButtons?: ButtonId[];
  /** 이 스테이지에 아예 없는 버튼 (그리지 않음) */
  hiddenButtons?: ButtonId[];
  /** 스틱을 위로 올려 점프(모바일). 켜면 점프 버튼은 보통 hiddenButtons로 숨긴다 */
  stickJump?: boolean;
  /** 활성 버프 남은 시간 */
  buff?: ActiveBuffState | null;
  /** 4구역 틸트 버프 상태 (대기 시 틸트 아이콘, 버프 중 해당 버프 아이콘, 쿨타임 원형 게이지) */
  tiltBuff?: TiltHudSnapshot | null;
  /** 4구역 포탈 근접 시 도착 방 ID (있으면 공격/정화 버튼이 포탈 '이동' 상태로 전환) */
  portalNear?: string | null;
  /** 튜토리얼 안내 강조 대상 및 말풍선 문구 (ultimate 제외) */
  activeHint?: HintEvent | null;
  /** 정지(일시정지·대화·결과 표시 등) 시 모든 포인터 상태를 초기화하고 입력을 막습니다. */
  paused?: boolean;
  /** 스틱만 비활성화(튜토리얼 버튼 지정 단계·대화 중) */
  stickDisabled?: boolean;
  /** 전투 회복팩 버튼 상태. null/undefined이면 버튼을 숨긴다(프로토타입 엔진 등). */
  healPack?: BattleHealPackState | null;
  /** 회복팩 버튼 누름 콜백 */
  onHeal?: () => void;
  /** 방어 칩·오버클럭 앰플 버튼 (보유한 것만) */
  supplies?: readonly BattleSupplyState[];
  onUseSupply?: (item: SupplyItemId) => void;
  /** GAME_INTERFACE InputCommand 직접 전달 콜백 */
  onInput?: (command: InputCommand) => void;
  onStickChange?: (axis: StickAxis) => void;
  onAction?: (action: BattlePadActionId, phase: BattlePadButtonPhase) => void;
}

interface ActionButtonConfig {
  id: BattlePadActionId;
  label: string;
  keycap: string;
  ariaLabel: string;
  color: string;
  iconFile: string;
  supportsCooldown: boolean;
}

const LOCK_ICON = (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="square"
    aria-hidden="true"
  >
    <rect x="5" y="11" width="14" height="10" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

const PORTAL_ICON = (
  <svg
    width="28"
    height="28"
    viewBox="0 0 16 16"
    aria-hidden="true"
    className="rt-pad-btn__portal-icon"
  >
    <rect x="4" y="1" width="8" height="2" fill="#E04FF0" />
    <rect x="2" y="3" width="2" height="10" fill="#E04FF0" />
    <rect x="12" y="3" width="2" height="10" fill="#E04FF0" />
    <rect x="4" y="13" width="8" height="2" fill="#E04FF0" />
    <rect x="4" y="3" width="8" height="2" fill="#3DF2FF" />
    <rect x="4" y="5" width="2" height="6" fill="#3DF2FF" />
    <rect x="10" y="5" width="2" height="6" fill="#3DF2FF" />
    <rect x="4" y="11" width="8" height="2" fill="#3DF2FF" />
    <rect x="6" y="6" width="4" height="4" fill="#FFFFFF" />
    <rect x="7" y="7" width="2" height="2" fill="#E04FF0" />
  </svg>
);

const TILT_BUFF_COLORS: Record<TiltBuffKind, string> = {
  attack: '#f472d0',
  speed: '#2dd4bf',
  charge: '#facc15',
};

const TILT_BUFF_ICONS: Record<TiltBuffKind, string> = {
  attack: 'buff_attack.png',
  speed: 'buff_speed.png',
  charge: 'buff_charge.png',
};

const TILT_BUFF_CD_TOTAL_MS = 20_000;
const CD_RING_R = 21;
const CD_RING_CIRC = 2 * Math.PI * CD_RING_R;

/** DESIGN_TONE.md §컴포넌트 규칙 — 색, 키 이름표, icons_v2 픽셀 아이콘 매핑 */
const BUTTON_BY_ID: Record<BattlePadActionId, ActionButtonConfig> = {
  buff: {
    id: 'buff',
    label: '버프',
    keycap: 'Q',
    ariaLabel: '지휘 버프',
    color: '#FFD23F',
    iconFile: 'buff_attack.png',
    supportsCooldown: true,
  },
  jump: {
    id: 'jump',
    label: '점프',
    keycap: 'ALT',
    ariaLabel: '점프',
    color: '#8A6BFF',
    iconFile: 'buff_speed.png',
    supportsCooldown: false,
  },
  dash: {
    id: 'dash',
    label: '대시',
    keycap: 'SFT',
    ariaLabel: '대시',
    color: '#8A6BFF',
    iconFile: 'buff_charge.png',
    supportsCooldown: true,
  },
  skill1: {
    id: 'skill1',
    label: '광역',
    keycap: 'A',
    ariaLabel: '스킬1 광역 (동료 호출)',
    color: '#3DF2FF',
    iconFile: 'skill_area.png',
    supportsCooldown: true,
  },
  skill2: {
    id: 'skill2',
    label: '원거리',
    keycap: 'S',
    ariaLabel: '스킬2 원거리 (동료 호출)',
    color: '#B6F23A',
    iconFile: 'skill_ranged.png',
    supportsCooldown: true,
  },
  skill3: {
    id: 'skill3',
    label: '합동',
    keycap: 'D',
    ariaLabel: '스킬3 합동공격 (동료 호출)',
    color: '#E04FF0',
    iconFile: 'skill_combo.png',
    supportsCooldown: true,
  },
  attack: {
    id: 'attack',
    label: '공격',
    keycap: 'CTRL',
    ariaLabel: '기본공격 (동료 호출)',
    color: '#FF3DA8',
    iconFile: 'attack.png',
    supportsCooldown: false,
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
  hiddenButtons = [],
  stickJump = false,
  buff = null,
  tiltBuff = null,
  portalNear = null,
  activeHint = null,
  paused = false,
  stickDisabled = false,
  healPack = null,
  onHeal,
  supplies = [],
  onUseSupply,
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

  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const iconsBaseUrl = `${normalizedBase}adventure/ui/icons_v2/`;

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

  // 스틱 위로 점프: 점프 버튼이 막혀 있는 단계(튜토리얼 등)에서는 보내지 않는다
  const blockedRef = useRef(blockedSet);
  blockedRef.current = blockedSet;
  const emitButtonRef = useRef(emitButton);
  emitButtonRef.current = emitButton;
  const stickJumpRef = useRef(
    createStickJump((phase) => {
      if (phase === 'press' && blockedRef.current.has('jump')) return;
      emitButtonRef.current('jump', phase);
    }),
  );
  useEffect(() => () => stickJumpRef.current.reset(), []);

  const resetStick = useCallback(() => {
    stickJumpRef.current.reset();
    activeStickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    emitAxisIfChanged({ x: 0, y: 0 });
  }, [emitAxisIfChanged]);

  // 정지 시 포인터 상태 전체 초기화
  useEffect(() => {
    if (!paused) return;
    stickJumpRef.current.reset();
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
    // 인선 요청(2026-12-16): 원 밖으로 끌어도 손을 뗄 때까지 입력 유지
    const result = computeStickFromPoint(event.clientX, event.clientY, rect, undefined, false);

    setKnobOffset({ x: result.knobX, y: result.knobY });
    emitAxisIfChanged({ x: result.axisX, y: result.axisY });
    if (stickJump) stickJumpRef.current.update(result.axisX, result.axisY);
  };

  useEffect(() => {
    if (!stickDisabled || activeStickPointerId.current === null) return;
    resetStick();
  }, [stickDisabled, resetStick]);

  const handleStickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (paused || stickDisabled) return;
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
    if (paused || stickDisabled || activeStickPointerId.current !== event.pointerId) return;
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
  const effectiveBuff: ActiveBuffState | null =
    tiltBuff && tiltBuff.buff && tiltBuff.buffLeft > 0
      ? { remainingMs: tiltBuff.buffLeft, totalMs: buff?.totalMs ?? 8000 }
      : buff;
  const buffActive = Boolean(effectiveBuff && effectiveBuff.remainingMs > 0);
  const tiltIconUrl = `${normalizedBase}assets/ui/dots/tilt.png`;
  const showHealBtn = Boolean(healPack);
  const healCdMs = healPack ? Math.max(0, healPack.cooldownRemainingMs) : 0;
  const healCdTotal = healPack ? Math.max(1, healPack.cooldownTotalMs) : 10_000;
  const healCooling = healCdMs > 0;
  const healAvailable = healPack ? Math.max(0, Math.floor(healPack.availableUses)) : 0;
  const healDisabled =
    paused ||
    healAvailable <= 0 ||
    healCooling ||
    Boolean(healPack?.pending);
  const healCdText =
    healCdMs >= 10_000 ? String(Math.floor(healCdMs / 1000)) : (healCdMs / 1000).toFixed(1);
  const healCdPct = healCooling ? Math.min(100, Math.max(0, (healCdMs / healCdTotal) * 100)) : 0;

  const handleHealDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (healDisabled) return;
    event.preventDefault();
    onHeal?.();
  };

  return (
    <div
      className="rt-pad"
      style={{ '--rt-pad-companion': companionColor } as CSSProperties}
      aria-label="전투 게임패드"
    >
      <div className="rt-pad__header" aria-hidden="true">
        <span className="rt-pad__divider" />
      </div>

      {showPadHint && activeHint && (
        <div className="rt-pad__hint-row">
          <div
            className="rt-step rt-glass rt-pad-hint-banner"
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
          <div className="rt-pad__items">
            {showHealBtn && healPack && (
              <button
                type="button"
                className={[
                  'rt-pad-btn',
                  'rt-press',
                  'rt-pad-btn--heal',
                  healDisabled ? 'rt-pad-btn--disabled' : '',
                  healCooling ? 'rt-pad-btn--heal-cooling' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={
                  {
                    '--rt-btn-color': '#3DFF9A',
                    '--rt-heal-cd-pct': `${healCdPct}%`,
                  } as CSSProperties
                }
                aria-label={`회복팩 (남은 사용 ${healAvailable}회)`}
                aria-disabled={healDisabled || undefined}
                disabled={healDisabled}
                data-action="heal"
                data-testid="battle-heal-btn"
                data-sfx="none"
                onPointerDown={handleHealDown}
              >
                <span className="rt-step rt-pad-btn__ring rt-pad-heal__ring" aria-hidden="true">
                  <span className="rt-step rt-pad-btn__face">
                    <HealPackIcon size={24} className="rt-pad-heal__icon" />
                  </span>
                </span>

                <span
                  className="rt-step rt-arcade rt-pad-heal__count"
                  data-testid="battle-heal-count"
                  aria-hidden="true"
                >
                  {healAvailable}
                </span>

                {healCooling && (
                  <span
                    className="rt-step rt-arcade rt-pad-btn__cd-mask"
                    data-testid="battle-heal-cooldown"
                    aria-label={`회복팩 쿨타임 ${(healCdMs / 1000).toFixed(1)}초`}
                  >
                    {healCdText}
                  </span>
                )}

                <small className="rt-pad-btn__label">회복</small>
              </button>
            )}

            {supplies.map((item) => {
              const disabled = isSupplyDisabled(item, paused);
              const active = item.activeRemainingMs > 0;
              const pct = active ? Math.min(100, (item.activeRemainingMs / Math.max(1, item.activeTotalMs)) * 100) : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={[
                    'rt-pad-btn',
                    'rt-press',
                    'rt-pad-btn--heal',
                    'rt-pad-btn--supply',
                    disabled && !active ? 'rt-pad-btn--disabled' : '',
                    active ? 'rt-pad-btn--supply-active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ '--rt-btn-color': item.color, '--rt-supply-pct': `${pct}%` } as CSSProperties}
                  aria-label={`${item.label} 보급품 (남은 사용 ${item.availableUses}회)`}
                  aria-disabled={disabled || undefined}
                  disabled={disabled}
                  data-action={item.id}
                  data-testid={`battle-supply-${item.id}`}
                  data-sfx="none"
                  onPointerDown={(event) => {
                    if (disabled) return;
                    event.preventDefault();
                    onUseSupply?.(item.id);
                  }}
                >
                  <span className="rt-step rt-pad-btn__ring rt-pad-supply__ring" aria-hidden="true">
                    <span className="rt-step rt-pad-btn__face">
                      <img
                        src={getShopIconUrl(item.iconFile)}
                        alt=""
                        width={24}
                        height={24}
                        className="rt-shop-pixel-icon rt-pad-heal__icon"
                        draggable={false}
                      />
                    </span>
                  </span>
                  <span className="rt-step rt-arcade rt-pad-heal__count rt-pad-supply__count" aria-hidden="true">
                    {item.availableUses}
                  </span>
                  {active && (
                    <span className="rt-step rt-arcade rt-pad-btn__cd-mask rt-pad-supply__left">
                      {Math.ceil(item.activeRemainingMs / 1000)}
                    </span>
                  )}
                  <small className="rt-pad-btn__label">{item.label}</small>
                </button>
              );
            })}
          </div>

          <div
            ref={stickRef}
            className={`rt-pad__stick ${stickHinted ? 'rt-pad-hint-target' : ''} ${stickDisabled ? 'rt-pad__stick--disabled' : ''}`.trim()}
            role="application"
            aria-label="이동 가상 스틱"
            aria-disabled={stickDisabled || undefined}
            data-hinted={stickHinted ? 'true' : undefined}
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickEnd}
            onPointerCancel={handleStickEnd}
            onLostPointerCapture={handleStickEnd}
          >
            <div className="rt-pad__stick-dashed" aria-hidden="true" />
            <div className="rt-pad__stick-oct" aria-hidden="true" />
            <div
              className="rt-pad__knob"
              style={{
                transform: `translate(calc(-50% + ${knobOffset.x}px), calc(-50% + ${knobOffset.y}px))`,
              }}
            />
          </div>
        </div>

        <div className="rt-pad__right" role="group" aria-label="전투 액션 버튼">
          {BUTTON_ROWS.map((fullRow, rowIndex) => {
            const row = fullRow.filter((id) => !hiddenButtons.includes(id));
            return (
            <div
              key={`pad-row-${rowIndex}`}
              className={`rt-pad__row rt-pad__row--${rowIndex + 1}`}
              data-pad-row={rowIndex + 1}
            >
              {row.map((actionId) => {
                const btn = BUTTON_BY_ID[actionId];
                const rawCd = cooldowns[btn.id];
                const tiltCdMs = btn.id === 'buff' && tiltBuff ? Math.max(0, tiltBuff.cd) : 0;
                const remainingMs = Math.max(rawCd ? Math.max(0, rawCd.remainingMs) : 0, tiltCdMs);
                const durationMs = Math.max(
                  1,
                  rawCd?.durationMs ?? (btn.id === 'buff' && tiltBuff ? TILT_BUFF_CD_TOTAL_MS : 1),
                );
                const isLocked = lockedSet.has(btn.id);
                const isDisabled = !isLocked && blockedSet.has(btn.id);
                const isCooling = !isLocked && btn.supportsCooldown && remainingMs > 0;
                const isHinted = showPadHint && activeHint?.target === btn.id;
                const isBuffRunning = btn.id === 'buff' && buffActive;
                const isTiltBuffBtn = btn.id === 'buff' && Boolean(tiltBuff);
                const activeTiltKind: TiltBuffKind | null =
                  isTiltBuffBtn && tiltBuff?.buff && tiltBuff.buffLeft > 0 ? tiltBuff.buff : null;
                const isPortalAction = btn.id === 'attack' && Boolean(portalNear);

                const btnColor = isPortalAction
                  ? COMPANION_COLORS.tilt
                  : isTiltBuffBtn
                    ? activeTiltKind
                      ? TILT_BUFF_COLORS[activeTiltKind]
                      : COMPANION_COLORS.tilt
                    : btn.color;

                const btnIconSrc = isTiltBuffBtn
                  ? activeTiltKind
                    ? `${iconsBaseUrl}${TILT_BUFF_ICONS[activeTiltKind]}`
                    : tiltIconUrl
                  : `${iconsBaseUrl}${btn.iconFile}`;

                const btnLabel = isPortalAction ? '이동' : btn.label;
                const btnAriaLabel = isPortalAction
                  ? `포탈 이동 (${portalNear})`
                  : isTiltBuffBtn
                    ? activeTiltKind
                      ? `틸트 버프 활성 (${activeTiltKind})`
                      : isCooling
                        ? `틸트 버프 재사용 대기 ${(remainingMs / 1000).toFixed(1)}초`
                        : '틸트 랜덤 버프'
                    : btn.ariaLabel;

                const cdRatio = isCooling ? Math.min(1, Math.max(0, remainingMs / durationMs)) : 0;
                const cdDashOffset = CD_RING_CIRC * (1 - cdRatio);

                const cdText =
                  remainingMs >= 10_000
                    ? String(Math.floor(remainingMs / 1000))
                    : (remainingMs / 1000).toFixed(1);

                const classes = [
                  'rt-pad-btn',
                  'rt-press',
                  `rt-pad-btn--${btn.id}`,
                  pressedMap[btn.id] ? 'rt-pad-btn--pressed' : '',
                  isLocked ? 'rt-pad-btn--locked' : '',
                  isDisabled ? 'rt-pad-btn--disabled' : '',
                  isHinted ? 'rt-pad-hint-target' : '',
                  isBuffRunning ? 'rt-pad-btn--buff-active' : '',
                  isTiltBuffBtn ? 'rt-pad-btn--tilt-buff' : '',
                  isTiltBuffBtn && isCooling && !isBuffRunning ? 'rt-pad-btn--tilt-cooling' : '',
                  isPortalAction ? 'rt-pad-btn--portal' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={btn.id}
                    type="button"
                    className={classes}
                    style={{ '--rt-btn-color': btnColor } as CSSProperties}
                    aria-label={isLocked ? `${btnAriaLabel} (잠김)` : btnAriaLabel}
                    aria-disabled={isLocked || isDisabled || undefined}
                    disabled={isLocked || isDisabled}
                    data-action={btn.id}
                    data-locked={isLocked ? 'true' : undefined}
                    data-hinted={isHinted ? 'true' : undefined}
                    data-portal-near={isPortalAction && portalNear ? portalNear : undefined}
                    data-tilt-buff-state={
                      isTiltBuffBtn
                        ? activeTiltKind
                          ? `active:${activeTiltKind}`
                          : isCooling
                            ? 'cooldown'
                            : 'ready'
                        : undefined
                    }
                    onPointerDown={handleActionDown(btn.id)}
                    onPointerMove={handleActionMove(btn.id)}
                    onPointerUp={handleActionEnd(btn.id, 'release')}
                    onPointerCancel={handleActionEnd(btn.id, 'cancel')}
                  >
                    <span className="rt-step rt-pad-btn__ring" aria-hidden="true">
                      <span className="rt-step rt-pad-btn__face">
                        {isLocked ? (
                          <span className="rt-pad-btn__lock-icon" aria-label="잠김">
                            {LOCK_ICON}
                          </span>
                        ) : isPortalAction ? (
                          PORTAL_ICON
                        ) : (
                          <img
                            src={btnIconSrc}
                            alt=""
                            className={`rt-pad-btn__icon ${isTiltBuffBtn && !activeTiltKind ? 'rt-pad-btn__icon--tilt-dot' : ''}`.trim()}
                            draggable={false}
                          />
                        )}
                      </span>
                    </span>

                    <span className="rt-arcade rt-pad-btn__keycap" aria-hidden="true">
                      {btn.keycap}
                    </span>

                    {isTiltBuffBtn && isCooling ? (
                      <span
                        className={`rt-step rt-pad-btn__cd-ring-wrap ${isBuffRunning ? 'rt-pad-btn__cd-ring-wrap--subtle' : ''}`.trim()}
                        data-testid="buff-cd-ring"
                        aria-label={`쿨타임 ${(remainingMs / 1000).toFixed(1)}초`}
                      >
                        <svg
                          viewBox="0 0 48 48"
                          className="rt-pad-btn__cd-svg"
                          aria-hidden="true"
                        >
                          <circle
                            cx="24"
                            cy="24"
                            r={CD_RING_R}
                            className="rt-pad-btn__cd-track"
                          />
                          <circle
                            cx="24"
                            cy="24"
                            r={CD_RING_R}
                            className="rt-pad-btn__cd-arc"
                            strokeDasharray={CD_RING_CIRC}
                            strokeDashoffset={cdDashOffset}
                          />
                        </svg>
                        {!isBuffRunning && (
                          <span className="rt-arcade rt-pad-btn__cd-ring-text">{cdText}</span>
                        )}
                      </span>
                    ) : (
                      isCooling && (
                        <span
                          className="rt-step rt-arcade rt-pad-btn__cd-mask"
                          aria-label={`쿨타임 ${(remainingMs / 1000).toFixed(1)}초`}
                        >
                          {cdText}
                        </span>
                      )
                    )}

                    <small className="rt-pad-btn__label">{btnLabel}</small>

                    {isHinted && (
                      <span className="rt-pad-btn__hint-arrow" aria-hidden="true">
                        ▼
                      </span>
                    )}

                    {isBuffRunning && effectiveBuff && (
                      <span
                        className="rt-step rt-arcade rt-pad-btn__buff-timer"
                        data-testid="buff-remaining-badge"
                        aria-label={`버프 남은 시간 ${(effectiveBuff.remainingMs / 1000).toFixed(1)}초`}
                      >
                        {(effectiveBuff.remainingMs / 1000).toFixed(1)}s
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
