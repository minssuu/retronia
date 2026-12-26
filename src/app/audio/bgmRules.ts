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
  | 'home_cache'
  | 'home_tilt'
  | 'map_zone4'
  | 'battle_zone3'
  | 'battle_boss'
  | 'map_zone5'
  | 'battle_zone5'
  | 'battle_final'
  | 'result_clear'
  | 'result_fail'
  | 'restricted'
  | 'wedding';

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
  home_cache: 'home_cache.mp3',
  home_tilt: 'home_tilt.mp3',
  map_zone4: 'map_zone4.mp3',
  battle_zone3: 'battle_zone3.mp3',
  battle_boss: 'battle_boss.mp3',
  map_zone5: 'map_zone5.mp3',
  battle_zone5: 'battle_zone5.mp3',
  battle_final: 'battle_final.mp3',
  result_clear: 'result_clear.mp3',
  result_fail: 'result_fail.mp3',
  restricted: 'restricted.mp3',
  wedding: 'wedding.mp3',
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
  home_cache: true,
  home_tilt: true,
  map_zone4: true,
  battle_zone3: true,
  battle_boss: true,
  map_zone5: true,
  battle_zone5: true,
  battle_final: true,
  result_clear: true,
  result_fail: true,
  restricted: true,
  // 인선이 만드는 중 — public/assets/audio/bgm/wedding.mp3 를 넣고 true 로 켜면 웨딩 일러스트가 드러날 때 재생된다
  wedding: false,
};

export interface ResolveBgmTrackInput {
  route: RoutePath;
  featuredCompanion?: CompanionId | null;
  activeFieldZoneId?: string | null;
  stageId?: string | null;
  previousTrack?: BgmTrackId | null;
  /** 전투 결과창이 떠 있으면 클리어/실패 곡 */
  battleResult?: 'clear' | 'fail' | null;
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
 * - /home: 대표 동행 크랙/캐시/틸트 → home_crack/home_cache/home_tilt, 그 외(로그) home_log
 * - /field: 대륙 전체 지도 → 'world'(세계관 페이지와 같은 곡, 인선 2026-12-23), zone_2/3/4/5 → map_zone2/3/4/5, 그 외(zone_1) map_zone1
 * - /battle: 결과창 → result_clear/result_fail, 보스(X-5) → battle_boss,
 *   stage_2_* → battle_zone2, stage_3_* → battle_zone3, stage_4_* → battle_zone4,
 *   stage_5_5(NULL) → battle_final, stage_5_* → battle_zone5, 그 외 battle_zone1 (5구역 곡: 인선 2026-12-23)
 * - /world: 세계관 곡 'world' (인선 2026-12-19)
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
  battleResult = null,
  worldTrackAvailable = BGM_TRACK_AVAILABLE.world,
}: ResolveBgmTrackInput): BgmTrackId | null {
  if (route === '/login') {
    return 'login';
  }

  if (route === '/reset-password' || route === '/prologue') {
    return null;
  }

  if (route === '/home') {
    if (featuredCompanion === 'crack') return 'home_crack';
    if (featuredCompanion === 'cache') return 'home_cache';
    if (featuredCompanion === 'tilt') return 'home_tilt';
    return 'home_log';
  }

  if (route === '/field') {
    if (activeFieldZoneId === 'world') return 'world';
    if (activeFieldZoneId === 'zone_2') return 'map_zone2';
    if (activeFieldZoneId === 'zone_3') return 'map_zone3';
    if (activeFieldZoneId === 'zone_4') return 'map_zone4';
    if (activeFieldZoneId === 'zone_5') return 'map_zone5';
    return 'map_zone1';
  }

  if (route === '/battle') {
    if (battleResult === 'clear') return 'result_clear';
    if (battleResult === 'fail') return 'result_fail';
    // 각 구역 보스 스테이지(1-5·2-5·3-5·4-5)는 보스룸 곡 (인선 2026-12-20)
    if (stageId && /^stage_[1-4]_5$/.test(stageId)) return 'battle_boss';
    if (stageId?.startsWith('stage_2_')) return 'battle_zone2';
    if (stageId?.startsWith('stage_3_')) return 'battle_zone3';
    if (stageId?.startsWith('stage_4_')) return 'battle_zone4';
    if (stageId === 'stage_5_5') return 'battle_final';
    if (stageId?.startsWith('stage_5_')) return 'battle_zone5';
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
