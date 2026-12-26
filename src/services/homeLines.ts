import homeIllustrationsJson from '@data/home/illustrations.json';
import homeLinesJson from '@data/home/lines.json';
import type { CompanionId } from '@/shared/game-interface';
import { COMPANION_NAMES } from '@/ui/tokens';
import { DEFAULT_STAGE_ID, getAllStages, type StageDefinition } from './stages';

interface HomeLineTier {
  min: number;
  lines: string[];
}

interface HomeLinesData {
  companions: Partial<Record<CompanionId, { tiers: HomeLineTier[] }>>;
}

interface HomeIllustrationsData {
  stages: Array<{ stage: number; minAffection: number }>;
  available: Partial<Record<CompanionId, number[]>>;
}

const linesData = homeLinesJson as HomeLinesData;
const illustrationsData = homeIllustrationsJson as HomeIllustrationsData;

/** 호감도 4단계 기준 (1단계 0 · 2단계 30 · 3단계 60 · 4단계 100) */
export const AFFECTION_CHECKPOINTS = [0, 30, 60, 100] as const;

export const HOME_ILLUST_STAGES = [1, 2, 3, 4] as const;
export type HomeIllustStage = (typeof HOME_ILLUST_STAGES)[number];

/** 동료별 준비된 메인홈 일러스트 단계 표 (data/home/illustrations.json 단일 출처) */
export const HOME_ILLUSTRATION_AVAILABILITY: Partial<Record<CompanionId, readonly number[]>> =
  illustrationsData.available;

// 2026-12-17 인선 테스트용 임시 개방 — 정식 합류 연결 시 제거
export const TEST_OPEN_COMPANIONS: readonly CompanionId[] = ['log', 'crack'];

// 2026-12-17 인선 테스트용 임시 개방 — 정식 출시 전 false
export const TEST_UNLOCK_ALL_ILLUST = true;

export interface AffectionUnlockStatus {
  value: number;
  filledBlocks: number;
  hasPartialBlock: boolean;
  currentStage: HomeIllustStage;
  nextStageNumber: HomeIllustStage | null;
  remainingToNext: number;
  allUnlocked: boolean;
  statusText: string;
}

export interface HomeIllustStageCard {
  stage: HomeIllustStage;
  requiredAffection: number;
  unlocked: boolean;
  hasArt: boolean;
  selectable: boolean;
  selected: boolean;
  url: string | null;
}

function clampAffection(rawValue: number | undefined): number {
  return Math.max(0, Math.min(100, Math.floor(rawValue ?? 0)));
}

export function getStageRequiredAffection(stage: number): number {
  const index = Math.floor(stage) - 1;
  return AFFECTION_CHECKPOINTS[index] ?? 100;
}

export function getAffectionStage(rawValue: number | undefined): HomeIllustStage {
  const value = clampAffection(rawValue);
  let stage: HomeIllustStage = 1;
  for (let i = 0; i < AFFECTION_CHECKPOINTS.length; i++) {
    if (value >= AFFECTION_CHECKPOINTS[i]!) {
      stage = (i + 1) as HomeIllustStage;
    }
  }
  return stage;
}

export function hasHomeIllustration(companionId: CompanionId, stage: number): boolean {
  const available = HOME_ILLUSTRATION_AVAILABILITY[companionId];
  return Array.isArray(available) && available.includes(stage);
}

export function isHomeIllustrationUnlocked(
  companionId: CompanionId,
  affection: number | undefined,
  stage: number,
  unlockAllForTest: boolean = TEST_UNLOCK_ALL_ILLUST,
): boolean {
  if (!Number.isInteger(stage) || stage < 1 || stage > AFFECTION_CHECKPOINTS.length) {
    return false;
  }
  if (unlockAllForTest && hasHomeIllustration(companionId, stage)) {
    return true;
  }
  return clampAffection(affection) >= getStageRequiredAffection(stage);
}

export function canSelectHomeIllustration(
  companionId: CompanionId,
  affection: number | undefined,
  stage: number | 'wedding',
  unlockAllForTest: boolean = TEST_UNLOCK_ALL_ILLUST,
  isMarried: boolean = false,
): boolean {
  if (stage === 'wedding') {
    return isMarried;
  }
  if (!hasHomeIllustration(companionId, stage)) {
    return false;
  }
  return isHomeIllustrationUnlocked(companionId, affection, stage, unlockAllForTest);
}

/**
 * 저장된 선택 단계가 유효·해금 상태면 그대로 반환하고,
 * 없거나 잠겨 있거나 그림이 없으면 해금된 최고 단계가 아니라 1단계를 기본으로 반환합니다.
 * 1단계 그림도 없는 동료는 null을 반환합니다.
 */
