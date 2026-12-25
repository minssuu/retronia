import type { CompanionId } from '@/shared/game-interface';
import type { StageRewardBase } from './save';

export const DEFAULT_STAGE_ID = 'stage_1_1';

export interface RawStageJson {
  stageId: string;
  title: string;
  background?: string;
  length?: number;
  rewards?: StageRewardBase;
  joinedCompanions?: CompanionId[];
  [key: string]: unknown;
}

export interface StageDefinition {
  stageId: string;
  chapter: number;
  stageNumber: number;
  shortLabel: string;
  title: string;
  background: string | null;
  length: number;
  waveEnemyCounts: number[];
  rewards: StageRewardBase;
  joinedCompanions: CompanionId[];
  raw: RawStageJson;
}

const stageModules = import.meta.glob<RawStageJson>('@data/stages/*.json', {
  eager: true,
  import: 'default',
});

function parseStageCoordinates(stageId: string): { chapter: number; stageNumber: number } {
  const match = /^stage_(\d+)_(\d+)$/.exec(stageId);
  if (!match) {
    return { chapter: Number.MAX_SAFE_INTEGER, stageNumber: Number.MAX_SAFE_INTEGER };
  }
  return {
    chapter: Number(match[1]),
    stageNumber: Number(match[2]),
  };
}

function extractWaveEnemyCounts(raw: RawStageJson): number[] {
  const waves = raw.waves;
  if (!waves || typeof waves !== 'object') return [];
  const entries = Object.entries(waves as Record<string, { enemies?: unknown[] }>);
  entries.sort(([a], [b]) => {
    const na = Number(a.replace(/\D+/g, '')) || 0;
    const nb = Number(b.replace(/\D+/g, '')) || 0;
    return na - nb || a.localeCompare(b);
  });
  return entries.map(([, w]) => (Array.isArray(w?.enemies) ? w.enemies.length : 0));
}

function normalizeStageDefinition(raw: RawStageJson): StageDefinition {
  const { chapter, stageNumber } = parseStageCoordinates(raw.stageId);
  // 표시 번호는 json의 label이 있으면 그것을 쓴다 (2026-12-18 1구역 개편: 내부 id는 그대로, 보이는 번호만 당김)
  const shortLabel = typeof raw.label === 'string' && raw.label.trim()
    ? raw.label.trim()
    : Number.isFinite(chapter) &&
    Number.isFinite(stageNumber) &&
    chapter !== Number.MAX_SAFE_INTEGER
      ? `${chapter}-${stageNumber}`
      : raw.stageId;

  return {
    stageId: raw.stageId,
    chapter,
    stageNumber,
    shortLabel,
    title: raw.title || shortLabel,
    background: typeof raw.background === 'string' && raw.background.trim() ? raw.background.trim() : null,
    length: typeof raw.length === 'number' && Number.isFinite(raw.length) ? raw.length : 0,
    waveEnemyCounts: extractWaveEnemyCounts(raw),
    rewards: {
      currency: raw.rewards?.currency ?? 0,
      ap: raw.rewards?.ap ?? 0,
      affection: raw.rewards?.affection ? { ...raw.rewards.affection } : {},
      itemIds: Array.isArray(raw.rewards?.itemIds) ? [...raw.rewards.itemIds] : [],
    },
    joinedCompanions: Array.isArray(raw.joinedCompanions) ? [...raw.joinedCompanions] : [],
    raw,
  };
}

const ALL_STAGES: StageDefinition[] = Object.values(stageModules)
  .filter((mod): mod is RawStageJson => Boolean(mod && typeof mod.stageId === 'string'))
  .map(normalizeStageDefinition)
  .sort((a, b) => a.chapter - b.chapter || a.stageNumber - b.stageNumber);

const STAGES_BY_ID = new Map<string, StageDefinition>(
  ALL_STAGES.map((stage) => [stage.stageId, stage]),
);

export function getAllStages(): readonly StageDefinition[] {
  return ALL_STAGES;
}

export function getStagesByChapter(chapter: number): StageDefinition[] {
  return ALL_STAGES.filter((stage) => stage.chapter === chapter);
}

