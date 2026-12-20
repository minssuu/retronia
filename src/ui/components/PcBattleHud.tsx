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
  BossHudSnapshot,
  ButtonId,
  CooldownButtonId,
  HintEvent,
  HudSnapshot,
  InputCommand,
  MinimapSnapshot,
  RoomMinimapNode,
  StageObjectiveSnapshot,
  TiltBuffKind,
} from '@/shared/game-interface';
import { COMPANION_COLORS, type CompanionId } from '@/ui/tokens';
import type { BattleHealPackState, BattlePadCooldowns } from './BattlePad';
import { HealPackIcon } from './HealPackIcon';
import { isSupplyDisabled, type BattleSupplyState, type SupplyItemId } from './battleSupplies';
import { getShopIconUrl } from '@/services';
import { StageObjectivePanel } from './StageObjectivePanel';

export interface PcBattleHudProps {
  hud: HudSnapshot | null;
  stageLabel: string;
  waveLabel?: string | null;
  objective?: StageObjectiveSnapshot | null;
  activeCompanion: CompanionId | null;
  cooldowns: BattlePadCooldowns;
  disabledButtons: readonly ButtonId[];
  lockedButtons: readonly ButtonId[];
  buffHidden: boolean;
  ultimateReady: boolean;
  ultimateDisabled: boolean;
  healPack: BattleHealPackState | null;
  paused: boolean;
  hideStageOverlays?: boolean;
  activeHint?: HintEvent | null;
  previewLostFloat?: boolean;
  onInput: (command: InputCommand) => void;
  onHeal: () => void;
  supplies?: readonly BattleSupplyState[];
  onUseSupply?: (item: SupplyItemId) => void;
  onPauseClick: () => void;
}

const BOSS_BLOCK_COUNT = 24;
const GAUGE_BLOCK_COUNT = 12;
const BOSS_HIT_FLASH_MS = 420;
const TILT_BUFF_CD_TOTAL_MS = 20_000;
const LOST_FLOAT_MS = 1200;

const TILT_BUFF_META: Record<TiltBuffKind, { icon: string; color: string; label: string }> = {
  attack: { icon: 'buff_attack.png', color: '#FFD23F', label: '공격 버프' },
  speed: { icon: 'buff_speed.png', color: '#8A6BFF', label: '이속 버프' },
  charge: { icon: 'buff_charge.png', color: '#45E0C0', label: '충전 버프' },
};

const LOCK_ICON = (
  <svg
    width="20"
    height="20"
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

interface ActiveBuffChip {
  key: string;
  iconSrc: string;
  color: string;
  secondsText: string;
  label: string;
}

interface PcSlotSpec {
  id: ButtonId;
  keycap: string;
  label: string;
  ariaLabel: string;
  color: string;
  iconFile: string;
  size: 'small' | 'normal' | 'big';
  supportsCooldown: boolean;
}

const MOBILITY_SLOTS: readonly PcSlotSpec[] = [
  {
    id: 'dash',
    keycap: 'SHIFT',
    label: '대시',
    ariaLabel: '대시',
    color: '#8A6BFF',
    iconFile: 'buff_charge.png',
    size: 'small',
    supportsCooldown: true,
  },
  {
    id: 'jump',
    keycap: 'ALT',
    label: '점프',
    ariaLabel: '점프',
    color: '#8A6BFF',
    iconFile: 'buff_speed.png',
    size: 'small',
    supportsCooldown: false,
  },
];

const SKILL_SLOTS: readonly PcSlotSpec[] = [
  {
    id: 'skill1',
    keycap: 'A',
    label: '광역',
    ariaLabel: '광역 스킬',
    color: '#3DF2FF',
    iconFile: 'skill_area.png',
    size: 'normal',
    supportsCooldown: true,
  },
  {
    id: 'skill2',
    keycap: 'S',
    label: '원거리',
    ariaLabel: '원거리 스킬',
    color: '#B6F23A',
    iconFile: 'skill_ranged.png',
    size: 'normal',
    supportsCooldown: true,
  },
  {
    id: 'skill3',
    keycap: 'D',
    label: '합동',
    ariaLabel: '합동 스킬',
    color: '#E04FF0',
    iconFile: 'skill_combo.png',
    size: 'normal',
    supportsCooldown: true,
  },
  {
    id: 'buff',
    keycap: 'Q',
    label: '버프',
    ariaLabel: '버프',
    color: '#FFD23F',
    iconFile: 'buff_attack.png',
    size: 'normal',
    supportsCooldown: true,
  },
  {
    id: 'ultimate',
    keycap: 'F',
    label: '필살기',
    ariaLabel: '필살기',
    color: '#FF3DA8',
    iconFile: 'attack.png',
    size: 'big',
    supportsCooldown: false,
  },
];

function formatCooldownSec(ms: number): string {
  if (ms >= 10_000) return String(Math.floor(ms / 1000));
  return (ms / 1000).toFixed(1);
}

function toPercent(x: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(100, (x / length) * 100));
}

