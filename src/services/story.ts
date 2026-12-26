import prologueData from '@data/story/prologue.json';
import stage11StoryData from '@data/story/stage_1_1.json';
import weddingCacheData from '@data/story/wedding_cache.json';
import weddingCrackData from '@data/story/wedding_crack.json';
import weddingLogData from '@data/story/wedding_log.json';
import weddingTiltData from '@data/story/wedding_tilt.json';
import type { CompanionId } from '@/shared/game-interface';
import { COMPANION_COLORS, TOKENS } from '@/ui/tokens';

export type StorySpeaker =
  | 'lucid'
  | 'log'
  | 'crack'
  | 'cache'
  | 'tilt'
  | 'null_boss'
  | 'system'
  | 'narration';

export type StoryExpression = 'default' | 'smile' | 'surprised' | 'serious';
export type StoryEffect = 'glitch' | 'alarm' | 'shake' | 'flash';
export type StoryInputKind = 'realName';

export interface StoryLine {
  speaker: StorySpeaker;
  text: string;
  expression?: StoryExpression;
  effect?: StoryEffect;
  input?: StoryInputKind;
}

export interface StoryScript {
  background?: string;
  next?: string;
  lines: StoryLine[];
  /** 웨딩 컷씬에서 웨딩 일러스트 위에 뜨는 서약 두 마디 (lines = 화면 줄바꿈) */
  vow?: StoryVow[];
}

export interface StoryVow {
  speaker: StorySpeaker;
  lines: string[];
}

interface StoryFile {
  version: string;
  scripts: Record<string, StoryScript>;
}

export interface SpeakerDisplayMeta {
  name: string | null;
  color: string;
  tone: 'default' | 'system' | 'narration' | 'glitch';
}

const SPEAKER_META: Record<StorySpeaker, SpeakerDisplayMeta> = {
  lucid: { name: '루시드', color: TOKENS.color.lucid, tone: 'default' },
  log: { name: '로그', color: COMPANION_COLORS.log, tone: 'default' },
  crack: { name: '크랙', color: COMPANION_COLORS.crack, tone: 'default' },
  cache: { name: '캐시', color: COMPANION_COLORS.cache, tone: 'default' },
  tilt: { name: '틸트', color: COMPANION_COLORS.tilt, tone: 'default' },
  null_boss: { name: 'NULL', color: '#FF3E8A', tone: 'glitch' },
  system: { name: null, color: TOKENS.color.accentCyan, tone: 'system' },
  narration: { name: null, color: TOKENS.color.textSecondary, tone: 'narration' },
};

export function getSpeakerMeta(speaker: StorySpeaker): SpeakerDisplayMeta {
  return SPEAKER_META[speaker] ?? SPEAKER_META.narration;
}

const SPEAKER_PORTRAIT_FILES: Partial<Record<StorySpeaker, string>> = {
  log: 'assets/ui/home/log_1.webp',
  crack: 'assets/ui/home/crack_1.webp',
};

/** 전투 대화창 옆에 서는 픽셀 전신(스탠딩) 이미지. 없으면 대화창만 나온다. */
const SPEAKER_STANDEE_FILES: Partial<Record<StorySpeaker, string>> = {
  log: 'assets/ui/battle/log_face.webp',
};

export function getSpeakerStandeeUrl(
  speaker: StorySpeaker,
  baseUrl = import.meta.env.BASE_URL || '/',
): string | null {
  const rel = SPEAKER_STANDEE_FILES[speaker];
  if (!rel) return null;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${rel}`;
}

export function getSpeakerPortraitUrl(
  speaker: StorySpeaker,
  baseUrl = import.meta.env.BASE_URL || '/',
): string | null {
  const rel = SPEAKER_PORTRAIT_FILES[speaker];
  if (!rel) return null;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${rel}`;
}

const ALL_SCRIPTS: Record<string, StoryScript> = {
  ...(prologueData as unknown as StoryFile).scripts,
  ...(stage11StoryData as unknown as StoryFile).scripts,
  ...(weddingLogData as unknown as StoryFile).scripts,
  ...(weddingCrackData as unknown as StoryFile).scripts,
  ...(weddingCacheData as unknown as StoryFile).scripts,
  ...(weddingTiltData as unknown as StoryFile).scripts,
};

export function getStoryScript(scriptId: string): StoryScript | null {
  return ALL_SCRIPTS[scriptId] ?? null;
}

export function getWeddingScript(companionId: CompanionId): StoryScript | null {
  return getStoryScript(`wedding_${companionId}`);
}

export function getPrologueScript(): StoryScript {
  const script = getStoryScript('prologue');
  if (!script) {
    throw new Error('prologue.json에서 "prologue" 대본을 찾을 수 없습니다.');
  }
  return script;
}
