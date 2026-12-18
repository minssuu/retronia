/**
 * 스틱 위로 점프 (인선 2026-12-17, 모바일 전용 — PC는 Alt 점프 유지)
 * - 스틱을 위쪽 또는 위 대각선(수평에서 약 30° 이상)으로 밀면 1단 점프, 떼면 해제
 *   대각선이면 좌우 이동은 축 입력으로 그대로 가므로 '점프 + 그 방향 이동'이 된다 (인선 2026-12-18)
 * - 공중에서 한 번 더 위로 올리면 그 순간 2단
 * - 위로 계속 유지하면 최고점 부근(약 0.28초)에서 자동 2단 (한 번만)
 * 점프 판정(1단/2단, 착지)은 게임 본편이 하고, 여기서는 점프 버튼 누름/뗌만 보낸다.
 */
export const STICK_JUMP_ENTER = 0.5; // 위쪽 성분 비율 sin(30°) — 위 대각선 포함
export const STICK_JUMP_EXIT = 0.35; // 이 아래로 내려가면 해제 (떨림 방지)
export const STICK_JUMP_MIN_MAG = 0.5;
export const STICK_JUMP_AUTO_MS = 280; // 점프 속도 800, 중력 2720 → 최고점 약 0.29초

export type StickJumpPhase = 'press' | 'release';

export interface StickJump {
  update(x: number, y: number): void;
  reset(): void;
}

export function createStickJump(
  emit: (phase: StickJumpPhase) => void,
  options: {
    autoMs?: number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (id: unknown) => void;
  } = {},
): StickJump {
  const autoMs = options.autoMs ?? STICK_JUMP_AUTO_MS;
  const setTimer = options.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id) => window.clearTimeout(id as number));
  let held = false;
  let timer: unknown = null;

  const stopTimer = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  return {
    update(x, y) {
      const mag = Math.hypot(x, y);
      const upRatio = mag > 0 ? -y / mag : 0;
      if (!held) {
        if (mag >= STICK_JUMP_MIN_MAG && upRatio >= STICK_JUMP_ENTER) {
          held = true;
          emit('press');
          // 계속 유지하면 최고점에서 자동 2단
          timer = setTimer(() => {
            timer = null;
            if (!held) return;
            emit('release');
            emit('press');
          }, autoMs);
        }
      } else if (mag < STICK_JUMP_MIN_MAG * 0.7 || upRatio < STICK_JUMP_EXIT) {
        held = false;
        stopTimer();
        emit('release');
      }
    },
    reset() {
      stopTimer();
      if (held) {
        held = false;
        emit('release');
      }
    },
  };
}