export function resolveSelectedHomeIllustStage(
  companionId: CompanionId,
  affection: number | undefined,
  selectedStage?: number | 'wedding' | null,
  unlockAllForTest: boolean = TEST_UNLOCK_ALL_ILLUST,
  isMarried: boolean = false,
): HomeIllustStage | 'wedding' | null {
  if (selectedStage === 'wedding' && isMarried) {
    return 'wedding';
  }
  if (
    typeof selectedStage === 'number' &&
    canSelectHomeIllustration(companionId, affection, selectedStage, unlockAllForTest, isMarried)
  ) {
    return selectedStage as HomeIllustStage;
  }
  if (canSelectHomeIllustration(companionId, affection, 1, unlockAllForTest, isMarried)) {
    return 1;
  }
  return null;
}

export function getAffectionUnlockStatus(rawValue: number | undefined): AffectionUnlockStatus {
  const value = clampAffection(rawValue);
  const filledBlocks = Math.floor(value / 5);
  const hasPartialBlock = value < 100 && value % 5 > 0;
  const currentStage = getAffectionStage(value);

  for (let i = 0; i < AFFECTION_CHECKPOINTS.length; i++) {
    const target = AFFECTION_CHECKPOINTS[i]!;
    if (value < target) {
      const remaining = target - value;
      const nextStageNumber = (i + 1) as HomeIllustStage;
      return {
        value,
        filledBlocks,
        hasPartialBlock,
        currentStage,
        nextStageNumber,
        remainingToNext: remaining,
        allUnlocked: false,
        statusText: `${nextStageNumber}단계 해금까지 ♥ ${remaining}`,
      };
    }
  }

  return {
    value,
    filledBlocks: 20,
    hasPartialBlock: false,
    currentStage: 4,
    nextStageNumber: null,
    remainingToNext: 0,
    allUnlocked: true,
    statusText: '모든 단계 해금',
  };
}

export function pickHomeLine(
  companionId: CompanionId,
  affection: number,
  previousLine?: string | null,
  randomFn: () => number = Math.random,
): string {
  const tiers = linesData.companions[companionId]?.tiers ?? [];
  const safeAff = clampAffection(affection);

  let selectedTier: HomeLineTier | null = null;
  for (const tier of tiers) {
    if (tier.min <= safeAff && (!selectedTier || tier.min >= selectedTier.min)) {
      selectedTier = tier;
    }
  }

  const rawLines = selectedTier?.lines ?? [];
  if (rawLines.length === 0) {
    const name = COMPANION_NAMES[companionId];
    return `${name}와 함께 다음 모험을 준비해 볼까요?`;
  }

  const formatted = rawLines.map((line) => line.replace(/\{name\}/g, '루시드'));
  const candidates =
    formatted.length > 1 && previousLine
      ? formatted.filter((line) => line !== previousLine)
      : formatted;
  const pool = candidates.length > 0 ? candidates : formatted;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * pool.length);
  return pool[idx] ?? formatted[0]!;
}

export function getWeddingIllustrationUrl(
  companionId: CompanionId,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/home/${companionId}_wedding.webp`;
}

export function getHomeIllustrationUrl(
  companionId: CompanionId,
  stage: number | 'wedding' = 1,
  baseUrl = import.meta.env.BASE_URL || '/',
): string | null {
  if (stage === 'wedding') {
    return getWeddingIllustrationUrl(companionId, baseUrl);
  }
  if (!hasHomeIllustration(companionId, stage)) {
    return null;
  }
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/home/${companionId}_${stage}.webp`;
}

export function getCompanionIllustStageCards(
  companionId: CompanionId,
  affection: number | undefined,
  selectedStage?: number | 'wedding' | null,
  unlockAllForTest: boolean = TEST_UNLOCK_ALL_ILLUST,
  baseUrl = import.meta.env.BASE_URL || '/',
  isMarried: boolean = false,
): HomeIllustStageCard[] {
  const activeStage = resolveSelectedHomeIllustStage(
    companionId,
    affection,
    selectedStage,
    unlockAllForTest,
    isMarried,
  );
  return HOME_ILLUST_STAGES.map((stage) => {
    const hasArt = hasHomeIllustration(companionId, stage);
    const unlocked = isHomeIllustrationUnlocked(companionId, affection, stage, unlockAllForTest);
    const selectable = hasArt && unlocked;
    return {
      stage,
      requiredAffection: getStageRequiredAffection(stage),
      unlocked,
      hasArt,
      selectable,
      selected: activeStage === stage,
      url: hasArt ? getHomeIllustrationUrl(companionId, stage, baseUrl) : null,
    };
  });
}

export function getNextAdventureStage(clearedStages: readonly string[]): StageDefinition {
  const all = getAllStages();
  const clearedSet = new Set(clearedStages);
  const firstUncleared = all.find((stage) => !clearedSet.has(stage.stageId));
  if (firstUncleared) return firstUncleared;
  return all[all.length - 1] ?? {
    stageId: DEFAULT_STAGE_ID,
    chapter: 1,
    stageNumber: 1,
    shortLabel: '1-1',
    title: '1-1 무너지는 외벽',
    background: null,
    length: 0,
    waveEnemyCounts: [1, 2, 3, 4],
    rewards: { currency: 30, ap: 1, affection: {}, itemIds: [] },
    joinedCompanions: [],
    raw: { stageId: DEFAULT_STAGE_ID, title: '1-1 무너지는 외벽' },
  };
}
