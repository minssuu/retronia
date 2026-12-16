export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface StickComputation {
  insideBounds: boolean;
  knobX: number;
  knobY: number;
  axisX: number;
  axisY: number;
}

export const STICK_DEADZONE = 0.2;
export const STICK_MAX_TRAVEL_RATIO = 0.54;

export function isPointInsideRect(clientX: number, clientY: number, rect: RectLike): boolean {
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

/**
 * 스틱 영역 내 포인터 좌표를 노브 오프셋 및 정규화된 (-1..1) 축 값으로 변환합니다.
 * - 영역(rect) 밖으로 이탈하면 축 0과 노브 원점 복귀를 반환합니다.
 * - 데드존(기본 0.2) 이내의 미세 흔들림은 0으로 정리합니다.
 */
export function computeStickFromPoint(
  clientX: number,
  clientY: number,
  rect: RectLike,
  deadzone = STICK_DEADZONE,
  /** false 면 원 밖으로 끌려 나가도 가장자리 방향으로 계속 입력 (누르고 있는 동안 유지) */
  requireInside = true,
): StickComputation {
  if (requireInside && !isPointInsideRect(clientX, clientY, rect)) {
    return { insideBounds: false, knobX: 0, knobY: 0, axisX: 0, axisY: 0 };
  }

  const radius = Math.max(1, Math.min(rect.width, rect.height) / 2);
  const maxOffset = radius * STICK_MAX_TRAVEL_RATIO;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  let dx = clientX - centerX;
  let dy = clientY - centerY;
  const dist = Math.hypot(dx, dy);

  if (dist > maxOffset && dist > 0) {
    dx = (dx / dist) * maxOffset;
    dy = (dy / dist) * maxOffset;
  }

  const rawX = maxOffset > 0 ? dx / maxOffset : 0;
  const rawY = maxOffset > 0 ? dy / maxOffset : 0;
  const mag = Math.hypot(rawX, rawY);

  if (mag < deadzone) {
    return { insideBounds: true, knobX: dx, knobY: dy, axisX: 0, axisY: 0 };
  }

  // Rescale [deadzone..1] to [0..1] smoothly while keeping direction
  const scaledMag = Math.min(1, (mag - deadzone) / (1 - deadzone));
  const axisX = Number(((rawX / mag) * scaledMag).toFixed(2));
  const axisY = Number(((rawY / mag) * scaledMag).toFixed(2));

  return {
    insideBounds: true,
    knobX: dx,
    knobY: dy,
    axisX: Math.max(-1, Math.min(1, axisX)),
    axisY: Math.max(-1, Math.min(1, axisY)),
  };
}
