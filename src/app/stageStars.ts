/**
 * 스테이지 별점 (2026-12-17 인선 확정)
 * ★1 클리어 · ★2 남은 체력 기준 이상 · ★3 기준 시간 안에 클리어.
 * 조건은 서로 독립이다(체력만 못 채워도 시간 별은 받는다). 적당히만 해도 별 3개가 나오게 넉넉히 잡는다.
 * 시간은 일시정지·대화·튜토리얼 연출을 뺀 실제 전투 시간.
 */
export interface StageStarRule {
  /** 남은 체력 비율 기준 (0~1) */
  hpRatio: number;
  /** 기준 시간(초) */
  timeSec: number;
  /**
   * 버티기 스테이지(5-5): 체력·시간 대신 동시에 열려 있던 균열 수의 최고치로 매긴다.
   * [★2 상한, ★3 상한]
   */
  maxCracks?: readonly [number, number];
}

const DEFAULT_RULE: StageStarRule = { hpRatio: 0.4, timeSec: 180 };

/** 스테이지별 기준. 자동 플레이 기록의 약 3~4배 + 이동 요소를 반영한 임시값(플레이 기록 보고 조정). */
export const STAGE_STAR_RULES: Record<string, StageStarRule> = {
  stage_1_1: { hpRatio: 0.4, timeSec: 180 },
  // 위아래로 흩어진 적 + 사다리 이동, 자동 플레이도 체력 37%로 끝남
  stage_1_2: { hpRatio: 0.3, timeSec: 180 },
  // 자동 플레이 36초(무피격)
  stage_2_1: { hpRatio: 0.4, timeSec: 150 },
  stage_3_1: { hpRatio: 0.4, timeSec: 180 },
  stage_3_2: { hpRatio: 0.4, timeSec: 180 },
  stage_3_3: { hpRatio: 0.4, timeSec: 150 },
  // 4구역: 자동 플레이 45~111초, 방 이동이 있어 넉넉히
  stage_4_1: { hpRatio: 0.4, timeSec: 210 },
  stage_4_2: { hpRatio: 0.3, timeSec: 300 },
  stage_4_3: { hpRatio: 0.3, timeSec: 270 },
  stage_4_4: { hpRatio: 0.4, timeSec: 300 },
  // 보스: 자동 플레이도 체력 10%로 끝남
  stage_4_5: { hpRatio: 0.2, timeSec: 300 },
  // 5구역 초안: 플레이 테스트 후 조정
  stage_5_1: { hpRatio: 0.4, timeSec: 240 },
  stage_5_2: { hpRatio: 0.3, timeSec: 300 },
  stage_5_3: { hpRatio: 0.3, timeSec: 300 },
  stage_5_4: { hpRatio: 0.3, timeSec: 300 },
  // 루시드는 다치지 않고 180초를 버티면 끝나므로 균열 관리로 매긴다(15개 초과 = 패배)
  stage_5_5: { hpRatio: 0, timeSec: 0, maxCracks: [13, 10] },
};

export function getStageStarRule(stageId: string): StageStarRule {
  return STAGE_STAR_RULES[stageId] ?? DEFAULT_RULE;
}

export interface StageStarResult {
  stars: 0 | 1 | 2 | 3;
  cleared: boolean;
  hpOk: boolean;
  timeOk: boolean;
  hpRatio: number;
  activeMs: number;
  /** 균열 규칙 스테이지에서만. 전투 중 동시에 열려 있던 균열의 최고치. */
  cracksMax?: number;
  rule: StageStarRule;
}

export function computeStageStars(
  stageId: string,
  cleared: boolean,
  hpRatio: number,
  activeMs: number,
  cracksMax?: number,
): StageStarResult {
  const rule = getStageStarRule(stageId);
  const ratio = Math.max(0, Math.min(1, Number.isFinite(hpRatio) ? hpRatio : 0));
  if (rule.maxCracks) {
    // 값이 오지 않으면 별을 깎지 않는다(구버전 스테이지 파일이 캐시된 경우)
    const cracks = Number.isFinite(cracksMax) ? Math.max(0, Math.round(cracksMax as number)) : 0;
    const hpOk = cleared && cracks <= rule.maxCracks[0];
    const timeOk = cleared && cracks <= rule.maxCracks[1];
    const stars = (cleared ? 1 + (hpOk ? 1 : 0) + (timeOk ? 1 : 0) : 0) as 0 | 1 | 2 | 3;
    return { stars, cleared, hpOk, timeOk, hpRatio: ratio, activeMs, cracksMax: cracks, rule };
  }
  const hpOk = cleared && ratio + 1e-9 >= rule.hpRatio;
  const timeOk = cleared && activeMs <= rule.timeSec * 1000;
  const stars = (cleared ? 1 + (hpOk ? 1 : 0) + (timeOk ? 1 : 0) : 0) as 0 | 1 | 2 | 3;
  return { stars, cleared, hpOk, timeOk, hpRatio: ratio, activeMs, rule };
}

/** 1:48 형식 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
