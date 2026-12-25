import type { BossHudSnapshot } from '@/shared/game-interface';

export type BossTelegraphHint = 'jump' | 'duck' | 'dash' | 'purify' | 'parry' | 'warn';

export interface BossGimmickHud {
  label: string;
  progress?: number;
  urgent?: boolean;
}

export interface BossTelegraphHud {
  label: string;
  hint?: BossTelegraphHint;
}

/** 본편이 state 메시지에 실어 보내는 보스 정보 (1-5 서리 기사, 2-5 서버 골렘, 4-5 게임 오버, 5-5 NULL) */
export interface BossStateRaw {
  hp: number;
  hpMax: number;
  phase?: number;
  groggy?: boolean;
  x?: number;
  /** 0~1 과열/게이지 바 (선택) */
  overheat?: number | null;
  /** 보스 기믹 진행 안내 (선택) */
  gimmick?: BossGimmickHud | null;
  /** 보스 대기술·회피 힌트 배너 (선택) */
  telegraph?: BossTelegraphHud | null;
}

/** 웹 HUD로 전달되는 확장 보스 상태 (BossHudSnapshot과 100% 하위 호환) */
export interface BossHudState extends BossHudSnapshot {
  overheat?: number | null;
  gimmick?: BossGimmickHud | null;
  telegraph?: BossTelegraphHud | null;
}

const VALID_TELEGRAPH_HINTS = new Set<BossTelegraphHint>([
  'jump',
  'duck',
  'dash',
  'purify',
  'parry',
  'warn',
]);

interface BossInfo {
  name: string;
  /** 보스 부제 (선택) */
  subtitle?: string;
  /** 페이즈가 바뀌는 체력 비율 */
  phaseAt: number[];
}

/** 스테이지 키(본편 폴더 번호)별 보스 이름·페이즈 기준. 본편 수치와 맞춘다. */
const BOSS_INFO: Record<string, BossInfo> = {
  // 1-5 잠든 기사의 성 (본편 stage16): 체력 50%에서 그로기 후 2페이즈
  '16': { name: '서리 기사', phaseAt: [0.5] },
  // 2-5: 체력 40%에서 폭주(2페이즈)
  '25': { name: '서버 골렘', phaseAt: [0.4] },
  // 3-5 금서고: 체력 50%에서 2페이즈 (72%·36% 표지 철벽 방어 & 2층 사슬 앵커)
  '35': { name: '봉인된 금서 버그', subtitle: '금서고의 봉인 수호체', phaseAt: [0.5] },
  // 4-5 GAME OVER: 체력 66%·33%에서 다음 방으로 도망(방마다 패턴 변화)
  '45': { name: '게임 오버', phaseAt: [0.66, 0.33] },
  // 5-5 NULL: 체력 70% 아래로는 깎이지 않는다(버티기 보스전)
  '55': { name: 'NULL', phaseAt: [0.7] },
};

function clampUnit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normalizeGimmick(raw: BossGimmickHud | null | undefined): BossGimmickHud | undefined {
  if (!raw || typeof raw.label !== 'string') return undefined;
  const label = raw.label.trim();
  if (!label) return undefined;
  const gimmick: BossGimmickHud = { label };
  if (typeof raw.progress === 'number' && Number.isFinite(raw.progress)) {
    gimmick.progress = clampUnit(raw.progress);
  }
  if (raw.urgent) {
    gimmick.urgent = true;
  }
  return gimmick;
}

function normalizeTelegraph(raw: BossTelegraphHud | null | undefined): BossTelegraphHud | undefined {
  if (!raw || typeof raw.label !== 'string') return undefined;
  const label = raw.label.trim();
  if (!label) return undefined;
  const telegraph: BossTelegraphHud = { label };
  if (raw.hint && VALID_TELEGRAPH_HINTS.has(raw.hint)) {
    telegraph.hint = raw.hint;
  }
  return telegraph;
}

export function mapBossHud(
  stageKey: string,
  raw: BossStateRaw | null | undefined,
): BossHudState | null {
  const info = BOSS_INFO[stageKey];
  if (!info || !raw || !Number.isFinite(raw.hp) || !Number.isFinite(raw.hpMax) || raw.hpMax <= 0) {
    return null;
  }
  const phaseCount = info.phaseAt.length + 1;
  const mapped: BossHudState = {
    name: info.name,
    hp: Math.max(0, Math.round(raw.hp)),
    hpMax: Math.round(raw.hpMax),
    phase: Math.max(1, Math.min(phaseCount, Math.round(raw.phase ?? 1))),
    phaseCount,
    phaseAt: info.phaseAt,
    groggy: !!raw.groggy,
  };
  if (typeof raw.overheat === 'number' && Number.isFinite(raw.overheat)) {
    mapped.overheat = clampUnit(raw.overheat);
  }
  const gimmick = normalizeGimmick(raw.gimmick);
  if (gimmick) {
    mapped.gimmick = gimmick;
  }
  const telegraph = normalizeTelegraph(raw.telegraph);
  if (telegraph) {
    mapped.telegraph = telegraph;
  }
  return mapped;
}

export interface BossHudExtras {
  overheat: number | null;
  gimmick: BossGimmickHud | null;
  telegraph: BossTelegraphHud | null;
}

export function getBossHudExtras(
  boss: BossHudSnapshot | BossHudState | null | undefined,
): BossHudExtras {
  const ext = boss as BossHudState | null | undefined;
  const overheat =
    typeof ext?.overheat === 'number' && Number.isFinite(ext.overheat)
      ? clampUnit(ext.overheat)
      : null;
  const gimmick = normalizeGimmick(ext?.gimmick) ?? null;
  const telegraph = normalizeTelegraph(ext?.telegraph) ?? null;
  return { overheat, gimmick, telegraph };
}
