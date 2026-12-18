import {
  DEFAULT_STAGE_ID,
  getDefaultActiveZoneId,
  getStageById,
  getStageMapByZoneId,
  ZONE1_STAGE_MAP,
} from '@/services';
import type { RoutePath } from '../router';

export type TransitionKind = 'none' | 'scan' | 'grid' | 'boot' | 'fade';
export type NavigationSource = 'navigate' | 'hashchange' | 'login' | 'session-restore' | 'retry';

export interface RouteLocation {
  route: RoutePath;
  stageId: string | null;
  /** 같은 위치 재진입(재도전) 시 화면을 새로 띄우기 위한 구분값 */
  nonce?: number;
}

export interface TransitionPlan {
  kind: TransitionKind;
  /** ① 스캔 방향: 1 = 위→아래(정방향), -1 = 아래→위(역방향) */
  scanDir: 1 | -1;
  /** ② 그리드 셔터: 제목/부제/로딩바 표시 여부 (전투 퇴장 시 false) */
  showGridTitle: boolean;
  gridTitle: string;
  gridSubtitle: string;
  /** ② 그리드 셔터 최소 유지 시간 (전투/필드 진입 900ms, 전투 퇴장 300ms) */
  minHoldMs: number;
  /** ②·페이드: 새 화면의 명시적 markReady()를 기다릴지 여부 (/battle, /field) */
  waitForReady: boolean;
  /** ③ 부팅 시퀀스: 앱 시작 세션 복원 시 검은 화면에서 바로 텍스트 시작 */
  bootFromBlack: boolean;
}

export interface ResolveTransitionInput {
  from: RouteLocation;
  to: RouteLocation;
  source: NavigationSource;
  reducedMotion: boolean;
  clearedStages?: readonly string[];
}

export const SCAN_DURATION_MS = 480;
export const SCAN_MOCKUP_SCALE = 1.6;

export const BOOT_DURATION_MS = 1260;
export const BOOT_MOCKUP_SCALE = 1.4;
export const BOOT_FROM_BLACK_START_MS = 364; // mockup 260 * 1.4

export const FADE_DURATION_MS = 240;

export const GRID_CLOSE_MS = 420;
export const GRID_MIN_HOLD_TITLED_MS = 900;
export const GRID_MIN_HOLD_UNTITLED_MS = 300;
export const GRID_READY_HOLD_TITLED_MS = 220;
export const GRID_READY_HOLD_UNTITLED_MS = 60;
export const GRID_OPEN_MS = 520;

export const SLOW_LOADING_MS = 8000;
export const FORCE_OPEN_MS = 15000;

/** 탭 순서 (홈 < 세계관 < 필드 < 상점 < 강화) — 앞쪽으로 이동 시 ① 역방향 */
export const TAB_ORDER: Partial<Record<RoutePath, number>> = {
  '/home': 0,
  '/world': 1,
  '/field': 2,
  '/shop': 3,
  '/upgrade': 4,
};

function isExcludedRoute(route: RoutePath): boolean {
  return route === '/reset-password' || route.startsWith('/dev/');
}

function stripStagePrefix(fullTitle: string, shortLabel: string): string {
  const prefix = `${shortLabel} `;
  if (fullTitle.startsWith(prefix)) {
    return fullTitle.slice(prefix.length).trim();
  }
  return fullTitle.trim();
}

function stripZonePrefix(fullTitle: string): string {
  const idx = fullTitle.indexOf('·');
  if (idx >= 0) {
    return fullTitle.slice(idx + 1).trim();
  }
  return fullTitle.trim();
}

function buildGridLabels(
  to: RouteLocation,
  clearedStages: readonly string[],
): { title: string; subtitle: string } {
  if (to.route === '/battle') {
    const stage = getStageById(to.stageId ?? DEFAULT_STAGE_ID) ?? getStageById(DEFAULT_STAGE_ID);
    const shortLabel = stage?.shortLabel ?? '1-1';
    const subtitle = stage ? stripStagePrefix(stage.title, shortLabel) : '무너지는 외벽';
    return {
      // 인트로처럼 숫자가 아닌 표시 번호는 STAGE 없이 영문으로
      title: /^\d/.test(shortLabel) ? `STAGE ${shortLabel}` : shortLabel === '인트로' ? 'INTRO' : shortLabel,
      subtitle,
    };
  }

  if (to.route === '/field') {
    const zoneId = getDefaultActiveZoneId(clearedStages);
    const map = getStageMapByZoneId(zoneId) ?? ZONE1_STAGE_MAP;
    const paddedChapter = String(map.chapter).padStart(2, '0');
    return {
      title: `ZONE ${paddedChapter}`,
      subtitle: stripZonePrefix(map.title),
    };
  }

  return { title: '', subtitle: '' };
}