function PcBossBar({ boss }: { boss: BossHudSnapshot }) {
  const ratio = boss.hpMax > 0 ? Math.max(0, Math.min(1, boss.hp / boss.hpMax)) : 0;
  const filled = Math.ceil(ratio * BOSS_BLOCK_COUNT);
  const pctNum = Math.ceil(ratio * 100);

  const prevFilledRef = useRef(filled);
  const [lost, setLost] = useState<{ from: number; to: number } | null>(null);
  useEffect(() => {
    const prev = prevFilledRef.current;
    prevFilledRef.current = filled;
    if (filled >= prev) return;
    setLost({ from: filled, to: prev });
    const timer = window.setTimeout(() => setLost(null), BOSS_HIT_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [filled]);

  // 페이즈 칸 수는 bossHud.phaseAt 기준 (없으면 phaseCount 사용)
  const phaseTotal = boss.phaseAt.length > 0 ? boss.phaseAt.length + 1 : Math.max(1, boss.phaseCount);
  const activePhases = Math.max(1, Math.min(phaseTotal, boss.phase));
  const tickBlocks = new Set(boss.phaseAt.map((at) => Math.round(at * BOSS_BLOCK_COUNT)));
  const mode = boss.groggy ? 'groggy' : boss.phase > 1 ? 'rage' : 'normal';

  return (
    <div
      className={`rt-pc-boss rt-pc-boss--${mode}`}
      role="group"
      aria-label={`보스 ${boss.name} 체력 ${pctNum}%, 페이즈 ${activePhases}/${phaseTotal}${boss.groggy ? ', 그로기' : ''}`}
      data-testid="boss-hp-bar"
      data-pc-boss="true"
      data-mode={mode}
    >
      <div className="rt-pc-boss__holo">
        <div className="rt-pc-boss__inner">
          <div className="rt-pc-boss__head">
            <span className="rt-arcade rt-pc-boss__tag">BOSS</span>
            <b className="rt-pc-boss__name">{boss.name}</b>
            {boss.groggy ? <span className="rt-arcade rt-pc-boss__groggy">GROGGY</span> : null}
            <span className="rt-pc-boss__spacer" />
            <span className="rt-arcade rt-pc-boss__pct">{pctNum}%</span>
          </div>
          <div className="rt-pc-gauge rt-pc-boss__gauge" aria-hidden="true">
            {Array.from({ length: BOSS_BLOCK_COUNT }, (_, i) => {
              const cls = ['rt-pc-gauge__seg'];
              if (i < filled) cls.push('is-on');
              else if (lost && i >= lost.from && i < lost.to) cls.push('is-lost');
              if (tickBlocks.has(i)) cls.push('is-tick');
              return <i key={i} className={cls.join(' ')} />;
            })}
          </div>
        </div>
      </div>

      <div className="rt-pc-boss__phase-wrap">
        <div className="rt-pc-boss__phase-tab" data-testid="pc-boss-phase">
          <span className="rt-arcade rt-pc-boss__phase-label">PHASE</span>
          {Array.from({ length: phaseTotal }, (_, i) => (
            <i
              key={i}
              className={`rt-pc-boss__phase-dot ${i < activePhases ? 'is-on' : ''}`.trim()}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function PcZone4Minimap({
  room,
  rooms,
  portalNear,
  hasBoss,
}: {
  room?: string;
  rooms: RoomMinimapNode[];
  portalNear: string | null;
  hasBoss: boolean;
}) {
  const layout = useMemo(() => {
    const CELL_W = 44;
    const CELL_H = 28;
    const GAP_X = 36;
    const GAP_Y = 24;
    const PAD_X = 6;
    const PAD_Y = 12;

    let minCol = Infinity;
    let maxCol = -Infinity;
    let minRow = Infinity;
    let maxRow = -Infinity;
    for (const r of rooms) {
      if (r.col < minCol) minCol = r.col;
      if (r.col > maxCol) maxCol = r.col;
      if (r.row < minRow) minRow = r.row;
      if (r.row > maxRow) maxRow = r.row;
    }

    const cols = Math.max(1, maxCol - minCol + 1);
    const rowsCount = Math.max(1, maxRow - minRow + 1);
    const contentW = cols * CELL_W + (cols - 1) * GAP_X;
    const contentH = rowsCount * CELL_H + (rowsCount - 1) * GAP_Y;
    const viewW = Math.max(216, contentW + PAD_X * 2);
    const viewH = Math.max(76, contentH + PAD_Y * 2);
    const offsetX = Math.round((viewW - contentW) / 2);
    const offsetY = Math.round((viewH - contentH) / 2);

    const byCoord = new Map<string, RoomMinimapNode>();
    const posById = new Map<string, { x: number; y: number; node: RoomMinimapNode }>();
    for (const r of rooms) {
      byCoord.set(`${r.col},${r.row}`, r);
      posById.set(r.id, {
        x: offsetX + (r.col - minCol) * (CELL_W + GAP_X),
        y: offsetY + (r.row - minRow) * (CELL_H + GAP_Y),
        node: r,
      });
    }

    const lines: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = [];
    for (const r of rooms) {
      const p = posById.get(r.id)!;
      const right = byCoord.get(`${r.col + 1},${r.row}`);
      if (right) {
        const rp = posById.get(right.id)!;
        lines.push({
          key: `h-${r.id}-${right.id}`,
          x1: p.x + CELL_W,
          y1: p.y + CELL_H / 2,
          x2: rp.x,
          y2: rp.y + CELL_H / 2,
        });
      }
      const down = byCoord.get(`${r.col},${r.row + 1}`);
      if (down) {
        const dp = posById.get(down.id)!;
        lines.push({
          key: `v-${r.id}-${down.id}`,
          x1: p.x + CELL_W / 2,
          y1: p.y + CELL_H,
          x2: dp.x + CELL_W / 2,
          y2: dp.y,
        });
      }
    }

    return { CELL_W, CELL_H, viewW, viewH, posById, lines };
  }, [rooms]);

  const currentIdx = room ? rooms.findIndex((r) => r.id === room) : -1;
  const currentRoomNum =
    currentIdx >= 0
      ? currentIdx + 1
      : Math.min(rooms.length, rooms.filter((r) => r.done).length + 1);

  const curEntry = room ? layout.posById.get(room) : undefined;
  const nearEntry = portalNear ? layout.posById.get(portalNear) : undefined;

  let portalMarker: { x: number; y: number; w: number; h: number } | null = null;
  if (portalNear && curEntry) {
    const { x, y } = curEntry;
    const { CELL_W, CELL_H } = layout;
    if (nearEntry && nearEntry.node.col < curEntry.node.col) {
      portalMarker = { x: x - 4, y: y + CELL_H / 2 - 4, w: 6, h: 8 };
    } else if (nearEntry && nearEntry.node.row > curEntry.node.row) {
      portalMarker = { x: x + CELL_W / 2 - 4, y: y + CELL_H - 2, w: 8, h: 6 };
    } else if (nearEntry && nearEntry.node.row < curEntry.node.row) {
      portalMarker = { x: x + CELL_W / 2 - 4, y: y - 4, w: 8, h: 6 };
    } else {
      portalMarker = { x: x + CELL_W - 2, y: y + CELL_H / 2 - 4, w: 6, h: 8 };
    }
  }

  return (
    <div className="rt-pc-holo rt-step rt-pc-mm-wrap" data-testid="pc-minimap-rooms">
      <div className="rt-step rt-pc-mm">
        <div className="rt-pc-mm__head">
          <span className="rt-arcade rt-pc-mm__tag">MAP</span>
          <span className="rt-arcade rt-pc-mm__room" data-testid="pc-minimap-room-count">
            ROOM {currentRoomNum}/{rooms.length}
          </span>
        </div>

        <svg
          className="rt-pc-mm__svg"
          viewBox={`0 0 ${layout.viewW} ${layout.viewH}`}
          style={{ width: `calc(${layout.viewW} * var(--pc-u))`, height: `calc(${layout.viewH} * var(--pc-u))` }}
          role="img"
          aria-label={`방 미니맵 (${currentRoomNum}/${rooms.length})`}
        >
          <g stroke="#7C86AD" strokeWidth="3">
            {layout.lines.map((ln) => (
              <line key={ln.key} x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} />
            ))}
          </g>

          {rooms.map((r) => {
            const p = layout.posById.get(r.id)!;
            const isCurrent = room !== undefined && r.id === room;
            const isBossCell = Boolean(r.goal && (hasBoss || rooms.some((n) => n.goal)));
            const isLockedOrBoss = Boolean(r.locked || isBossCell);

            if (isCurrent) {
              return (
                <g key={r.id} data-testid={`pc-room-cell-${r.id}`} data-state="current">
                  <rect
                    x={p.x}
                    y={p.y}
                    width={layout.CELL_W}
                    height={layout.CELL_H}
                    fill="#2A1240"
                    stroke="#E04FF0"
                    strokeWidth="3"
                  />
                  <rect
                    x={p.x + layout.CELL_W / 2 - 4}
                    y={p.y + layout.CELL_H / 2 - 4}
                    width="8"
                    height="8"
                    fill="#FFFFFF"
                  />
                </g>
              );
            }

            if (r.done) {
              return (
                <g key={r.id} data-testid={`pc-room-cell-${r.id}`} data-state="done">
                  <rect
                    x={p.x}
                    y={p.y}
                    width={layout.CELL_W}
                    height={layout.CELL_H}
                    fill="#0F1A3A"
                    stroke="#B6F23A"
                    strokeWidth="2"
                  />
                  <text
                    x={p.x + layout.CELL_W / 2}
                    y={p.y + layout.CELL_H / 2 + 4}
                    fill="#B6F23A"
                    fontFamily="Press Start 2P, monospace"
                    fontSize="9"
                    textAnchor="middle"
                  >
                    OK
                  </text>
                </g>
              );
            }

            if (isLockedOrBoss) {
              return (
                <g key={r.id} data-testid={`pc-room-cell-${r.id}`} data-state={isBossCell ? 'boss' : 'locked'}>
                  <rect
                    x={p.x}
                    y={p.y}
                    width={layout.CELL_W}
                    height={layout.CELL_H}
                    fill="#1A0A12"
                    stroke="#ff3d5a"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={p.x + layout.CELL_W / 2}
                    y={p.y + layout.CELL_H / 2 + 4}
                    fill="#ff3d5a"
                    fontFamily="Press Start 2P, monospace"
                    fontSize={isBossCell ? '8' : '9'}
                    textAnchor="middle"
                  >
                    {isBossCell ? 'BOSS' : 'LOCK'}
                  </text>
                </g>
              );
            }

            return (
              <g key={r.id} data-testid={`pc-room-cell-${r.id}`} data-state={r.warn ? 'warn' : 'unvisited'}>
                <rect
                  x={p.x}
                  y={p.y}
                  width={layout.CELL_W}
                  height={layout.CELL_H}
                  fill="#0F1A3A"
                  stroke={r.warn ? '#ff6b6b' : '#7C86AD'}
                  strokeWidth="2"
                />
                <text
                  x={p.x + layout.CELL_W / 2}
                  y={p.y + layout.CELL_H / 2 + 4}
                  fill={r.warn ? '#ff6b6b' : '#7C86AD'}
                  fontFamily="Press Start 2P, monospace"
                  fontSize="9"
                  textAnchor="middle"
                >
                  {r.warn ? '!' : '?'}
                </text>
              </g>
            );
          })}

          {portalMarker && (
            <rect
              x={portalMarker.x}
              y={portalMarker.y}
              width={portalMarker.w}
              height={portalMarker.h}
              fill="#FFD23F"
              data-testid="pc-minimap-portal-near"
            />
          )}
        </svg>

        <div className="rt-pc-mm__legend">
          <span>
            <i className="rt-pc-mm__dot rt-pc-mm__dot--me" />나
          </span>
          <span>
            <i className="rt-pc-mm__dot rt-pc-mm__dot--portal" />포탈
          </span>
          <span className="rt-pc-mm__legend-lock">■ 잠김</span>
        </div>
      </div>
    </div>
  );
}

function PcLinearMinimap({
  minimap,
  stageLabel,
  activeCompanion,
}: {
  minimap: MinimapSnapshot;
  stageLabel: string;
  activeCompanion: CompanionId | null;
}) {
  const len = minimap.length;
  const viewLeft = toPercent(minimap.view.left, len);
  const viewRight = toPercent(minimap.view.right, len);
  const viewWidth = Math.max(4, viewRight - viewLeft);
  const lucidPct = toPercent(minimap.lucidX, len);
  const companionPct = minimap.companionX !== null ? toPercent(minimap.companionX, len) : null;
  const companionColor = activeCompanion ? COMPANION_COLORS[activeCompanion] : '#F2C14E';

  return (
    <div className="rt-pc-holo rt-step rt-pc-mm-wrap" data-testid="pc-minimap-linear">
      <div className="rt-step rt-pc-mm rt-pc-mm--linear">
        <div className="rt-pc-mm__head">
          <span className="rt-arcade rt-pc-mm__tag">MAP</span>
          <span className="rt-arcade rt-pc-mm__stage">{stageLabel.toUpperCase()}</span>
        </div>

        <div className="rt-pc-mm__track" role="img" aria-label={`스테이지 ${stageLabel} 미니맵`}>
          <div className="rt-pc-mm__ground" aria-hidden="true" />
          <div
            className="rt-pc-mm__viewport"
            style={{ left: `${viewLeft}%`, width: `${viewWidth}%` }}
            aria-hidden="true"
          />
          {minimap.markers.map((marker, idx) => {
            const left = toPercent(marker.x, len);
            if (marker.kind === 'gate') {
              if (marker.cleared) return null;
              return (
                <span
                  key={`gate-${idx}-${marker.x}`}
                  className="rt-pc-mm__marker rt-pc-mm__marker--gate"
                  style={{ left: `${left}%` }}
                  aria-hidden="true"
                />
              );
            }
            if (marker.kind === 'goal') {
              return (
                <span
                  key={`goal-${idx}-${marker.x}`}
                  className="rt-pc-mm__marker rt-pc-mm__marker--goal"
                  style={{ left: `${left}%` }}
                  aria-hidden="true"
                />
              );
            }
            return (
              <span
                key={`wave-${idx}-${marker.x}`}
                className={`rt-pc-mm__marker rt-pc-mm__marker--wave ${marker.cleared ? 'is-cleared' : ''}`.trim()}
                style={{ left: `${left}%` }}
                aria-hidden="true"
              />
            );
          })}
          {minimap.enemies.map((ex, idx) => (
            <span
              key={`enemy-${idx}`}
              className="rt-pc-mm__blip rt-pc-mm__blip--enemy"
              style={{ left: `${toPercent(ex, len)}%` }}
              aria-hidden="true"
            />
          ))}
          {companionPct !== null && (
            <span
              className="rt-pc-mm__blip rt-pc-mm__blip--companion"
              style={{ left: `${companionPct}%`, background: companionColor }}
              aria-hidden="true"
            />
          )}
          <span
            className="rt-pc-mm__blip rt-pc-mm__blip--lucid"
            style={{ left: `${lucidPct}%` }}
            aria-hidden="true"
          />
        </div>

        <div className="rt-pc-mm__legend">
          <span>
            <i className="rt-pc-mm__dot rt-pc-mm__dot--me" />나
          </span>
          <span>
            <i className="rt-pc-mm__dot" style={{ background: companionColor }} />동료
          </span>
          <span className="rt-pc-mm__legend-lock">■ 적</span>
        </div>
      </div>
    </div>
  );
}

export function PcBattleHud({
  hud,
  stageLabel,
  waveLabel = null,
  objective = null,
  activeCompanion,
  cooldowns,
  disabledButtons,
  lockedButtons,
  buffHidden,
  ultimateReady,
  ultimateDisabled,
  healPack,
  paused,
  hideStageOverlays = false,
  activeHint = null,
  previewLostFloat = false,
  onInput,
  onHeal,
  supplies = [],
  onUseSupply,
  onPauseClick,
}: PcBattleHudProps) {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const iconsBaseUrl = `${normalizedBase}adventure/ui/icons_v2/`;
  const tiltIconUrl = `${normalizedBase}assets/ui/dots/tilt.png`;

  const lockedSet = useMemo(() => new Set<ButtonId>(lockedButtons), [lockedButtons]);
  const blockedSet = useMemo(
    () => new Set<ButtonId>([...disabledButtons, ...lockedButtons]),
    [disabledButtons, lockedButtons],
  );

  const activePointersRef = useRef<Map<number, ButtonId>>(new Map());
  const [pressedMap, setPressedMap] = useState<Partial<Record<ButtonId, boolean>>>({});

  const syncPressed = useCallback(() => {
    const next: Partial<Record<ButtonId, boolean>> = {};
    for (const btn of activePointersRef.current.values()) next[btn] = true;
    setPressedMap(next);
  }, []);

  useEffect(() => {
    if (!paused || activePointersRef.current.size === 0) return;
    const held = Array.from(activePointersRef.current.values());
    activePointersRef.current.clear();
    setPressedMap({});
    for (const button of held) {
      onInput({ kind: 'button', button, phase: 'cancel' });
    }
  }, [paused, onInput]);

  // 4-2 넘침 -1 연출
  const questLost = hud?.questLost ?? 0;
  const prevLostRef = useRef(questLost);
  const [lostFloating, setLostFloating] = useState(false);
  useEffect(() => {
    const prev = prevLostRef.current;
    prevLostRef.current = questLost;
    if (questLost > prev) {
      setLostFloating(true);
      const timer = window.setTimeout(() => setLostFloating(false), LOST_FLOAT_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [questLost]);

  const handleSlotDown =
    (button: ButtonId, isBlocked: boolean) => (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (paused || isBlocked) return;
      e.preventDefault();
      activePointersRef.current.set(e.pointerId, button);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // jsdom ignore
      }
      syncPressed();
      onInput({ kind: 'button', button, phase: 'press' });
    };

  const handleSlotEnd =
    (button: ButtonId, phase: 'release' | 'cancel') => (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (activePointersRef.current.get(e.pointerId) !== button) return;
      e.preventDefault();
      activePointersRef.current.delete(e.pointerId);
      syncPressed();
      onInput({ kind: 'button', button, phase });
    };

  // 왼쪽 위: 활성 버프만 최대 3칸
  const activeBuffChips = useMemo<ActiveBuffChip[]>(() => {
    const chips: ActiveBuffChip[] = [];
    const tilt = hud?.tilt ?? null;
    if (tilt && tilt.buff && tilt.buffLeft > 0) {
      const meta = TILT_BUFF_META[tilt.buff];
      chips.push({
        key: `tilt-${tilt.buff}`,
        iconSrc: `${iconsBaseUrl}${meta.icon}`,
        color: meta.color,
        secondsText: `${Math.max(1, Math.ceil(tilt.buffLeft / 1000))}s`,
        label: meta.label,
      });
    } else if (hud?.buff && hud.buff.remainingMs > 0) {
      chips.push({
        key: 'cmd-buff',
        iconSrc: `${iconsBaseUrl}buff_attack.png`,
        color: '#FFD23F',
        secondsText: `${Math.max(1, Math.ceil(hud.buff.remainingMs / 1000))}s`,
        label: '버프',
      });
    }

    if (hud?.statusEffects) {
      for (const eff of hud.statusEffects) {
        if (chips.length >= 3) break;
        if (eff.kind !== 'buff' || eff.remainingMs <= 0) continue;
        if (chips.some((c) => c.key === `st-${eff.id}`)) continue;
        // 이미 cmd-buff로 표시된 기본 공격 버프 중복 방지
        if (chips.length > 0 && eff.id.includes('buff')) continue;
        const iconName = eff.id.includes('speed')
          ? 'buff_speed.png'
          : eff.id.includes('charge')
            ? 'buff_charge.png'
            : 'buff_attack.png';
        const color = eff.id.includes('speed')
          ? '#8A6BFF'
          : eff.id.includes('charge')
            ? '#45E0C0'
            : '#FFD23F';
        chips.push({
          key: `st-${eff.id}`,
          iconSrc: `${iconsBaseUrl}${iconName}`,
          color,
          secondsText: `${Math.max(1, Math.ceil(eff.remainingMs / 1000))}s`,
          label: eff.id,
        });
      }
    }
    return chips.slice(0, 3);
  }, [hud, iconsBaseUrl]);

  const hp = hud ? hud.lucid.hp : 100;
  const hpMax = hud ? Math.max(1, hud.lucid.hpMax) : 100;
  const hpFilled = Math.ceil((Math.max(0, Math.min(hp, hpMax)) / hpMax) * GAUGE_BLOCK_COUNT);
  const spValue = hud?.sp?.value ?? 0;
  const spMax = hud?.sp?.max ?? 100;
  const spFilled = Math.floor((Math.max(0, Math.min(spValue, spMax)) / Math.max(1, spMax)) * GAUGE_BLOCK_COUNT);
  const spFull = ultimateReady || (spMax > 0 && spValue >= spMax);

  const currencyStr = String(Math.max(0, Math.floor(hud?.currencyGained ?? 0))).padStart(6, '0');
  const resolvedObjective: StageObjectiveSnapshot | null =
    objective ??
    hud?.objective ??
    (waveLabel ? { id: 'fallback_wave', icon: 'wave', text: waveLabel, step: 1, steps: 1 } : null);
  const showLostBadge = Boolean(resolvedObjective && (lostFloating || previewLostFloat));

  const hasRooms = Boolean(hud?.rooms && hud.rooms.length > 0);
  const hasLinearMinimap = Boolean(!hasRooms && hud?.minimap && hud.minimap.length > 0);

  const healCdMs = healPack ? Math.max(0, healPack.cooldownRemainingMs) : 0;
  const healCooling = healCdMs > 0;
  const healAvailable = healPack ? Math.max(0, Math.floor(healPack.availableUses)) : 0;
  const healDisabled = paused || healAvailable <= 0 || healCooling || Boolean(healPack?.pending);

  const visibleSkillSlots = useMemo(
    () => SKILL_SLOTS.filter((s) => !(s.id === 'buff' && buffHidden)),
    [buffHidden],
  );

  const renderSlot = (slot: PcSlotSpec) => {
    const isUltimate = slot.id === 'ultimate';
    const isLocked = lockedSet.has(slot.id);
    const isDisabled = isUltimate
      ? !isLocked && (ultimateDisabled || !ultimateReady)
      : !isLocked && blockedSet.has(slot.id);
    const isBlocked = isLocked || isDisabled;

    const rawCd = !isUltimate ? cooldowns[slot.id as CooldownButtonId] : undefined;
    const tiltCdMs = slot.id === 'buff' && hud?.tilt ? Math.max(0, hud.tilt.cd) : 0;
    const remainingMs = Math.max(rawCd ? Math.max(0, rawCd.remainingMs) : 0, tiltCdMs);
    const isCooling = !isLocked && slot.supportsCooldown && remainingMs > 0;
    const isTiltBuff = slot.id === 'buff' && Boolean(hud?.tilt);
    const activeTiltKind: TiltBuffKind | null =
      isTiltBuff && hud?.tilt?.buff && hud.tilt.buffLeft > 0 ? hud.tilt.buff : null;

    const accentColor = activeTiltKind ? TILT_BUFF_META[activeTiltKind].color : slot.color;
    const iconSrc = isTiltBuff
      ? activeTiltKind
        ? `${iconsBaseUrl}${TILT_BUFF_META[activeTiltKind].icon}`
        : tiltIconUrl
      : `${iconsBaseUrl}${slot.iconFile}`;

    const isReadyGlow = isUltimate && ultimateReady && !isBlocked;
    const isHinted = Boolean(activeHint?.show && activeHint.target === slot.id);

    const slotCls = [
      'rt-pc-slot',
      slot.size === 'small' ? 'rt-pc-slot--small' : '',
      slot.size === 'big' ? 'rt-pc-slot--big' : '',
      pressedMap[slot.id] ? 'is-pressed' : '',
      isLocked ? 'is-locked' : '',
      isDisabled ? 'is-disabled' : '',
      isReadyGlow ? 'is-ready' : '',
      isHinted ? 'is-hinted' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <button
        key={slot.id}
        type="button"
        className={slotCls}
        style={{ '--slot-c': accentColor } as CSSProperties}
        aria-label={isLocked ? `${slot.ariaLabel} (잠김)` : slot.ariaLabel}
        aria-disabled={isBlocked || undefined}
        disabled={isBlocked}
        data-testid={`pc-slot-${slot.id}`}
        data-action={slot.id}
        data-locked={isLocked ? 'true' : undefined}
        data-ready={isReadyGlow ? 'true' : undefined}
        data-sfx="none"
        onPointerDown={handleSlotDown(slot.id, isBlocked)}
        onPointerUp={handleSlotEnd(slot.id, 'release')}
        onPointerCancel={handleSlotEnd(slot.id, 'cancel')}
      >
        <span className="rt-arcade rt-pc-slot__key" aria-hidden="true">
          {slot.keycap}
        </span>
        <span className="rt-step rt-pc-slot__fr" aria-hidden="true">
          <span className="rt-step rt-pc-slot__in">
            {isLocked ? (
              <span className="rt-pc-slot__lock">{LOCK_ICON}</span>
            ) : (
              <img
                src={iconSrc}
                alt=""
                className={`rt-pc-slot__img ${isTiltBuff && !activeTiltKind ? 'rt-pc-slot__img--tilt' : ''}`.trim()}
                draggable={false}
              />
            )}
            {isCooling && (
              <span
                className="rt-arcade rt-pc-slot__cool"
                data-testid={`pc-slot-cd-${slot.id}`}
                aria-label={`쿨타임 ${(remainingMs / 1000).toFixed(1)}초`}
              >
                {formatCooldownSec(remainingMs)}
              </span>
            )}
          </span>
        </span>
        <span className="rt-pc-slot__nm">{slot.label}</span>
      </button>
    );
  };

  void TILT_BUFF_CD_TOTAL_MS;

  return (
    <div className="rt-pc-hud" data-testid="pc-battle-hud" aria-label="PC 전투 HUD">
      {/* 가운데 위: 보스바 */}
      {hud?.boss && !hideStageOverlays ? <PcBossBar boss={hud.boss} /> : null}

      {/* 왼쪽 위: 활성 버프 아이콘 (최대 3칸) */}
      {activeBuffChips.length > 0 && (
        <div className="rt-pc-buffs" data-testid="pc-buff-bar" aria-label="활성 버프">
          {activeBuffChips.map((chip) => (
            <div
              key={chip.key}
              className="rt-step rt-pc-buff"
              style={{ '--buff-c': chip.color } as CSSProperties}
              data-testid="pc-buff-item"
              aria-label={`${chip.label} ${chip.secondsText}`}
            >
              <div className="rt-step rt-pc-buff__in">
                <img src={chip.iconSrc} alt="" className="rt-pc-buff__img" draggable={false} />
                <span className="rt-arcade rt-pc-buff__sec">{chip.secondsText}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 오른쪽 위: 스테이지 목표 · 코인 · ESC 한 줄 + 아래 미니맵 */}
      <div className="rt-pc-topright" data-testid="pc-topright">
        <div className="rt-pc-topright__row">
          {resolvedObjective ? (
            <StageObjectivePanel
              objective={resolvedObjective}
              variant="pc"
              questLostFloat={showLostBadge}
              testId="pc-quest-chip"
            />
          ) : null}

          <div className="rt-step rt-glass rt-pc-chip rt-pc-chip--coin" data-testid="pc-coin-chip">
            <span className="rt-arcade rt-pc-coin">
              <small>COIN</small>
              {currencyStr}
            </span>
          </div>

          <button
            type="button"
            className="rt-step rt-glass rt-pc-chip rt-pc-esc"
            data-testid="pc-pause-btn"
            aria-label="일시정지 (ESC)"
            onClick={onPauseClick}
          >
            <span className="rt-arcade">ESC ⏸</span>
          </button>
        </div>

        {!hideStageOverlays && hasRooms && hud?.rooms && (
          <PcZone4Minimap
            room={hud.room}
            rooms={hud.rooms}
            portalNear={hud.portals?.near ?? null}
            hasBoss={Boolean(hud.boss)}
          />
        )}

        {!hideStageOverlays && hasLinearMinimap && hud?.minimap && (
          <PcLinearMinimap
            minimap={hud.minimap}
            stageLabel={stageLabel}
            activeCompanion={activeCompanion}
          />
        )}
      </div>

      {/* 튜토리얼 / 합류 안내 말풍선 (있을 때만 상단 아래에 표시, 하단 중앙 비움 유지) */}
      {activeHint && activeHint.show && !hideStageOverlays && (
        <div
          className="rt-step rt-glass rt-pc-hint"
          role="status"
          aria-live="polite"
          data-testid="battle-hint-bubble"
          data-hint-target={activeHint.target}
        >
          <span className="rt-pc-hint__dot" aria-hidden="true" />
          <span>{activeHint.text}</span>
        </div>
      )}

      {/* 왼쪽 아래: 이동기(SHIFT·ALT) + HP/SP + 회복(E) */}
      <div className="rt-pc-bottomleft" data-testid="pc-bottomleft">
        <div className="rt-pc-mobility" role="group" aria-label="이동기">
          {MOBILITY_SLOTS.map(renderSlot)}
        </div>

        <div className="rt-pc-holo rt-step rt-pc-player-wrap">
          <div className="rt-step rt-glass rt-pc-player">
            <div className="rt-pc-player__bars">
              <div className="rt-pc-player__head">
                <b className="rt-pc-player__name">루시드</b>
              </div>

              <div className="rt-pc-player__row" aria-label={`체력 ${Math.round(hp)}/${Math.round(hpMax)}`}>
                <span className="rt-arcade rt-pc-player__lab rt-pc-player__lab--hp">HP</span>
                <div className="rt-pc-gauge rt-pc-gauge--hp" aria-hidden="true">
                  {Array.from({ length: GAUGE_BLOCK_COUNT }, (_, i) => (
                    <i key={i} className={`rt-pc-gauge__seg ${i < hpFilled ? 'is-on' : ''}`.trim()} />
                  ))}
                </div>
                <span className="rt-arcade rt-pc-player__num">
                  {Math.round(hp)}/{Math.round(hpMax)}
                </span>
              </div>

              <div className="rt-pc-player__row" aria-label={`SP ${Math.round(spValue)}/${Math.round(spMax)}`}>
                <span className="rt-arcade rt-pc-player__lab rt-pc-player__lab--sp">SP</span>
                <div className="rt-pc-gauge rt-pc-gauge--sp" aria-hidden="true">
                  {Array.from({ length: GAUGE_BLOCK_COUNT }, (_, i) => (
                    <i key={i} className={`rt-pc-gauge__seg ${i < spFilled ? 'is-on' : ''}`.trim()} />
                  ))}
                </div>
                <span className={`rt-arcade rt-pc-player__num ${spFull ? 'is-max' : ''}`.trim()}>
                  {spFull ? 'MAX' : `${Math.round(spValue)}/${Math.round(spMax)}`}
                </span>
              </div>
            </div>

            {healPack && (
              <button
                type="button"
                className={`rt-pc-heal ${healDisabled ? 'is-disabled' : ''}`.trim()}
                aria-label={`회복팩 (E, 남은 사용 ${healAvailable}회)`}
                aria-disabled={healDisabled || undefined}
                disabled={healDisabled}
                data-testid="pc-heal-btn"
                data-action="heal"
                data-sfx="none"
                onClick={onHeal}
              >
                <span className="rt-step rt-pc-heal__fr" aria-hidden="true">
                  <span className="rt-step rt-pc-heal__in">
                    <HealPackIcon size={32} className="rt-pc-heal__img" />
                    {healCooling && (
                      <span className="rt-arcade rt-pc-slot__cool" data-testid="pc-heal-cooldown">
                        {formatCooldownSec(healCdMs)}
                      </span>
                    )}
                  </span>
                </span>
                <span className="rt-arcade rt-pc-heal__key" aria-hidden="true">
                  E
                </span>
                <span className="rt-arcade rt-pc-heal__cnt" data-testid="pc-heal-count" aria-hidden="true">
                  ×{healAvailable}
                </span>
              </button>
            )}

            {supplies.map((item) => {
              const disabled = isSupplyDisabled(item, paused);
              const active = item.activeRemainingMs > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`rt-pc-heal rt-pc-supply ${disabled && !active ? 'is-disabled' : ''} ${
                    active ? 'is-active' : ''
                  }`.trim()}
                  style={{ '--rt-supply-color': item.color } as CSSProperties}
                  aria-label={`${item.label} 보급품 (${item.key}, 남은 사용 ${item.availableUses}회)`}
                  aria-disabled={disabled || undefined}
                  disabled={disabled}
                  data-testid={`pc-supply-${item.id}`}
                  data-sfx="none"
                  onClick={() => onUseSupply?.(item.id)}
                >
                  <span className="rt-step rt-pc-heal__fr" aria-hidden="true">
                    <span className="rt-step rt-pc-heal__in">
                      <img
                        src={getShopIconUrl(item.iconFile)}
                        alt=""
                        width={32}
                        height={32}
                        className="rt-shop-pixel-icon rt-pc-heal__img"
                        draggable={false}
                      />
                      {active && (
                        <span className="rt-arcade rt-pc-slot__cool">
                          {formatCooldownSec(item.activeRemainingMs)}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="rt-arcade rt-pc-heal__key" aria-hidden="true">
                    {item.key}
                  </span>
                  <span className="rt-arcade rt-pc-heal__cnt" aria-hidden="true">
                    ×{item.availableUses}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 오른쪽 아래: 스킬 (A/S/D/Q 84px + F 104px, 기본공격 없음, 동료 이름 없음) */}
      <div className="rt-pc-skills" role="group" aria-label="전투 스킬" data-testid="pc-skill-bar">
        {visibleSkillSlots.map(renderSlot)}
      </div>
    </div>
  );
}
