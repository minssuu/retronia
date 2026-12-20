import type { CompanionId } from '@/shared/game-interface';
import { DEFAULT_BGM_VOLUME, normalizeBgmVolume } from '@/services';
import type { RoutePath } from '../router';

export type BgmTrackId =
  | 'home_log'
  | 'home_crack'
  | 'map_zone1'
  | 'map_zone2'
  | 'battle_zone1'
  | 'battle_zone2'
  | 'map_zone3'
  | 'battle_zone4'
  | 'login'
  | 'world'
  | 'shop'
  | 'upgrade'
  | 'restricted';

export const BGM_CROSSFADE_MS = 800;
export const BGM_MAX_GAIN = 0.5;
export const BGM_DUCK_FACTOR = 0.5;

export const BGM_TRACK_FILES: Record<BgmTrackId, string> = {
  home_log: 'home_log.mp3',
  home_crack: 'home_crack.mp3',
  map_zone1: 'map_zone1.mp3',
  map_zone2: 'map_zone2.mp3',
  battle_zone1: 'battle_zone1.mp3',
  battle_zone2: 'battle_zone2.mp3',
  map_zone3: 'map_zone3.mp3',
  battle_zone4: 'battle_zone4.mp3',
  login: 'login.mp3',
  world: 'world.mp3',
  shop: 'shop.mp3',
  upgrade: 'upgrade.mp3',
  restricted: 'restricted.mp3',
};

/**
 * 실제 배포된 음원 파일 유무.
 * world.mp3는 추후 음원이 추가되면 true로 켜면 자동으로 /world 전용 곡으로 재생된다.
 */
export const BGM_TRACK_AVAILABLE: Record<BgmTrackId, boolean> = {
  home_log: true,
  home_crack: true,
  map_zone1: true,
  map_zone2: true,
  battle_zone1: true,
  battle_zone2: true,
  map_zone3: true,
  battle_zone4: true,
  login: true,
  world: true,
  shop: true,
  upgrade: true,
  restricted: true,
};

export interface ResolveBgmTrackInput {
  route: RoutePath;
  featuredCompanion?: CompanionId | null;
  activeFieldZoneId?: string | null;
  stageId?: string | null;
  previousTrack?: BgmTrackId | null;
  worldTrackAvailable?: boolean;
}

export function getBgmTrackUrl(trackId: BgmTrackId, baseUrl?: string): string {
  const rawBase = baseUrl ?? (import.meta.env?.BASE_URL || '/');
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}assets/audio/bgm/${BGM_TRACK_FILES[trackId]}`;
}

/**
 * 라우트 · 대표 동행 · 필드 구역 · 전투 스테이지 → BGM 트랙 매핑.
 * - /login: login 곡 / /reset-password, /prologue: 무음(null)
 * - /home: 크랙이면 home_crack, 그 외(로그 포함) home_log
 * - /field: zone_2 → map_zone2, zone_3 → map_zone3, 그 외(zone_1) map_zone1
 * - /battle: stage_2_* → battle_zone2, stage_4_* → battle_zone4, 그 외 battle_zone1
 * - /world: 세계관 곡 'world' (인선 2026-12-19. 나중에 5구역 전체 지도에도 같은 곡)
 * - /shop: 상점 곡 'shop'
 * - /upgrade: 튜닝 랩 곡 'upgrade' (인선 2026-12-20)
 * - 기타 메뉴 화면: 직전 곡 유지(previousTrack)
 */
export function resolveBgmTrack({
  route,
  featuredCompanion = null,
  activeFieldZoneId = null,
  stageId = null,
  previousTrack = null,
  worldTrackAvailable = BGM_TRACK_AVAILABLE.world,
}: ResolveBgmTrackInput): BgmTrackId | null {
  if (route === '/login') {
    return 'login';
  }

  if (route === '/reset-password' || route === '/prologue') {
    return null;
  }

  if (route === '/home') {
    return featuredCompanion === 'crack' ? 'home_crack' : 'home_log';
  }

  if (route === '/field') {
    if (activeFieldZoneId === 'zone_2') return 'map_zone2';
    if (activeFieldZoneId === 'zone_3') return 'map_zone3';
    return 'map_zone1';
  }

  if (route === '/battle') {
    if (stageId?.startsWith('stage_2_')) return 'battle_zone2';
    if (stageId?.startsWith('stage_4_')) return 'battle_zone4';
    return 'battle_zone1';
  }

  if (route === '/world') {
    return worldTrackAvailable ? 'world' : previousTrack;
  }

  if (route === '/shop') {
    return 'shop';
  }

  if (route === '/upgrade') {
    return 'upgrade';
  }

  // /dev/* 등 메뉴 화면: 직전 곡 유지
  return previousTrack;
}

/**
 * 실제 BGM 출력 음량 계산:
 * - sound === false → 0
 * - sound === true → (bgmVolume / 100)^2 × 0.5 (기본 40 → 0.08)
 * - 전투 일시정지 메뉴(ducked === true) 시 추가 50% 감소
 */
export function computeBgmGain(
  bgmVolume: number = DEFAULT_BGM_VOLUME,
  soundEnabled = true,
  ducked = false,
): number {
  if (!soundEnabled) return 0;
  const clamped = normalizeBgmVolume(bgmVolume);
  const normalized = clamped / 100;
  const baseGain = normalized * normalized * BGM_MAX_GAIN;
  return ducked ? baseGain * BGM_DUCK_FACTOR : baseGain;
}
