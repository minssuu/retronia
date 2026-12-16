import type { NavigationSource, TransitionKind } from '../transitions/transitionRules';
import type { GridShutterPhase } from '../transitions/TransitionHost';
import type { SfxId } from './sfxPresets';

/**
 * 화면 전환 연출 종류·셔터 단계 → 효과음 ID 매핑.
 * - ① 스캔 → tr_scan
 * - ② 그리드 셔터: 닫힘(tr_shutter_close) → READY(tr_ready) → 열림(tr_shutter_open)
 * - ③ 부트 → tr_boot
 * - ④ 페이드 / 전환 없음 → 무음(null)
 */
export function resolveTransitionSfx(
  kind: TransitionKind,
  gridPhase: GridShutterPhase | null = null,
): SfxId | null {
  if (kind === 'scan') return 'tr_scan';
  if (kind === 'boot') return 'tr_boot';
  if (kind === 'grid') {
    if (gridPhase === 'closing') return 'tr_shutter_close';
    if (gridPhase === 'ready') return 'tr_ready';
    if (gridPhase === 'opening') return 'tr_shutter_open';
    return null;
  }
  return null;
}

/**
 * 하단 탭바(홈·스토리·필드·옷장·메뉴) 클릭 → 효과음 ID 매핑.
 * - 이미 선택된 탭 재클릭: 무음(null)
 * - 메뉴 탭(시트 열기, 전환 없음): nav
 * - 화면 전환을 동반하는 탭: 전환 소리가 재생될 경우 겹침 방지를 위해 null(전환 소리 우선),
 *   전환 소리가 없을 때(동작 줄이기 페이드 등)는 nav
 */
export function resolveTabBarSfx(
  itemId: string,
  activeId: string,
  hasTransitionSound = true,
): SfxId | null {
  if (itemId === activeId) return null;
  if (itemId === 'menu') return 'nav';
  return hasTransitionSound ? null : 'nav';
}

/**
 * 로그인 성공 → 게임 진입 시 login_enter 재생 여부.
 * - 직접 로그인('login'): 'login_enter'
 * - 자동 로그인 세션 복원('session-restore'): 무음(null)
 */
export function resolveLoginSuccessSfx(source: NavigationSource): SfxId | null {
  return source === 'login' ? 'login_enter' : null;
}
