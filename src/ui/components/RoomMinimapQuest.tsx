import { useEffect, useMemo, useRef, useState } from 'react';
import type { RoomMinimapNode, Zone4QuestSnapshot } from '@/shared/game-interface';

export interface RoomMinimapQuestProps {
  room?: string;
  rooms?: RoomMinimapNode[] | null;
  quest?: Zone4QuestSnapshot | null;
  questLost?: number;
  /** 보스 체력바가 표시 중일 때 겹치지 않도록 아래로 배치 */
  hasBoss?: boolean;
  /** DEV 미리보기용: -1 손실 배지를 고정 표시 */
  previewLostFloat?: boolean;
}

const CELL_W = 24;
const CELL_H = 18;
const GAP = 8;
const POP_DURATION_MS = 180;
const LOST_FLOAT_MS = 1200;

export function formatQuestTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function PixelCheckIcon() {
  return (
    <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true" className="rt-room-cell__icon">
      <path d="M1 4h2v2h1V5h1V4h1V3h1V2h1V1h1v2H8v1H7v1H6v1H5v1H3V6H2V5H1V4z" fill="currentColor" />
    </svg>
  );
}

function PixelLockIcon() {
  return (
    <svg width="8" height="10" viewBox="0 0 8 10" aria-hidden="true" className="rt-room-cell__icon">
      <path
        d="M2 4V2h1V1h2v1h1v2h1v5H1V4h1zm1 0h2V2H3v2zm0 2v2h2V6H3z"
        fill="currentColor"
      />
    </svg>
  );
}

function PixelCoinIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      aria-hidden="true"
      className={`rt-room-quest__coin ${filled ? 'rt-room-quest__coin--on' : ''}`.trim()}
    >
      <rect x="2" y="1" width="6" height="8" fill="currentColor" />
      <rect x="1" y="2" width="8" height="6" fill="currentColor" />
      {filled && <rect x="4" y="3" width="2" height="4" fill="#fff4b8" />}
    </svg>
  );
}