export function getStageById(stageId: string | null | undefined): StageDefinition | null {
  if (!stageId) return null;
  return STAGES_BY_ID.get(stageId) ?? null;
}

export function getPreviousStageId(stageId: string): string | null {
  const { chapter, stageNumber } = parseStageCoordinates(stageId);
  if (
    !Number.isFinite(chapter) ||
    !Number.isFinite(stageNumber) ||
    chapter === Number.MAX_SAFE_INTEGER ||
    stageNumber === Number.MAX_SAFE_INTEGER
  ) {
    return null;
  }
  if (chapter === 1 && stageNumber === 1) return null;
  if (stageNumber > 1) {
    // 직전 번호 스테이지가 아직 미구현(예: 3-4)이면 같은 장의 바로 앞 구현 스테이지(예: 3-3)를 선행 조건으로 삼는다.
    const directPrev = `stage_${chapter}_${stageNumber - 1}`;
    if (STAGES_BY_ID.has(directPrev)) return directPrev;
    const prevInChapter = getStagesByChapter(chapter)
      .filter((s) => s.stageNumber < stageNumber)
      .at(-1);
    return prevInChapter ? prevInChapter.stageId : directPrev;
  }
  if (chapter > 1) {
    // 앞 장의 마지막 스테이지 (1장은 2026-12-18 개편으로 6개: 인트로 + 1-1~1-5)
    const last = getStagesByChapter(chapter - 1).at(-1);
    return last ? last.stageId : `stage_${chapter - 1}_5`;
  }
  return null;
}

export function getNextStage(stageId: string): StageDefinition | null {
  const index = ALL_STAGES.findIndex((stage) => stage.stageId === stageId);
  if (index < 0 || index + 1 >= ALL_STAGES.length) return null;
  return ALL_STAGES[index + 1] ?? null;
}

/**
 * 스테이지 해금 규칙:
 * - 1-1은 항상 열림
 * - 1-N (N >= 2)은 1-1과 직전 스테이지 1-(N-1)이 모두 clearedStages에 있어야 열림
 */
/**
 * 테스트 기간용: 앞 스테이지를 깨지 않아도 열어 두는 스테이지. (2026-12-17 인선 요청, 출시 전 비우기)
 * 구역 해금(isZoneUnlocked)도 이 목록의 스테이지가 있으면 열린다.
 */
// 자동 테스트(vitest)에서는 원래 해금 규칙을 검사하도록 비워 둔다.
export const TEST_OPEN_STAGES: readonly string[] =
  import.meta.env.MODE === 'test' ? [] : ['stage_1_2', 'stage_2_1', 'stage_3_1', 'stage_3_2', 'stage_3_3', 'stage_3_5', 'stage_4_1', 'stage_4_2', 'stage_4_3', 'stage_4_4', 'stage_4_5', 'stage_5_1', 'stage_5_2', 'stage_5_3', 'stage_5_4', 'stage_5_5'];

export function isStageUnlocked(stageId: string, clearedStages: readonly string[]): boolean {
  const stage = getStageById(stageId);
  if (!stage) return false;
  if (TEST_OPEN_STAGES.includes(stage.stageId)) return true;
  if (stage.stageId === DEFAULT_STAGE_ID) return true;
  if (!clearedStages.includes(DEFAULT_STAGE_ID)) return false;

  const prevId = getPreviousStageId(stage.stageId);
  return prevId !== null && clearedStages.includes(prevId);
}

/**
 * 전투 진입 시 전달할 동행 동료 목록:
 * - 1-1은 튜토리얼 구간이므로 로그 고정 동행
 * - 1-2 이후는 세이브의 합류 동료(party.joined)를 그대로 전달
 */
export function resolveStageCompanions(
  stageId: string,
  joinedCompanions: readonly CompanionId[],
): CompanionId[] {
  if (stageId === DEFAULT_STAGE_ID) {
    return ['log'];
  }
  return [...joinedCompanions];
}

export function getStageThumbnailUrl(
  background: string | null | undefined,
  baseUrl = import.meta.env.BASE_URL || '/',
): string | null {
  if (!background) return null;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/game/backgrounds/${background}.jpg`;
}