export function getReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * docs/03_ui/TRANSITIONS.md 표 1 기준 라우트 쌍 → 화면 전환 연출 매핑.
 */
export function resolveTransitionPlan({
  from,
  to,
  source,
  reducedMotion,
  clearedStages = [],
}: ResolveTransitionInput): TransitionPlan {
  const noTransition: TransitionPlan = {
    kind: 'none',
    scanDir: 1,
    showGridTitle: false,
    gridTitle: '',
    gridSubtitle: '',
    minHoldMs: 0,
    waitForReady: false,
    bootFromBlack: false,
  };

  // 동일 위치 이동 또는 제외 경로(/reset-password, /dev/*)는 전환 없음
  if (isExcludedRoute(to.route) || isExcludedRoute(from.route)) {
    return noTransition;
  }
  if (
    from.route === to.route &&
    from.stageId === to.stageId &&
    source !== 'session-restore' &&
    source !== 'retry'
  ) {
    return noTransition;
  }

  const waitForReady = to.route === '/battle' || to.route === '/field';

  // 기기 "동작 줄이기" 설정 시 모든 연출을 240ms 페이드로 대체
  if (reducedMotion) {
    return {
      kind: 'fade',
      scanDir: 1,
      showGridTitle: false,
      gridTitle: '',
      gridSubtitle: '',
      minHoldMs: 0,
      waitForReady,
      bootFromBlack: false,
    };
  }

  // ③ 부팅 시퀀스: 로그인 성공 → /home·/prologue, 앱 시작 세션 복원 → 첫 화면
  const isBootDestination = to.route === '/home' || to.route === '/prologue';
  if (
    (source === 'session-restore' && isBootDestination) ||
    ((source === 'login' || from.route === '/login') && isBootDestination)
  ) {
    return {
      kind: 'boot',
      scanDir: 1,
      showGridTitle: false,
      gridTitle: '',
      gridSubtitle: '',
      minHoldMs: 0,
      waitForReady: false,
      bootFromBlack: source === 'session-restore',
    };
  }

  // ② 제목 없는 셔터: /battle에서 나갈 때 (전투 → 스토리/필드/홈 등)
  if (from.route === '/battle' && to.route !== '/battle') {
    return {
      kind: 'grid',
      scanDir: 1,
      showGridTitle: false,
      gridTitle: '',
      gridSubtitle: '',
      minHoldMs: GRID_MIN_HOLD_UNTITLED_MS,
      waitForReady,
      bootFromBlack: false,
    };
  }

  // ② 그리드 셔터 + 로딩 대기: /field 진입, /battle 진입 (어디서든)
  if (to.route === '/battle' || to.route === '/field') {
    const { title, subtitle } = buildGridLabels(to, clearedStages);
    return {
      kind: 'grid',
      scanDir: 1,
      showGridTitle: true,
      gridTitle: title,
      gridSubtitle: subtitle,
      minHoldMs: GRID_MIN_HOLD_TITLED_MS,
      waitForReady: true,
      bootFromBlack: false,
    };
  }

  // ① 스캔 전환: 메뉴 화면끼리 및 기타 일반 화면 이동
  const fromIdx = TAB_ORDER[from.route];
  const toIdx = TAB_ORDER[to.route];
  const isBackwardTab =
    typeof fromIdx === 'number' && typeof toIdx === 'number' && toIdx < fromIdx;
  const isLogout = to.route === '/login';
  const scanDir: 1 | -1 = source === 'hashchange' || isBackwardTab || isLogout ? -1 : 1;

  return {
    kind: 'scan',
    scanDir,
    showGridTitle: false,
    gridTitle: '',
    gridSubtitle: '',
    minHoldMs: 0,
    waitForReady: false,
    bootFromBlack: false,
  };
}