export function RoomMinimapQuest({
  room,
  rooms,
  quest = null,
  questLost = 0,
  hasBoss = false,
  previewLostFloat = false,
}: RoomMinimapQuestProps) {
  const prevCurRef = useRef<number | null>(null);
  const [curPopKey, setCurPopKey] = useState(0);
  const [curPopping, setCurPopping] = useState(false);

  const prevLostRef = useRef<number>(questLost);
  const [lostFloatKey, setLostFloatKey] = useState(0);
  const [lostFloating, setLostFloating] = useState(false);

  const currentCur = quest?.cur ?? null;

  useEffect(() => {
    if (currentCur === null) {
      prevCurRef.current = null;
      return;
    }
    const prev = prevCurRef.current;
    prevCurRef.current = currentCur;
    if (prev !== null && currentCur > prev) {
      setCurPopKey((k) => k + 1);
      setCurPopping(true);
      const timer = window.setTimeout(() => setCurPopping(false), POP_DURATION_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [currentCur]);

  useEffect(() => {
    const prev = prevLostRef.current;
    prevLostRef.current = questLost;
    if (questLost > prev) {
      setLostFloatKey((k) => k + 1);
      setLostFloating(true);
      const timer = window.setTimeout(() => setLostFloating(false), LOST_FLOAT_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [questLost]);

  const layout = useMemo(() => {
    if (!rooms || rooms.length === 0) return null;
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
    const width = cols * CELL_W + (cols - 1) * GAP;
    const height = rowsCount * CELL_H + (rowsCount - 1) * GAP;

    const byCoord = new Map<string, RoomMinimapNode>();
    for (const r of rooms) {
      byCoord.set(`${r.col},${r.row}`, r);
    }

    const links: Array<{ key: string; x: number; y: number; w: number; h: number; locked: boolean }> = [];
    for (const r of rooms) {
      const cx = (r.col - minCol) * (CELL_W + GAP);
      const cy = (r.row - minRow) * (CELL_H + GAP);
      const right = byCoord.get(`${r.col + 1},${r.row}`);
      if (right) {
        links.push({
          key: `h-${r.id}-${right.id}`,
          x: cx + CELL_W,
          y: cy + Math.floor(CELL_H / 2) - 1,
          w: GAP,
          h: 2,
          locked: Boolean(r.locked || right.locked),
        });
      }
      const down = byCoord.get(`${r.col},${r.row + 1}`);
      if (down) {
        links.push({
          key: `v-${r.id}-${down.id}`,
          x: cx + Math.floor(CELL_W / 2) - 1,
          y: cy + CELL_H,
          w: 2,
          h: GAP,
          locked: Boolean(r.locked || down.locked),
        });
      }
    }

    return { minCol, minRow, width, height, links };
  }, [rooms]);

  if (!rooms || rooms.length === 0 || !layout) {
    return null;
  }

  const showQuest = Boolean(quest && quest.kind !== 'boss');
  const showLost = lostFloating || previewLostFloat;

  return (
    <aside
      className={`rt-room-hud ${hasBoss ? 'rt-room-hud--below-boss' : ''}`.trim()}
      aria-label="방 미니맵 및 퀘스트"
      data-testid="room-minimap-hud"
      data-has-boss={hasBoss ? 'true' : 'false'}
    >
      <div className="rt-step rt-room-hud__panel">
        <div
          className="rt-room-map"
          style={{ width: layout.width, height: layout.height }}
          role="group"
          aria-label={`방 미니맵 (${rooms.length}개 방)`}
          data-testid="room-minimap-grid"
        >
          {layout.links.map((link) => (
            <span
              key={link.key}
              className={`rt-room-map__link ${link.locked ? 'rt-room-map__link--locked' : ''}`.trim()}
              style={{ left: link.x, top: link.y, width: link.w, height: link.h }}
              aria-hidden="true"
            />
          ))}

          {rooms.map((r) => {
            const isCurrent = room !== undefined && r.id === room;
            const left = (r.col - layout.minCol) * (CELL_W + GAP);
            const top = (r.row - layout.minRow) * (CELL_H + GAP);
            const classes = [
              'rt-room-cell',
              isCurrent ? 'rt-room-cell--current' : '',
              r.done ? 'rt-room-cell--done' : '',
              r.warn ? 'rt-room-cell--warn' : '',
              r.goal ? 'rt-room-cell--goal' : '',
              r.locked ? 'rt-room-cell--locked' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div
                key={r.id}
                className={classes}
                style={{ left, top, width: CELL_W, height: CELL_H }}
                data-testid={`room-cell-${r.id}`}
                data-current={isCurrent ? 'true' : undefined}
                data-done={r.done ? 'true' : undefined}
                data-warn={r.warn ? 'true' : undefined}
                data-goal={r.goal ? 'true' : undefined}
                data-locked={r.locked ? 'true' : undefined}
                data-remaining={r.remaining > 0 ? String(r.remaining) : undefined}
                aria-label={`방 ${r.id}${isCurrent ? ' (현재 위치)' : ''}${r.locked ? ' 잠김' : r.done ? ' 완료' : r.remaining > 0 ? ` 남은 몹 ${r.remaining}` : ''}${r.warn ? ' 넘침 경고' : ''}${r.goal ? ' 목표 열림' : ''}`}
              >
                {isCurrent && (
                  <span
                    className={`rt-room-cell__dot ${r.remaining > 0 || r.done ? 'rt-room-cell__dot--corner' : ''}`.trim()}
                    aria-hidden="true"
                  />
                )}
                {r.locked ? (
                  <PixelLockIcon />
                ) : r.done ? (
                  <PixelCheckIcon />
                ) : r.remaining > 0 ? (
                  <span className="rt-arcade rt-room-cell__count">{r.remaining}</span>
                ) : null}
              </div>
            );
          })}
        </div>

        {showQuest && quest && (
          <div
            className="rt-room-quest"
            data-testid="room-quest-counter"
            data-quest-kind={quest.kind}
          >
            {quest.kind === 'clearRooms' && (
              <>
                <span className="rt-room-quest__label">방 정리</span>
                <span
                  key={curPopKey}
                  className={`rt-arcade rt-room-quest__num ${curPopping ? 'rt-room-quest__num--pop' : ''}`.trim()}
                  data-testid="quest-counter-value"
                >
                  {quest.cur}/{quest.goal}
                </span>
              </>
            )}

            {quest.kind === 'kills' && (
              <>
                <span className="rt-room-quest__label">버그</span>
                <span
                  key={curPopKey}
                  className={`rt-arcade rt-room-quest__num ${curPopping ? 'rt-room-quest__num--pop' : ''}`.trim()}
                  data-testid="quest-counter-value"
                >
                  {quest.cur}/{quest.goal}
                </span>
              </>
            )}

            {quest.kind === 'keys' && (
              <>
                <span className="rt-room-quest__label">코인 키</span>
                <span
                  key={curPopKey}
                  className={`rt-arcade rt-room-quest__num ${curPopping ? 'rt-room-quest__num--pop' : ''}`.trim()}
                  data-testid="quest-counter-value"
                >
                  {quest.cur}/{quest.goal}
                </span>
                <span className="rt-room-quest__coins" aria-hidden="true" data-testid="quest-coin-slots">
                  {Array.from({ length: Math.max(1, quest.goal) }, (_, i) => (
                    <PixelCoinIcon key={i} filled={i < quest.cur} />
                  ))}
                </span>
              </>
            )}

            {quest.kind === 'floors' && (
              <>
                <span className="rt-room-quest__label">층</span>
                <span
                  key={curPopKey}
                  className={`rt-arcade rt-room-quest__num ${curPopping ? 'rt-room-quest__num--pop' : ''}`.trim()}
                  data-testid="quest-counter-value"
                >
                  {quest.cur}/{quest.goal}
                </span>
                {typeof quest.timer === 'number' && (
                  <span className="rt-room-quest__timer" data-testid="quest-timer-value">
                    <span className="rt-room-quest__timer-sep" aria-hidden="true">
                      ·
                    </span>
                    <span className="rt-room-quest__label">버티기</span>
                    <span className="rt-arcade rt-room-quest__timer-num">
                      {formatQuestTimer(quest.timer)}
                    </span>
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {showQuest && showLost && (
        <span
          key={`lost-${lostFloatKey}`}
          className={`rt-step rt-arcade rt-room-quest__lost ${previewLostFloat ? 'rt-room-quest__lost--static' : ''}`.trim()}
          data-testid="quest-lost-pop"
          aria-label="퀘스트 진행 1 감소"
        >
          -1
        </span>
      )}
    </aside>
  );
}
