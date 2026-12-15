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

const linesData = homeLinesJson as HomeLinesData;
const AFFECTION_CHECKPOINTS = [25, 50, 75, 100] as const;

export interface AffectionUnlockStatus {
  value: number;
  filledBlocks: number;
  hasPartialBlock: boolean;
  nextStoryNumber: number | null;
  remainingToNext: number;
  allUnlocked: boolean;
  statusText: string;
}

export function getAffectionUnlockStatus(rawValue: number | undefined): AffectionUnlockStatus {
  const value = Math.max(0, Math.min(100, Math.floor(rawValue ?? 0)));
  const filledBlocks = Math.floor(value / 5);
  const hasPartialBlock = value < 100 && value % 5 > 0;

  for (let i = 0; i < AFFECTION_CHECKPOINTS.length; i++) {
    const target = AFFECTION_CHECKPOINTS[i]!;
    if (value < target) {
      const remaining = target - value;
      return {
        value,
        filledBlocks,
        hasPartialBlock,
        nextStoryNumber: i + 1,
        remainingToNext: remaining,
        allUnlocked: false,
        statusText: `개인 스토리 #${i + 1} 해금까지 ♥ ${remaining}`,
      };
    }
  }

  return {
    value,
    filledBlocks: 20,
    hasPartialBlock: false,
    nextStoryNumber: null,
    remainingToNext: 0,
    allUnlocked: true,
    statusText: '모든 개인 스토리 해금',
  };
}

export function pickHomeLine(
  companionId: CompanionId,
  affection: number,
  previousLine?: string | null,
  randomFn: () => number = Math.random,
): string {
  const tiers = linesData.companions[companionId]?.tiers ?? [];
  const safeAff = Math.max(0, Math.min(100, Math.floor(affection)));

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

export function getHomeIllustrationUrl(
  companionId: CompanionId,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/home/${companionId}.png`;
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
