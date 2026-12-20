import type { BossHudSnapshot } from '@/shared/game-interface';

/** 본편이 state 메시지에 실어 보내는 보스 정보 (1-5 서리 기사, 2-5 서버 골렘) */
export interface BossStateRaw {
  hp: number;
  hpMax: number;
  phase?: number;
  groggy?: boolean;
  x?: number;
}

interface BossInfo {
  name: string;
  /** 페이즈가 바뀌는 체력 비율 */
  phaseAt: number[];
}

/** 스테이지 키(본편 폴더 번호)별 보스 이름·페이즈 기준. 본편 수치와 맞춘다. */
const BOSS_INFO: Record<string, BossInfo> = {
  // 1-5 잠든 기사의 성 (본편 stage16): 체력 50%에서 그로기 후 2페이즈
  '16': { name: '서리 기사', phaseAt: [0.5] },
  // 2-5: 체력 40%에서 폭주(2페이즈)
  '25': { name: '서버 골렘', phaseAt: [0.4] },
  // 4-5 GAME OVER: 체력 66%·33%에서 다음 방으로 도망(방마다 패턴 변화)
  '45': { name: '게임 오버', phaseAt: [0.66, 0.33] },
  // 5-5 NULL: 체력 70% 아래로는 깎이지 않는다(버티기 보스전)
  '55': { name: 'NULL', phaseAt: [0.7] },
};

export function mapBossHud(
  stageKey: string,
  raw: BossStateRaw | null | undefined,
): BossHudSnapshot | null {
  const info = BOSS_INFO[stageKey];
  if (!info || !raw || !Number.isFinite(raw.hp) || !Number.isFinite(raw.hpMax) || raw.hpMax <= 0) {
    return null;
  }
  const phaseCount = info.phaseAt.length + 1;
  return {
    name: info.name,
    hp: Math.max(0, Math.round(raw.hp)),
    hpMax: Math.round(raw.hpMax),
    phase: Math.max(1, Math.min(phaseCount, Math.round(raw.phase ?? 1))),
    phaseCount,
    phaseAt: info.phaseAt,
    groggy: !!raw.groggy,
  };
}
