import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import worldCharactersData from '@data/world/characters.json';
import worldNullData from '@data/world/null.json';
import type { CompanionId } from '@/shared/game-interface';
import { TEST_OPEN_COMPANIONS, type AuthSession, type SaveData } from '@/services';
import { useToast } from '@/ui/components';
import { playUiSfx, stopUiSfx, type SfxVariant } from '@/app/audio';
import { getReducedMotionPreferred } from '@/app/transitions';
import type { RoutePath } from '@/app/router';
import {
  CUTSCENE_BG_MS,
  CUTSCENE_LUCID_FLICKER_TICKS_MS,
  CUTSCENE_REDUCED_TIMELINE,
  CUTSCENE_REDUCED_TOTAL_MS,
  CUTSCENE_TAPE_SNAP_STAGGER_MS,
  CUTSCENE_TAPE_STRETCH_MS,
  CUTSCENE_TIMELINE,
  CUTSCENE_TOTAL_MS,
  WARNING_CHOREOGRAPHY_MS,
  buildCutsceneCssVars,
  getCutsceneStage,
  getReducedCutsceneStage,
  type CutsceneStageId,
  type ReducedCutsceneStageId,
} from '@/app/world/cutsceneTimeline';
import { AppBottomNavigation } from './PlaceholderScreens';

export {
  CUTSCENE_BG_MS,
  CUTSCENE_REDUCED_TIMELINE,
  CUTSCENE_REDUCED_TOTAL_MS,
  CUTSCENE_TIMELINE,
  CUTSCENE_TOTAL_MS,
  WARNING_CHOREOGRAPHY_MS,
  getCutsceneStage,
  getReducedCutsceneStage,
};

export type RestrictedBgmMode =
  | 'normal'
  | 'start-restricted'
  | 'duck-restricted'
  | 'unduck-restricted'
  | 'fadeout'
  | 'silent'
  | 'restore';

export type RestrictedTransitionPhase = CutsceneStageId | ReducedCutsceneStageId;

export interface WorldArtSpec {
  kind: 'illust' | 'dot';
  path: string;
  objectPosition?: string;
  glowColor?: string;
  bgGradient?: string;
}

export interface WorldCharacterEntry {
  id: CompanionId;
  nameEn: string;
  nameKo: string;
  color: string;
  joinZone: number;
  cardArt: WorldArtSpec;
  heroArt: WorldArtSpec;
  intro: string;
  quote: string;
  role: string;
  colorLabel: string;
  joinChapter: string;
  personality: string;
  tmi: readonly string[];
  combat: string;
  relations: string;
}

interface WorldDataFile {
  worldIntro: {
    kicker: string;
    title: string;
    subtitle: string;
    bannerEn: string;
    bannerKo: string;
    bannerAction: string;
    detailTitle: string;
    detailBody: string;
  };
  characters: readonly WorldCharacterEntry[];
}

interface NullDataFile {
  sectorLabel: string;
  codename: string;
  realName: string;
  transitionSubtitle: string;
  placeholderText: string;
  redactedCaption: string;
  summary: string;
  entries: readonly { heading: string; body: string }[];
}

const WORLD_DATA = worldCharactersData as unknown as WorldDataFile;
const NULL_DATA = worldNullData as unknown as NullDataFile;

type WorldView = 'main' | 'world-intro' | 'character' | 'null';
type CharacterDetailTab = 'profile' | 'combat' | 'relations' | 'fragments';
type NullDetailTab = 'profile' | 'relations' | 'fragments';
type WarnModalState = 'closed' | 'entering' | 'open' | 'exiting';
type TapeCutsceneState = 'idle' | 'stretching' | 'snapped';
type CutsceneNullBgMode = 'none' | 'stand' | 'reach' | 'shatter';

const DETAIL_TABS: ReadonlyArray<{ id: CharacterDetailTab; label: string }> = [
  { id: 'profile', label: '프로필' },
  { id: 'combat', label: '전투' },
  { id: 'relations', label: '관계' },
  { id: 'fragments', label: '기록 조각' },
];

const NULL_TABS: ReadonlyArray<{ id: NullDetailTab; label: string; code: string }> = [
  { id: 'profile', label: '프로필', code: 'PROFILE // REDACTED' },
  { id: 'relations', label: '관계', code: 'RELATIONS // REDACTED' },
  { id: 'fragments', label: '기록 조각', code: 'MEMORY FRAGMENTS // REDACTED' },
];

const SIREN_LOOP_INTERVAL_MS = 1480;
const LUCID_SUBTITLE = '루시드';
const REALNAME_FALLBACK = '???';

interface CautionTapeSpec {
  id: string;
  variant: 'text-hazard' | 'stripe-warn' | 'check-arrow' | 'check-front';
  top: string;
  angle: string;
  speed: string;
  dir: 'left' | 'right';
  unrollFrom: 'left' | 'right';
  text: string;
  layer: 'back' | 'front';
}

const CAUTION_TAPES: readonly CautionTapeSpec[] = [
  {
    id: 'tape-1',
    variant: 'text-hazard',
    top: '15%',
    angle: '-11deg',
    speed: '13s',
    dir: 'left',
    unrollFrom: 'left',
    text: '⚠ DANGER · 출입 금지 · RESTRICTED   ',
    layer: 'back',
  },
  {
    id: 'tape-2',
    variant: 'stripe-warn',
    top: '34%',
    angle: '8deg',
    speed: '17s',
    dir: 'right',
    unrollFrom: 'right',
    text: 'WARNING! · 접근 주의 · NULL SECTOR   ',
    layer: 'back',
  },
  {
    id: 'tape-3',
    variant: 'check-arrow',
    top: '74%',
    angle: '-8deg',
    speed: '10.5s',
    dir: 'left',
    unrollFrom: 'left',
    text: 'DO NOT ENTER ▶▶   DO NOT ENTER ▶▶   ',
    layer: 'back',
  },
  {
    id: 'tape-4',
    variant: 'check-front',
    top: '85%',
    angle: '11deg',
    speed: '15s',
    dir: 'right',
    unrollFrom: 'right',
    text: 'CAUTION · RESTRICTED · BACKDOOR   ',
    layer: 'front',
  },
];

const WARN_BUG_RIFT_CUBES: ReadonlyArray<{
  left: string;
  top: string;
  size: string;
  tone: 'red' | 'bright' | 'cyan';
}> = [
  { left: '6%', top: '8%', size: '7px', tone: 'red' },
  { left: '84%', top: '12%', size: '9px', tone: 'bright' },
  { left: '22%', top: '24%', size: '6px', tone: 'cyan' },
  { left: '72%', top: '32%', size: '8px', tone: 'red' },
  { left: '91%', top: '58%', size: '7px', tone: 'bright' },
  { left: '10%', top: '76%', size: '10px', tone: 'red' },
  { left: '64%', top: '84%', size: '6px', tone: 'cyan' },
  { left: '88%', top: '88%', size: '8px', tone: 'red' },
];

const MODAL_SHATTER_SHARDS: ReadonlyArray<{
  clip: string;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
}> = [
  { clip: 'polygon(0 0, 52% 0, 44% 34%, 0 28%)', tx: '-64px', ty: '-54px', rot: '-16deg', delay: '0ms' },
  { clip: 'polygon(52% 0, 100% 0, 100% 32%, 44% 34%)', tx: '68px', ty: '-48px', rot: '18deg', delay: '40ms' },
  { clip: 'polygon(0 28%, 44% 34%, 38% 68%, 0 64%)', tx: '-76px', ty: '8px', rot: '-12deg', delay: '85ms' },
  { clip: 'polygon(44% 34%, 100% 32%, 100% 66%, 38% 68%)', tx: '78px', ty: '14px', rot: '15deg', delay: '60ms' },
  { clip: 'polygon(0 64%, 38% 68%, 48% 100%, 0 100%)', tx: '-58px', ty: '64px', rot: '-19deg', delay: '115ms' },
  { clip: 'polygon(38% 68%, 100% 66%, 100% 100%, 48% 100%)', tx: '62px', ty: '72px', rot: '21deg', delay: '95ms' },
];

const LUCID_GLASS_SHARDS: ReadonlyArray<{
  clip: string;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
}> = [
  { clip: 'polygon(0 0, 32% 0, 26% 52%, 0 46%)', tx: '-42px', ty: '118px', rot: '-34deg', delay: '0ms' },
  { clip: 'polygon(32% 0, 62% 0, 54% 48%, 26% 52%)', tx: '-8px', ty: '146px', rot: '22deg', delay: '22ms' },
  { clip: 'polygon(62% 0, 100% 0, 100% 44%, 54% 48%)', tx: '48px', ty: '126px', rot: '38deg', delay: '12ms' },
  { clip: 'polygon(0 46%, 26% 52%, 22% 100%, 0 100%)', tx: '-54px', ty: '164px', rot: '-46deg', delay: '34ms' },
  { clip: 'polygon(26% 52%, 54% 48%, 60% 100%, 22% 100%)', tx: '6px', ty: '178px', rot: '-18deg', delay: '18ms' },
  { clip: 'polygon(54% 48%, 100% 44%, 100% 100%, 60% 100%)', tx: '58px', ty: '158px', rot: '42deg', delay: '28ms' },
];

const NULL_EDGE_PIXELS: ReadonlyArray<{
  side: 'left' | 'right';
  offset: string;
  top: string;
  size: string;
  dur: string;
  delay: string;
}> = [
  { side: 'left', offset: '10px', top: '14%', size: '6px', dur: '5.4s', delay: '0s' },
  { side: 'left', offset: '22px', top: '29%', size: '4px', dur: '6.2s', delay: '-1.4s' },
  { side: 'left', offset: '8px', top: '48%', size: '8px', dur: '4.8s', delay: '-2.2s' },
  { side: 'left', offset: '18px', top: '66%', size: '5px', dur: '5.9s', delay: '-0.8s' },
  { side: 'left', offset: '12px', top: '80%', size: '7px', dur: '6.5s', delay: '-3.1s' },
  { side: 'right', offset: '12px', top: '18%', size: '7px', dur: '5.2s', delay: '-0.6s' },
  { side: 'right', offset: '24px', top: '35%', size: '4px', dur: '6.8s', delay: '-2.5s' },
  { side: 'right', offset: '9px', top: '53%', size: '8px', dur: '4.6s', delay: '-1.1s' },
  { side: 'right', offset: '20px', top: '71%', size: '5px', dur: '5.7s', delay: '-2.9s' },
  { side: 'right', offset: '14px', top: '83%', size: '6px', dur: '6.1s', delay: '-1.7s' },
];

/** cut_null_stand 망토 쪽 은은하게 반짝이는 붉은 픽셀 */
const NULL_BG_CAPE_SPARKLES: ReadonlyArray<{
  left: string;
  top: string;
  size: string;
  delay: string;
  dur: string;
}> = [
  { left: '16%', top: '63%', size: '4px', delay: '0ms', dur: '1.3s' },
  { left: '25%', top: '72%', size: '5px', delay: '320ms', dur: '1.5s' },
  { left: '14%', top: '79%', size: '3px', delay: '680ms', dur: '1.2s' },
  { left: '33%', top: '84%', size: '4px', delay: '210ms', dur: '1.4s' },
  { left: '66%', top: '60%', size: '4px', delay: '440ms', dur: '1.35s' },
  { left: '78%', top: '68%', size: '5px', delay: '120ms', dur: '1.55s' },
  { left: '84%', top: '75%', size: '4px', delay: '590ms', dur: '1.25s' },
  { left: '72%', top: '82%', size: '3px', delay: '380ms', dur: '1.45s' },
  { left: '21%', top: '88%', size: '4px', delay: '800ms', dur: '1.3s' },
  { left: '80%', top: '86%', size: '5px', delay: '260ms', dur: '1.4s' },
];

/** cut_null_reach 유리 조각 분할 (목깃 50% 48% 중심 10조각 완전 분할) */
const NULL_BG_SHATTER_SHARDS: ReadonlyArray<{
  clip: string;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
}> = [
  { clip: 'polygon(50% 48%, 30% 34%, 70% 34%)', tx: '-26px', ty: '95px', rot: '-18deg', delay: '0ms' },
  { clip: 'polygon(50% 48%, 70% 34%, 74% 64%)', tx: '54px', ty: '118px', rot: '24deg', delay: '16ms' },
  { clip: 'polygon(50% 48%, 74% 64%, 26% 64%)', tx: '8px', ty: '168px', rot: '-12deg', delay: '8ms' },
  { clip: 'polygon(50% 48%, 26% 64%, 30% 34%)', tx: '-52px', ty: '124px', rot: '-26deg', delay: '22ms' },
  { clip: 'polygon(0 0, 52% 0, 30% 34%, 0 46%)', tx: '-68px', ty: '64px', rot: '-16deg', delay: '28ms' },
  { clip: 'polygon(52% 0, 100% 0, 70% 34%, 30% 34%)', tx: '24px', ty: '78px', rot: '14deg', delay: '12ms' },
  { clip: 'polygon(100% 0, 100% 50%, 74% 64%, 70% 34%)', tx: '78px', ty: '92px', rot: '22deg', delay: '24ms' },
  { clip: 'polygon(100% 50%, 100% 100%, 48% 100%, 74% 64%)', tx: '64px', ty: '152px', rot: '28deg', delay: '34ms' },
  { clip: 'polygon(48% 100%, 0 100%, 26% 64%, 74% 64%)', tx: '-32px', ty: '174px', rot: '-22deg', delay: '18ms' },
  { clip: 'polygon(0 46%, 30% 34%, 26% 64%, 0 100%)', tx: '-74px', ty: '134px', rot: '-20deg', delay: '30ms' },
];

/** cut_null_reach 깨질 때 사방으로 튀는 붉은 픽셀 파편 */
const NULL_BG_SHATTER_PIXELS: ReadonlyArray<{
  left: string;
  top: string;
  size: string;
  tx: string;
  ty: string;
  delay: string;
}> = [
  { left: '44%', top: '44%', size: '9px', tx: '-82px', ty: '-44px', delay: '0ms' },
  { left: '54%', top: '42%', size: '7px', tx: '92px', ty: '-58px', delay: '18ms' },
  { left: '38%', top: '50%', size: '11px', tx: '-104px', ty: '46px', delay: '10ms' },
  { left: '62%', top: '52%', size: '8px', tx: '108px', ty: '52px', delay: '24ms' },
  { left: '48%', top: '56%', size: '10px', tx: '-18px', ty: '142px', delay: '12ms' },
  { left: '56%', top: '49%', size: '6px', tx: '74px', ty: '112px', delay: '32ms' },
  { left: '32%', top: '38%', size: '8px', tx: '-96px', ty: '-22px', delay: '20ms' },
  { left: '68%', top: '39%', size: '9px', tx: '88px', ty: '-18px', delay: '15ms' },
  { left: '26%', top: '58%', size: '7px', tx: '-112px', ty: '98px', delay: '28ms' },
  { left: '74%', top: '60%', size: '10px', tx: '118px', ty: '96px', delay: '22ms' },
  { left: '42%', top: '32%', size: '6px', tx: '-48px', ty: '-72px', delay: '8ms' },
  { left: '58%', top: '64%', size: '8px', tx: '34px', ty: '158px', delay: '30ms' },
];

interface ClickOriginPct {
  xPct: number;
  yPct: number;
}

function buildSpiderwebCrackGeometry(origin: ClickOriginPct) {
  const cx = (origin.xPct / 100) * 390;
  const cy = (origin.yPct / 100) * 844;
  const angles = [-168, -142, -116, -86, -54, -22, 8, 36, 68, 102, 134, 162];

  const rays = angles.map((deg, idx) => {
    const rad = (deg * Math.PI) / 180;
    const perpRad = rad + Math.PI / 2;
    const len = 340 + (idx % 3) * 140;
    const s1 = 0.16;
    const s2 = 0.42;
    const s3 = 0.72;
    const jitter1 = idx % 2 === 0 ? 7 : -6;
    const jitter2 = idx % 3 === 0 ? -11 : 9;
    const jitter3 = idx % 2 === 0 ? 13 : -12;

    const p1x = cx + Math.cos(rad) * (len * s1) + Math.cos(perpRad) * jitter1;
    const p1y = cy + Math.sin(rad) * (len * s1) + Math.sin(perpRad) * jitter1;
    const p2x = cx + Math.cos(rad) * (len * s2) + Math.cos(perpRad) * jitter2;
    const p2y = cy + Math.sin(rad) * (len * s2) + Math.sin(perpRad) * jitter2;
    const p3x = cx + Math.cos(rad) * (len * s3) + Math.cos(perpRad) * jitter3;
    const p3y = cy + Math.sin(rad) * (len * s3) + Math.sin(perpRad) * jitter3;
    const p4x = cx + Math.cos(rad) * len;
    const p4y = cy + Math.sin(rad) * len;

    const mainD = `M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${p1x.toFixed(1)} ${p1y.toFixed(1)} L ${p2x.toFixed(1)} ${p2y.toFixed(1)} L ${p3x.toFixed(1)} ${p3y.toFixed(1)} L ${p4x.toFixed(1)} ${p4y.toFixed(1)}`;
    const branchRad = rad + (idx % 2 === 0 ? 0.36 : -0.34);
    const bx = p2x + Math.cos(branchRad) * 95;
    const by = p2y + Math.sin(branchRad) * 95;
    const branchD = `M ${p2x.toFixed(1)} ${p2y.toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)}`;
    return { mainD, branchD };
  });

  const ringRadii = [34, 78, 138, 220];
  const rings = ringRadii.map((radius, rIdx) => {
    const pts = angles.map((deg, aIdx) => {
      const rad = (deg * Math.PI) / 180;
      const wobble = 1 + (((aIdx + rIdx) % 3) - 1) * 0.08;
      const px = cx + Math.cos(rad) * radius * wobble;
      const py = cy + Math.sin(rad) * radius * wobble;
      return `${px.toFixed(1)} ${py.toFixed(1)}`;
    });
    return `M ${pts.join(' L ')} Z`;
  });

  return { cx, cy, rays, rings };
}

export interface WorldScreenProps {
  session: AuthSession | null;
  isGuest?: boolean;
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onRestrictedBgmChange?: (mode: RestrictedBgmMode) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
  /** 테스트·디버그용: TEST_OPEN_COMPANIONS 오버라이드 */
  testOpenCompanions?: readonly CompanionId[];
}

export function getUnlockedWorldCompanions(
  joined: readonly CompanionId[] | undefined,
  testOpen: readonly CompanionId[] = TEST_OPEN_COMPANIONS,
): Set<CompanionId> {
  return new Set<CompanionId>(['log', ...testOpen, ...(joined ?? [])]);
}

function resolvePublicAsset(relativePath: string): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

function pickRealNameHitVariant(index: number, total: number): SfxVariant {
  if (total <= 1 || index >= total - 1) return 'C';
  if (index === 0) return 'A';
  return 'B';
}

function CautionTapeBand({
  spec,
  index,
  warnState,
  marqueeRunning = true,
  cutsceneState,
}: {
  spec: CautionTapeSpec;
  index: number;
  warnState?: WarnModalState;
  marqueeRunning?: boolean;
  cutsceneState?: TapeCutsceneState;
}) {
  const repeated = spec.text.repeat(6);
  const enterDelayMs = WARNING_CHOREOGRAPHY_MS.tapeStaggers[index] ?? 200;
  const reverseIdx = CAUTION_TAPES.length - 1 - index;
  const exitDelayMs = 220 + reverseIdx * 75;

  const style = {
    '--tape-top': spec.top,
    '--tape-angle': spec.angle,
    '--tape-speed': spec.speed,
    '--tape-enter-delay': `${enterDelayMs}ms`,
    '--tape-exit-delay': `${exitDelayMs}ms`,
  } as CSSProperties;

  if (cutsceneState === 'snapped') {
    return (
      <div
        className={`rt-tape rt-tape--${spec.variant} rt-tape--${spec.layer} rt-tape--snapped`}
        style={style}
        aria-hidden="true"
      >
        <div className="rt-tape__half rt-tape__half--left">
          <div className="rt-tape__track rt-tape__track--frozen">
            <span>{repeated}</span>
          </div>
        </div>
        <div className="rt-tape__half rt-tape__half--right">
          <div className="rt-tape__track rt-tape__track--frozen">
            <span>{repeated}</span>
          </div>
        </div>
      </div>
    );
  }

  const stateClass =
    cutsceneState === 'stretching'
      ? 'rt-tape--stretching'
      : cutsceneState === 'idle'
        ? 'rt-tape--frozen'
        : warnState === 'entering'
          ? `rt-tape--entering rt-tape--from-${spec.unrollFrom}`
          : warnState === 'exiting'
            ? `rt-tape--exiting rt-tape--from-${spec.unrollFrom}`
            : '';

  const trackClass =
    cutsceneState !== undefined || !marqueeRunning
      ? 'rt-tape__track rt-tape__track--frozen'
      : `rt-tape__track rt-tape__track--${spec.dir}`;

  return (
    <div
      className={`rt-tape rt-tape--${spec.variant} rt-tape--${spec.layer} ${stateClass}`.trim()}
      style={style}
      aria-hidden="true"
    >
      <div className="rt-tape__unroll">
        <div className="rt-tape__sway">
          <div className={trackClass}>
            <span>{repeated}</span>
            <span>{repeated}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function WarningBoxContent({
  interactive,
  onCancel,
  onEnter,
}: {
  interactive: boolean;
  onCancel?: () => void;
  onEnter?: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <>
      <div className="rt-world-warn__hz" aria-hidden="true" />
      <h2
        id={interactive ? 'rt-world-warn-heading' : undefined}
        className="rt-world-warn__title"
        data-text="WARNING"
      >
        WARNING
      </h2>
      <div className="rt-world-warn__sub">ACCESS RESTRICTED · NULL SECTOR</div>
      <p className="rt-world-warn__body">
        이 구역에는 <b>거대한 스포일러</b>가 있습니다.
        <br />
        <b>엔딩을 보기 전</b>에는 열람을 금지합니다.
      </p>
      <div className="rt-world-warn__btns">
        {interactive ? (
          <>
            <button
              type="button"
              className="rt-world-warn__btn rt-world-warn__btn--back"
              data-testid="world-warn-back"
              data-sfx="none"
              onClick={onCancel}
            >
              돌아가기
            </button>
            <button
              type="button"
              className="rt-world-warn__btn rt-world-warn__btn--go"
              data-testid="world-warn-enter"
              data-sfx="none"
              onClick={onEnter}
            >
              들어가기
            </button>
          </>
        ) : (
          <>
            <div className="rt-world-warn__btn rt-world-warn__btn--back" aria-hidden="true">
              돌아가기
            </div>
            <div className="rt-world-warn__btn rt-world-warn__btn--go" aria-hidden="true">
              들어가기
            </div>
          </>
        )}
      </div>
      <div className="rt-world-warn__hz rt-world-warn__hz--bottom" aria-hidden="true" />
    </>
  );
}

export function WorldScreen({
  isGuest = false,
  saveData,
  onNavigate,
  onRestrictedBgmChange,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  isDev = import.meta.env.DEV,
  testOpenCompanions = TEST_OPEN_COMPANIONS,
}: WorldScreenProps) {
  const { showToast } = useToast();
  const [view, setView] = useState<WorldView>('main');
  const [selectedCharId, setSelectedCharId] = useState<CompanionId>('log');
  const [detailTab, setDetailTab] = useState<CharacterDetailTab>('profile');
  const [nullTab, setNullTab] = useState<NullDetailTab>('profile');

  // 경고창 부드러운 등장(1.6s) / 대기(버그 균열 글리치) / 퇴장(0.8s)
  const [warnState, setWarnState] = useState<WarnModalState>('closed');
  const [warnMarqueeRunning, setWarnMarqueeRunning] = useState(false);
  const [warnBugRift, setWarnBugRift] = useState(false);

  // 17초 컷씬 상태
  const [transitionPhase, setTransitionPhase] = useState<RestrictedTransitionPhase | null>(null);
  const [transitionRunId, setTransitionRunId] = useState(0);
  const [transitionReduced, setTransitionReduced] = useState(false);
  const [clickOrigin, setClickOrigin] = useState<ClickOriginPct>({ xPct: 66, yPct: 56 });
  const [tapeStates, setTapeStates] = useState<TapeCutsceneState[]>([
    'idle',
    'idle',
    'idle',
    'idle',
  ]);
  const [modalShattering, setModalShattering] = useState(false);
  const [returnChars, setReturnChars] = useState(0);
  const [realNameChars, setRealNameChars] = useState(0);
  const [nullBgMode, setNullBgMode] = useState<CutsceneNullBgMode>('none');
  const [nullBgSwapping, setNullBgSwapping] = useState(false);

  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const warnTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const onRestrictedBgmChangeRef = useRef(onRestrictedBgmChange);
  onRestrictedBgmChangeRef.current = onRestrictedBgmChange;

  const clearTransitionTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  }, []);

  const clearWarnTimers = useCallback(() => {
    for (const timer of warnTimersRef.current) {
      clearTimeout(timer);
    }
    warnTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTransitionTimers();
      clearWarnTimers();
      stopUiSfx('siren_loop', 80);
      stopUiSfx('low_hum', 80);
    };
  }, [clearTransitionTimers, clearWarnTimers]);

  // 경고창 사이렌 (1.2초부터 시작, 퇴장·닫힘 시 페이드아웃) + 대기 중 1.5~3.0초 무작위 버그 균열 글리치 (흔들림 없음)
  useEffect(() => {
    const active = warnState === 'entering' || warnState === 'open';
    if (!active) {
      stopUiSfx('siren_loop', 220);
      setWarnBugRift(false);
      return;
    }

    const reduced = getReducedMotionPreferred();
    let sirenStartTimer: ReturnType<typeof setTimeout> | null = null;
    let sirenInterval: ReturnType<typeof setInterval> | null = null;

    if (warnState === 'entering') {
      const delay = reduced ? 120 : WARNING_CHOREOGRAPHY_MS.sirenStart;
      sirenStartTimer = setTimeout(() => {
        playUiSfx('siren_loop');
        sirenInterval = setInterval(() => {
          playUiSfx('siren_loop');
        }, SIREN_LOOP_INTERVAL_MS);
      }, delay);
    } else {
      sirenInterval = setInterval(() => {
        playUiSfx('siren_loop');
      }, SIREN_LOOP_INTERVAL_MS);
    }

    let riftTimer: ReturnType<typeof setTimeout> | null = null;
    let riftOffTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextBugRift = () => {
      if (reduced || warnState !== 'open') return;
      const span =
        WARNING_CHOREOGRAPHY_MS.bugRiftMaxInterval - WARNING_CHOREOGRAPHY_MS.bugRiftMinInterval;
      const waitMs =
        WARNING_CHOREOGRAPHY_MS.bugRiftMinInterval + Math.floor(Math.random() * span);
      riftTimer = setTimeout(() => {
        setWarnBugRift(true);
        riftOffTimer = setTimeout(() => {
          setWarnBugRift(false);
          scheduleNextBugRift();
        }, WARNING_CHOREOGRAPHY_MS.bugRiftDuration);
      }, waitMs);
    };
    scheduleNextBugRift();

    return () => {
      if (sirenStartTimer !== null) clearTimeout(sirenStartTimer);
      if (sirenInterval !== null) clearInterval(sirenInterval);
      if (riftTimer !== null) clearTimeout(riftTimer);
      if (riftOffTimer !== null) clearTimeout(riftOffTimer);
      setWarnBugRift(false);
    };
  }, [warnState]);

  // 연출 중 키보드 입력 차단 (건너뛰기 불가)
  useEffect(() => {
    if (!transitionPhase) return;
    const blockKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', blockKey, true);
    return () => window.removeEventListener('keydown', blockKey, true);
  }, [transitionPhase]);

  const unlockedSet = useMemo(
    () => getUnlockedWorldCompanions(saveData?.party.joined, testOpenCompanions),
    [saveData?.party.joined, testOpenCompanions],
  );

  const selectedCharacter = useMemo(
    () => WORLD_DATA.characters.find((c) => c.id === selectedCharId) ?? WORLD_DATA.characters[0]!,
    [selectedCharId],
  );

  const returnSubtitleGraphemes = useMemo(
    () => Array.from(NULL_DATA.transitionSubtitle),
    [],
  );

  // 유저 본명(없거나 비어 있으면 "???"). 로그나 파일에 절대 기록하지 않는다.
  const resolvedRealName = useMemo(() => {
    const trimmed = saveData?.profile.realName?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : REALNAME_FALLBACK;
  }, [saveData?.profile.realName]);

  const realNameGraphemes = useMemo(() => Array.from(resolvedRealName), [resolvedRealName]);

  const cutsceneCssVars = useMemo(() => buildCutsceneCssVars(), []);
  const crackGeo = useMemo(() => buildSpiderwebCrackGeometry(clickOrigin), [clickOrigin]);

  const worldBgCssVar = `url("${resolvePublicAsset('assets/ui/world/bg.webp')}")`;
  const worldBannerCssVar = `url("${resolvePublicAsset('assets/ui/world/banner.webp')}")`;
  const nullFullArtUrl = resolvePublicAsset('assets/ui/world/null_full.webp');
  const cutNullStandUrl = resolvePublicAsset('assets/ui/world/cut_null_stand.webp');
  const cutNullReachUrl = resolvePublicAsset('assets/ui/world/cut_null_reach.webp');

  const handleOpenBanner = () => {
    if (transitionPhase || warnState !== 'closed') return;
    playUiSfx('world_card');
    setView('world-intro');
  };

  const handleSelectCharacter = (entry: WorldCharacterEntry) => {
    if (transitionPhase || warnState !== 'closed') return;
    if (!unlockedSet.has(entry.id)) {
      playUiSfx('deny');
      showToast('아직 만나지 못한 동료예요');
      return;
    }
    playUiSfx('world_card');
    setSelectedCharId(entry.id);
    setDetailTab('profile');
    setView('character');
  };

  const handleOpenWarning = () => {
    if (transitionPhase || warnState !== 'closed') return;
    clearWarnTimers();
    playUiSfx('warn_open');

    const reduced = getReducedMotionPreferred();
    if (reduced) {
      setWarnMarqueeRunning(false);
      setWarnState('open');
      return;
    }

    setWarnMarqueeRunning(false);
    setWarnState('entering');

    const pushWarnTimer = (fn: () => void, ms: number) => {
      warnTimersRef.current.push(setTimeout(fn, ms));
    };

    // 0.2s ~ 1.0s: 경고띠 4줄 순차 당겨짐 + tape_pull ("칙—")
    for (const staggerMs of WARNING_CHOREOGRAPHY_MS.tapeStaggers) {
      pushWarnTimer(() => {
        playUiSfx('tape_pull');
      }, staggerMs);
    }

    // 1.2s: 마키 텍스트 흐름 개시
    pushWarnTimer(() => {
      setWarnMarqueeRunning(true);
    }, WARNING_CHOREOGRAPHY_MS.sirenStart);

    // 1.6s: 등장 완료 -> 대기(idle) 진입
    pushWarnTimer(() => {
      setWarnState('open');
    }, WARNING_CHOREOGRAPHY_MS.entranceTotal);
  };

  const handleCancelWarning = () => {
    if (transitionPhase || (warnState !== 'entering' && warnState !== 'open')) return;
    clearWarnTimers();
    stopUiSfx('siren_loop', 220);
    playUiSfx('back');

    const reduced = getReducedMotionPreferred();
    if (reduced) {
      setWarnState('closed');
      return;
    }

    setWarnMarqueeRunning(false);
    setWarnState('exiting');
    warnTimersRef.current.push(
      setTimeout(() => {
        setWarnState('closed');
      }, WARNING_CHOREOGRAPHY_MS.exitTotal),
    );
  };

  const handleEnterRestricted = (event?: MouseEvent<HTMLButtonElement>) => {
    if (transitionPhase) return;
    clearTransitionTimers();
    clearWarnTimers();
    stopUiSfx('siren_loop', 40);

    // 클릭 좌표 기반 유리 금감 원점 계산
    if (
      event &&
      typeof window !== 'undefined' &&
      window.innerWidth > 0 &&
      window.innerHeight > 0 &&
      (event.clientX > 0 || event.clientY > 0)
    ) {
      const xPct = Math.max(8, Math.min(92, (event.clientX / window.innerWidth) * 100));
      const yPct = Math.max(8, Math.min(92, (event.clientY / window.innerHeight) * 100));
      setClickOrigin({ xPct, yPct });
    } else {
      setClickOrigin({ xPct: 66, yPct: 56 });
    }

    setWarnState('closed');
    setWarnMarqueeRunning(false);
    setReturnChars(0);
    setRealNameChars(0);
    setTapeStates(['idle', 'idle', 'idle', 'idle']);
    setModalShattering(false);
    setNullBgMode('none');
    setNullBgSwapping(false);

    // 자막 구간 NULL 배경 그림 사전 디코드 (8.6s / 11.2s 무지연 표시)
    if (typeof Image !== 'undefined') {
      const preloadStand = new Image();
      preloadStand.src = cutNullStandUrl;
      const preloadReach = new Image();
      preloadReach.src = cutNullReachUrl;
    }

    const reducedMotion = getReducedMotionPreferred();
    setTransitionReduced(reducedMotion);
    setTransitionRunId((prev) => prev + 1);

    const pushTimer = (fn: () => void, ms: number) => {
      timersRef.current.push(setTimeout(fn, ms));
    };

    // 들어가기 즉시 기존 BGM 끊고 restricted.mp3 시작
    onRestrictedBgmChangeRef.current?.('start-restricted');

    if (reducedMotion) {
      const fadeIn = getReducedCutsceneStage('reduced-fadein');
      const ret = getReducedCutsceneStage('reduced-return');
      const lucid = getReducedCutsceneStage('reduced-lucid');
      const real = getReducedCutsceneStage('reduced-realname');
      const reveal = getReducedCutsceneStage('reduced-reveal');

      setTransitionPhase('reduced-fadein');

      pushTimer(() => {
        setTransitionPhase('reduced-return');
        setNullBgMode('stand');
        setReturnChars(returnSubtitleGraphemes.length);
        onRestrictedBgmChangeRef.current?.('duck-restricted');
      }, fadeIn.endMs);

      pushTimer(() => {
        setTransitionPhase('reduced-lucid');
        setNullBgMode('reach');
      }, ret.endMs);

      pushTimer(() => {
        setTransitionPhase('reduced-realname');
        setNullBgMode('none');
        setRealNameChars(realNameGraphemes.length);
        onRestrictedBgmChangeRef.current?.('unduck-restricted');
      }, lucid.endMs);

      // NULL 페이지 사전 마운트 (세계관 잔상 방지)
      pushTimer(() => {
        setNullTab('profile');
        setView('null');
      }, Math.max(real.startMs + 400, real.endMs - 600));

      pushTimer(() => {
        setTransitionPhase('reduced-reveal');
      }, reveal.startMs);

      pushTimer(() => {
        setTransitionPhase(null);
      }, CUTSCENE_REDUCED_TOTAL_MS);
      return;
    }

    const slowmo = getCutsceneStage('slow-motion');
    const tapeSnap = getCutsceneStage('tape-snap');
    const modalShatter = getCutsceneStage('modal-shatter');
    const vr = getCutsceneStage('vr-powerdown');
    const black = getCutsceneStage('black-silence');
    const subReturn = getCutsceneStage('sub-return');
    const subReturnGlitch = getCutsceneStage('sub-return-glitch');
    const subLucidFlicker = getCutsceneStage('sub-lucid-flicker');
    const subLucidShatter = getCutsceneStage('sub-lucid-shatter');
    const subRealName = getCutsceneStage('sub-realname');
    const bloom = getCutsceneStage('light-bloom');
    const reveal = getCutsceneStage('white-reveal');

    // 0.0s: 팍! 유리 금감 + 흰 섬광 + 짧은 흔들림 1회
    setTransitionPhase('glass-crack');
    playUiSfx('glass_crack');

    // 0.1 ~ 2.6s: 슬로우 모션 + 채도↓ + 붉은 균열 번짐 + slowmo_drag
    pushTimer(() => {
      setTransitionPhase('slow-motion');
      playUiSfx('slowmo_drag');
    }, slowmo.startMs);

    // 2.6 ~ 5.0s: 경고띠 4줄 0.5초 간격 고무줄 늘어짐 -> 툭 끊어짐
    pushTimer(() => {
      setTransitionPhase('tape-snap');
    }, tapeSnap.startMs);

    for (let i = 0; i < CAUTION_TAPES.length; i++) {
      const stretchAt = tapeSnap.startMs + i * CUTSCENE_TAPE_SNAP_STAGGER_MS;
      const snapAt = stretchAt + CUTSCENE_TAPE_STRETCH_MS;

      pushTimer(() => {
        playUiSfx('tape_stretch');
        setTapeStates((prev) => prev.map((st, idx) => (idx === i ? 'stretching' : st)));
      }, stretchAt);

      pushTimer(() => {
        playUiSfx('tape_snap');
        setTapeStates((prev) => prev.map((st, idx) => (idx === i ? 'snapped' : st)));
      }, snapAt);
    }

    // 4.8 ~ 6.0s: 경고창 글리치 조각 산산조각
    pushTimer(() => {
      setTransitionPhase('modal-shatter');
      setModalShattering(true);
      playUiSfx('glitch_shatter');
    }, modalShatter.startMs);

    // 5.6 ~ 8.4s: 길고 느린 VR 전원 꺼짐 ("후우웅…") + BGM 40% 덕킹
    pushTimer(() => {
      setTransitionPhase('vr-powerdown');
      playUiSfx('power_down_long');
      onRestrictedBgmChangeRef.current?.('duck-restricted');
    }, vr.startMs);

    // 8.4 ~ 8.8s: 완전 칠흑 정적 + NULL 페이지 사전 마운트 (세계관 화면 비침 원천 차단)
    pushTimer(() => {
      setNullTab('profile');
      setView('null');
      setTransitionPhase('black-silence');
    }, black.startMs);

    // 8.6 ~ 11.2s: NULL 배경 그림 1 (cut_null_stand) 검정에서 1.2s 천천히 떠오름
    pushTimer(() => {
      setNullBgMode('stand');
    }, CUTSCENE_BG_MS.standStart);

    // 8.8 ~ 10.6s: "돌아올 시간이야" 한 글자씩 타이핑 + 여운
    pushTimer(() => {
      setTransitionPhase('sub-return');
      setReturnChars(1);
      if (returnSubtitleGraphemes[0]?.trim()) {
        playUiSfx('subtitle_tick');
      }
    }, subReturn.startMs);

    const returnStepMs = 145;
    for (let i = 1; i < returnSubtitleGraphemes.length; i++) {
      const nextCount = i + 1;
      const ch = returnSubtitleGraphemes[i] ?? '';
      pushTimer(() => {
        setReturnChars(nextCount);
        if (ch.trim()) {
          playUiSfx('subtitle_tick');
        }
      }, subReturn.startMs + i * returnStepMs);
    }

    // 10.6 ~ 11.2s: 자막 1 노이즈 글리치에 먹혀 소멸
    pushTimer(() => {
      setTransitionPhase('sub-return-glitch');
      playUiSfx('glitch_burst');
    }, subReturnGlitch.startMs);

    // 11.2 ~ 13.4s: 배경 치직! 전환(cut_null_reach, 0.35s) + "루시드" 고장난 형광등 불규칙 깜빡임
    pushTimer(() => {
      setTransitionPhase('sub-lucid-flicker');
      setNullBgMode('reach');
      setNullBgSwapping(true);
      playUiSfx('glitch_swap');
    }, subLucidFlicker.startMs);

    pushTimer(() => {
      setNullBgSwapping(false);
    }, CUTSCENE_BG_MS.reachStart + CUTSCENE_BG_MS.glitchSwapDuration);

    for (const tickOffset of CUTSCENE_LUCID_FLICKER_TICKS_MS) {
      pushTimer(() => {
        playUiSfx('flicker_tick');
      }, subLucidFlicker.startMs + tickOffset);
    }

    // 13.4 ~ 13.9s: "루시드" + NULL 그림(cut_null_reach) 유리처럼 함께 산산조각 + glass_shatter ("쨍그랑")
    pushTimer(() => {
      setTransitionPhase('sub-lucid-shatter');
      setNullBgSwapping(false);
      setNullBgMode('shatter');
      playUiSfx('glass_shatter');
    }, subLucidShatter.startMs);

    // 13.9s: 깨짐 완료 -> NULL 배경 완전 제거 후 검은 화면에서 본명 따—다—단!
    pushTimer(() => {
      setNullBgMode('none');
    }, CUTSCENE_BG_MS.shatterEnd);

    // 13.9 ~ 15.4s: 유저 본명(또는 "???") 따—다—단! + 빨강→하양 + BGM 100% 복원
    pushTimer(() => {
      setTransitionPhase('sub-realname');
      onRestrictedBgmChangeRef.current?.('unduck-restricted');
    }, subRealName.startMs);

    const nameCount = Math.max(1, realNameGraphemes.length);
    const nameStepMs = nameCount <= 3 ? 340 : Math.max(120, Math.floor(960 / nameCount));
    for (let i = 0; i < realNameGraphemes.length; i++) {
      const nextCount = i + 1;
      const variant = pickRealNameHitVariant(i, realNameGraphemes.length);
      pushTimer(() => {
        setRealNameChars(nextCount);
        playUiSfx('name_hit', { variant });
      }, subRealName.startMs + i * nameStepMs);
    }

    // 15.0 ~ 16.4s: 정중앙 단일 하얀 빛 폭발 + 충격파 고리 3겹 + light_swell
    pushTimer(() => {
      setTransitionPhase('light-bloom');
      playUiSfx('light_swell');
    }, bloom.startMs);

    // 16.4 ~ 17.0s: 순백 화면이 부드럽게 걷히며 새 NULL 페이지 직결
    pushTimer(() => {
      setTransitionPhase('white-reveal');
    }, reveal.startMs);

    // 17.0s: 연출 완료
    pushTimer(() => {
      setTransitionPhase(null);
    }, CUTSCENE_TOTAL_MS);
  };

  const handleExitNull = () => {
    if (transitionPhase) return;
    playUiSfx('back');
    setView('main');
    onRestrictedBgmChangeRef.current?.('restore');
  };

  const handleBackToMain = () => {
    if (transitionPhase) return;
    playUiSfx('back');
    setView('main');
  };

  const visibleReturnSubtitle = returnSubtitleGraphemes.slice(0, returnChars).join('');
  const visibleRealNameChars = realNameGraphemes.slice(0, realNameChars);
  const isNullView = view === 'null';
  const showWarnModal = warnState !== 'closed';

  const showCutsceneSceneA =
    transitionPhase === 'glass-crack' ||
    transitionPhase === 'slow-motion' ||
    transitionPhase === 'tape-snap' ||
    transitionPhase === 'modal-shatter' ||
    transitionPhase === 'vr-powerdown';

  const activeNullTabMeta =
    NULL_TABS.find((t) => t.id === nullTab) ?? NULL_TABS[0]!;

  return (
    <main
      className={`rt-screen rt-world ${isNullView ? 'rt-world--null' : 'rt-world--cinema'}`}
      aria-label="세계관 화면"
      data-testid="world-screen"
      data-world-view={view}
      style={
        {
          '--rt-world-bg-img': worldBgCssVar,
          '--rt-world-banner-img': worldBannerCssVar,
        } as CSSProperties
      }
    >
      {/* ───── 1. 세계관 메인 (B안 · 영화 타이틀 톤) ───── */}
      {view === 'main' && (
        <div className="rt-world__stage" data-testid="world-main">
          <div className="rt-world__letterbox rt-world__letterbox--top" aria-hidden="true" />
          <div className="rt-world__bgslot" aria-hidden="true" data-testid="world-bgslot" />

          <div className="rt-world__scroll">
            <header className="rt-world__header">
              <div className="rt-world__kicker">{WORLD_DATA.worldIntro.kicker}</div>
              <h1 className="rt-world__title">{WORLD_DATA.worldIntro.title}</h1>
              <div className="rt-world__subtitle">{WORLD_DATA.worldIntro.subtitle}</div>
            </header>

            <button
              type="button"
              className="rt-world-card rt-world-banner"
              data-testid="world-intro-banner"
              data-sfx="none"
              onClick={handleOpenBanner}
            >
              <span className="rt-world-banner__bg" aria-hidden="true" />
              <span className="rt-world-card__lab rt-world-banner__lab">
                <span className="rt-world-card__en" style={{ color: '#cfc7b0' }}>
                  {WORLD_DATA.worldIntro.bannerEn}
                </span>
                <span className="rt-world-card__ko">{WORLD_DATA.worldIntro.bannerKo}</span>
              </span>
              <span className="rt-world-card__go" aria-hidden="true">
                {WORLD_DATA.worldIntro.bannerAction}
              </span>
            </button>

            <section className="rt-world__grid" aria-label="동료 목록">
              {WORLD_DATA.characters.map((entry) => {
                const unlocked = unlockedSet.has(entry.id);
                const artSrc = resolvePublicAsset(entry.cardArt.path);
                const isDot = entry.cardArt.kind === 'dot';
                const glowColor = entry.cardArt.glowColor ?? entry.color;

                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`rt-world-card rt-world-char ${unlocked ? '' : 'rt-world-char--locked'}`.trim()}
                    data-testid={`world-card-${entry.id}`}
                    data-locked={unlocked ? 'false' : 'true'}
                    data-sfx="none"
                    style={
                      isDot && entry.cardArt.bgGradient
                        ? { background: entry.cardArt.bgGradient }
                        : undefined
                    }
                    onClick={() => handleSelectCharacter(entry)}
                  >
                    <img
                      src={artSrc}
                      alt={unlocked ? `${entry.nameKo} 카드` : '잠긴 동료 실루엣'}
                      className={`rt-world-card__img ${isDot ? 'rt-world-card__img--px' : ''}`.trim()}
                      style={{
                        ...(entry.cardArt.objectPosition
                          ? { objectPosition: entry.cardArt.objectPosition }
                          : undefined),
                        ...(!unlocked
                          ? { filter: `brightness(0) drop-shadow(0 0 6px ${glowColor})` }
                          : undefined),
                      }}
                    />
                    <span className="rt-world-card__shade" aria-hidden="true" />
                    {!unlocked && (
                      <span
                        className="rt-world-card__lock"
                        data-testid={`world-card-lock-${entry.id}`}
                      >
                        {entry.joinZone}구역에서 합류
                      </span>
                    )}
                    <span className="rt-world-card__lab">
                      <span className="rt-world-card__en" style={{ color: entry.color }}>
                        {unlocked ? entry.nameEn : '? ? ?'}
                      </span>
                      <span className="rt-world-card__ko">{unlocked ? entry.nameKo : '???'}</span>
                    </span>
                    {unlocked && (
                      <span className="rt-world-card__go" aria-hidden="true">
                        ›
                      </span>
                    )}
                  </button>
                );
              })}
            </section>

            <button
              type="button"
              className="rt-world-forbid"
              data-testid="world-restricted-btn"
              data-sfx="none"
              onClick={handleOpenWarning}
            >
              <span className="rt-world-forbid__in">
                <span className="rt-world-forbid__ic" aria-hidden="true">
                  !
                </span>
                <span className="rt-world-forbid__text">
                  출입 금지 구역
                  <small>RESTRICTED · 접근 주의</small>
                </span>
                <span className="rt-world-forbid__arrow" aria-hidden="true">
                  ▶
                </span>
              </span>
            </button>
          </div>

          <div className="rt-world__letterbox rt-world__letterbox--bottom" aria-hidden="true" />
          <div className="rt-world__grain" aria-hidden="true" />
        </div>
      )}

      {/* ───── 2. 레트로니아 소개 (빈 틀) ───── */}
      {view === 'world-intro' && (
        <div className="rt-world__stage rt-world-intro" data-testid="world-intro-detail">
          <div className="rt-world__letterbox rt-world__letterbox--top" aria-hidden="true" />
          <button
            type="button"
            className="rt-world-detail__back"
            data-testid="world-intro-back"
            data-sfx="none"
            onClick={handleBackToMain}
          >
            ‹ BACK
          </button>

          <div className="rt-world-intro__body">
            <div className="rt-world__kicker">{WORLD_DATA.worldIntro.bannerEn}</div>
            <h1 className="rt-world-intro__title">{WORLD_DATA.worldIntro.detailTitle}</h1>
            <div className="rt-world-intro__box">{WORLD_DATA.worldIntro.detailBody}</div>
          </div>

          <div className="rt-world__letterbox rt-world__letterbox--bottom" aria-hidden="true" />
          <div className="rt-world__grain" aria-hidden="true" />
        </div>
      )}

      {/* ───── 3. 인물 상세 (detB 톤) ───── */}
      {view === 'character' && (
        <div
          className="rt-world__stage rt-world-detail"
          data-testid={`world-detail-${selectedCharacter.id}`}
          style={{ '--rt-world-char-color': selectedCharacter.color } as CSSProperties}
        >
          <div className="rt-world__letterbox rt-world__letterbox--top" aria-hidden="true" />
          <button
            type="button"
            className="rt-world-detail__back"
            data-testid="world-detail-back"
            data-sfx="none"
            onClick={handleBackToMain}
          >
            ‹ BACK
          </button>

          <div className="rt-world-detail__scroll">
            <div
              className={`rt-world-detail__hero ${
                selectedCharacter.heroArt.kind === 'dot' ? 'rt-world-detail__hero--dot' : ''
              }`.trim()}
              style={
                selectedCharacter.heroArt.kind === 'dot' && selectedCharacter.heroArt.bgGradient
                  ? { background: selectedCharacter.heroArt.bgGradient }
                  : undefined
              }
            >
              <img
                src={resolvePublicAsset(selectedCharacter.heroArt.path)}
                alt={`${selectedCharacter.nameKo} 상세 이미지`}
                className={
                  selectedCharacter.heroArt.kind === 'dot'
                    ? 'rt-world-detail__hero-dot'
                    : 'rt-world-detail__hero-img'
                }
                style={
                  selectedCharacter.heroArt.kind === 'illust' &&
                  selectedCharacter.heroArt.objectPosition
                    ? { objectPosition: selectedCharacter.heroArt.objectPosition }
                    : selectedCharacter.heroArt.kind === 'dot'
                      ? {
                          filter: `drop-shadow(0 0 18px ${selectedCharacter.heroArt.glowColor ?? selectedCharacter.color})`,
                        }
                      : undefined
                }
              />
              <div className="rt-world-detail__hero-fade" aria-hidden="true" />

              <div className="rt-world-detail__name">
                <div
                  className={`rt-world-detail__en ${
                    selectedCharacter.nameEn.length >= 5 ? 'rt-world-detail__en--compact' : ''
                  }`.trim()}
                >
                  {selectedCharacter.nameEn}
                </div>
                <div className="rt-world-detail__ko">
                  {selectedCharacter.nameKo}
                  <small>{selectedCharacter.intro}</small>
                </div>
              </div>
            </div>

            <div className="rt-world-detail__content">
              <div className="rt-world-detail__quote">
                <span>“{selectedCharacter.quote}”</span>
              </div>

              <div className="rt-world-detail__chips">
                <span>
                  역할 <b>{selectedCharacter.role}</b>
                </span>
                <span>
                  색 <b>{selectedCharacter.colorLabel}</b>
                </span>
                <span>
                  합류 <b>{selectedCharacter.joinChapter}</b>
                </span>
              </div>

              <div className="rt-world-detail__stabs" role="tablist" aria-label="인물 정보 탭">
                {DETAIL_TABS.map((tab) => {
                  const active = detailTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`world-detail-tab-${tab.id}`}
                      className={`rt-world-detail__stab ${active ? 'is-on' : ''}`.trim()}
                      onClick={() => setDetailTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="rt-world-detail__panel" data-testid="world-detail-panel">
                {detailTab === 'profile' && (
                  <>
                    <h4>PERSONALITY</h4>
                    <p>{selectedCharacter.personality}</p>
                    <h4>TMI</h4>
                    <p>{selectedCharacter.tmi.join(' / ')}</p>
                  </>
                )}
                {detailTab === 'combat' && (
                  <>
                    <h4>COMBAT STYLE</h4>
                    <p>{selectedCharacter.combat}</p>
                  </>
                )}
                {detailTab === 'relations' && (
                  <>
                    <h4>RELATIONS</h4>
                    <p>{selectedCharacter.relations}</p>
                  </>
                )}
                {detailTab === 'fragments' && (
                  <>
                    <h4>MEMORY FRAGMENTS</h4>
                    <div
                      className="rt-world-detail__wip"
                      data-testid="world-detail-fragments-wip"
                    >
                      호감도로 열리는 이야기 — 준비 중
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="rt-world__grain" aria-hidden="true" />
        </div>
      )}

      {/* ───── 4. NULL 페이지 (검정 #060606 + 붉은 글리치 + null_full.webp) ───── */}
      {view === 'null' && (
        <div className="rt-world__stage rt-world-null" data-testid="world-null-page">
          <div className="rt-world-null__grid" aria-hidden="true" />
          <div className="rt-world-null__aura" aria-hidden="true" />
          <div className="rt-world-null__scanlines" aria-hidden="true" />
          <div className="rt-world-null__streak" aria-hidden="true" />

          {/* 가장자리 떠다니는 붉은 픽셀 블록들 */}
          <div className="rt-world-null__pixels" aria-hidden="true">
            {NULL_EDGE_PIXELS.map((px, idx) => (
              <span
                key={idx}
                className="rt-world-null__px"
                style={
                  {
                    [px.side]: px.offset,
                    top: px.top,
                    width: px.size,
                    height: px.size,
                    animationDuration: px.dur,
                    animationDelay: px.delay,
                  } as CSSProperties
                }
              />
            ))}
          </div>

          <div className="rt-world-null__scroll">
            <div className="rt-world-null__top">
              <button
                type="button"
                className="rt-world-null__exit"
                data-testid="world-null-exit"
                data-sfx="none"
                onClick={handleExitNull}
              >
                ‹ EXIT
              </button>
              <div className="rt-world-null__k">{NULL_DATA.sectorLabel}</div>
            </div>

            <header className="rt-world-null__hd">
              <h1 className="rt-world-null__t" data-text={NULL_DATA.codename}>
                {NULL_DATA.codename}
              </h1>
              <div className="rt-world-null__ko-wrap">
                <span className="rt-world-null__ko">{NULL_DATA.realName}</span>
                <span className="rt-world-null__ko-bar" aria-hidden="true" />
              </div>
            </header>

            {/* 중앙 null_full.webp 전신 (0.8s 픽셀 조립 등장 + 부드러운 부유 + 붉은 픽셀 어긋남 글리치) */}
            <div className="rt-world-null__art-stage">
              {(!transitionPhase ||
                transitionPhase === 'white-reveal' ||
                transitionPhase === 'reduced-reveal') && (
                <div key={`null-art-${transitionRunId}`} className="rt-world-null__art-assembly">
                  <div className="rt-world-null__art-float">
                    <img
                      src={nullFullArtUrl}
                      alt="NULL 전신 일러스트"
                      className="rt-world-null__art-img"
                      data-testid="world-null-art"
                    />
                    <img
                      src={nullFullArtUrl}
                      alt=""
                      aria-hidden="true"
                      className="rt-world-null__art-ghost rt-world-null__art-ghost--a"
                    />
                    <img
                      src={nullFullArtUrl}
                      alt=""
                      aria-hidden="true"
                      className="rt-world-null__art-ghost rt-world-null__art-ghost--b"
                    />
                  </div>
                  <div className="rt-world-null__art-scan" aria-hidden="true" />
                </div>
              )}
              <div className="rt-world-null__art-floor" aria-hidden="true" />
            </div>

            {/* NULL 데이터 영역 (summary 비어 있으면 검열 바 + DATA CORRUPTED) */}
            <section className="rt-world-null__data" data-testid="world-null-placeholder">
              {NULL_DATA.summary ? (
                <p className="rt-world-null__summary">{NULL_DATA.summary}</p>
              ) : (
                <>
                  <div className="rt-world-null__redact" aria-hidden="true">
                    <span style={{ width: '74%' }} />
                    <span style={{ width: '92%' }} />
                    <span style={{ width: '56%' }} />
                  </div>
                  <div className="rt-world-null__corrupted">[ DATA CORRUPTED — 추후 공개 ]</div>
                </>
              )}
            </section>

            {/* 하위 탭 3개 (프로필 / 관계 / 기록 조각) */}
            <div className="rt-world-null__tabs" role="tablist" aria-label="NULL 기록 탭">
              {NULL_TABS.map((tab) => {
                const active = nullTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`world-null-tab-${tab.id}`}
                    className={`rt-world-null__tab ${active ? 'is-on' : ''}`.trim()}
                    onClick={() => setNullTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="rt-world-null__panel" data-testid="world-null-tab-panel">
              <div className="rt-world-null__panel-code">{activeNullTabMeta.code}</div>
              <div className="rt-world-null__panel-bars" aria-hidden="true">
                <span style={{ width: '64%' }} />
                <span style={{ width: '42%' }} />
              </div>
              <div className="rt-world-null__panel-wip">준비 중</div>
            </div>
          </div>
        </div>
      )}

      {/* ───── 경고창 (1.6초 부드러운 등장 + 대기 중 버그 균열 글리치 + 0.8초 역순 퇴장) ───── */}
      {showWarnModal && (
        <div
          className={`rt-world-warn rt-world-warn--${warnState}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="rt-world-warn-heading"
          data-testid="world-warn-modal"
          data-warn-state={warnState}
        >
          <div className="rt-world-warn__backdrop" aria-hidden="true" />
          <div className="rt-warn-beacon" aria-hidden="true" data-testid="world-warn-beacon" />
          <div className="rt-warn-vignette" aria-hidden="true" />

          {/* 경고창 뒤쪽 경고띠 3줄 */}
          <div className="rt-warn-tapes rt-warn-tapes--back" aria-hidden="true">
            {CAUTION_TAPES.map((spec, idx) =>
              spec.layer === 'back' ? (
                <CautionTapeBand
                  key={spec.id}
                  spec={spec}
                  index={idx}
                  warnState={warnState}
                  marqueeRunning={warnMarqueeRunning}
                />
              ) : null,
            )}
          </div>

          <div
            className={`rt-world-warn__box ${warnBugRift ? 'is-bugrift' : ''}`.trim()}
            data-testid="world-warn-box"
            data-bugrift={warnBugRift ? 'true' : 'false'}
          >
            <WarningBoxContent
              interactive={warnState !== 'exiting'}
              onCancel={handleCancelWarning}
              onEnter={handleEnterRestricted}
            />

            {/* 0.9s 팝업 시 짧은 붉은 글리치 파편 플래시 */}
            {warnState === 'entering' && (
              <div className="rt-warn-pop-glitch" aria-hidden="true">
                <span className="rt-warn-pop-glitch__s1" />
                <span className="rt-warn-pop-glitch__s2" />
                <span className="rt-warn-pop-glitch__s3" />
              </div>
            )}

            {/* 대기 중 1.5~3.0초 무작위 버그 균열 글리치 (박스 흔들림 없이 테두리·텍스트 위로만 스침) */}
            {warnBugRift && (
              <div className="rt-warn-bugrift" aria-hidden="true" data-testid="world-warn-bugrift">
                <span className="rt-warn-bugrift__slice rt-warn-bugrift__slice--1" />
                <span className="rt-warn-bugrift__slice rt-warn-bugrift__slice--2" />
                <span className="rt-warn-bugrift__slice rt-warn-bugrift__slice--3" />
                {WARN_BUG_RIFT_CUBES.map((cube, idx) => (
                  <i
                    key={idx}
                    className={`rt-warn-bugrift__cube rt-warn-bugrift__cube--${cube.tone}`}
                    style={{
                      left: cube.left,
                      top: cube.top,
                      width: cube.size,
                      height: cube.size,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* 경고창 앞쪽 경고띠 1줄 */}
          <div className="rt-warn-tapes rt-warn-tapes--front" aria-hidden="true">
            {CAUTION_TAPES.map((spec, idx) =>
              spec.layer === 'front' ? (
                <CautionTapeBand
                  key={spec.id}
                  spec={spec}
                  index={idx}
                  warnState={warnState}
                  marqueeRunning={warnMarqueeRunning}
                />
              ) : null,
            )}
          </div>
        </div>
      )}

      {/* ───── 출입 금지 구역 17초 컷씬 오버레이 (단일 타이밍 설정 연동) ───── */}
      {transitionPhase && (
        <div
          key={transitionRunId}
          className={`rt-null-tx rt-null-tx--${transitionPhase} ${
            transitionReduced ? 'rt-null-tx--reduced' : 'rt-null-tx--cs17'
          }`}
          style={cutsceneCssVars}
          role="presentation"
          aria-live="assertive"
          data-testid="world-restricted-transition"
          data-phase={transitionPhase}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {!transitionReduced ? (
            <>
              {/* Scene A (0.0 ~ 6.0s): 유리 금감 -> 슬로우 모션 -> 경고띠 4줄 순차 끊어짐 -> 경고창 산산조각 */}
              {showCutsceneSceneA && (
                <div className="rt-cs17-scene-a" aria-hidden="true">
                  <div className="rt-cs17-beacon-slow" />
                  <div className="rt-cs17-vignette-slow" />

                  <div className="rt-warn-tapes rt-warn-tapes--back">
                    {CAUTION_TAPES.map((spec, idx) =>
                      spec.layer === 'back' ? (
                        <CautionTapeBand
                          key={`cs-${spec.id}`}
                          spec={spec}
                          index={idx}
                          cutsceneState={tapeStates[idx] ?? 'idle'}
                        />
                      ) : null,
                    )}
                  </div>

                  <div className="rt-cs17-modal-wrap">
                    {!modalShattering ? (
                      <div className="rt-world-warn__box rt-cs17-modal-box">
                        <WarningBoxContent interactive={false} />
                      </div>
                    ) : (
                      <div className="rt-cs17-modal-shards">
                        {MODAL_SHATTER_SHARDS.map((shard, idx) => (
                          <div
                            key={idx}
                            className="rt-cs17-modal-shard"
                            style={
                              {
                                clipPath: shard.clip,
                                '--sh-x': shard.tx,
                                '--sh-y': shard.ty,
                                '--sh-r': shard.rot,
                                animationDelay: shard.delay,
                              } as CSSProperties
                            }
                          >
                            <div className="rt-world-warn__box rt-cs17-modal-box">
                              <WarningBoxContent interactive={false} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rt-warn-tapes rt-warn-tapes--front">
                    {CAUTION_TAPES.map((spec, idx) =>
                      spec.layer === 'front' ? (
                        <CautionTapeBand
                          key={`cs-${spec.id}`}
                          spec={spec}
                          index={idx}
                          cutsceneState={tapeStates[idx] ?? 'idle'}
                        />
                      ) : null,
                    )}
                  </div>

                  {/* 클릭 지점에서 퍼지는 거미줄 유리 금감 + 붉은 빛 번짐 */}
                  <svg
                    className="rt-cs17-crack-svg"
                    viewBox="0 0 390 844"
                    preserveAspectRatio="none"
                  >
                    <g className="rt-cs17-crack-white">
                      {crackGeo.rays.map((ray, idx) => (
                        <g key={`w-${idx}`}>
                          <path d={ray.mainD} />
                          <path d={ray.branchD} className="rt-cs17-crack-branch" />
                        </g>
                      ))}
                      {crackGeo.rings.map((ringD, idx) => (
                        <path key={`wr-${idx}`} d={ringD} className="rt-cs17-crack-ring" />
                      ))}
                      <circle cx={crackGeo.cx} cy={crackGeo.cy} r="4.5" fill="#ffffff" />
                    </g>
                    <g className="rt-cs17-crack-red">
                      {crackGeo.rays.map((ray, idx) => (
                        <g key={`r-${idx}`}>
                          <path d={ray.mainD} className="rt-cs17-crack-red-glow" />
                          <path d={ray.mainD} className="rt-cs17-crack-red-core" />
                          <path d={ray.branchD} className="rt-cs17-crack-red-core" />
                        </g>
                      ))}
                      {crackGeo.rings.map((ringD, idx) => (
                        <path key={`rr-${idx}`} d={ringD} className="rt-cs17-crack-red-core" />
                      ))}
                      <circle cx={crackGeo.cx} cy={crackGeo.cy} r="7" fill="#ff2a36" />
                    </g>
                  </svg>

                  {/* 0.0 ~ 0.12s 흰 섬광 */}
                  <div className="rt-cs17-flash" />
                </div>
              )}

              {/* Scene B (5.6 ~ 8.4s): 길고 느린 VR 전원 꺼짐 ("후우웅…") */}
              <div className="rt-cs17-stage-vr" aria-hidden="true">
                <div className="rt-cs17-vr-lens" />
                <div className="rt-cs17-vr-squish" />
                <div className="rt-cs17-vr-line" />
                <div className="rt-cs17-vr-afterglow" />
                <div className="rt-cs17-vr-dot" />
              </div>

              {/* Scene C-BG (8.6 ~ 13.9s): 자막 구간 NULL 배경 그림 (stand -> 치직! -> reach -> 유리 깨짐 후 제거) */}
              {nullBgMode !== 'none' && (
                <div
                  className={`rt-cs17-stage-bg rt-cs17-stage-bg--${nullBgMode}`}
                  data-testid="world-cutscene-bg"
                  data-bg-mode={nullBgMode}
                  aria-hidden="true"
                >
                  {nullBgMode === 'stand' && (
                    <div className="rt-cs17-bg-stand">
                      <div className="rt-cs17-bg-stand__motion">
                        <img
                          src={cutNullStandUrl}
                          alt=""
                          className="rt-cs17-bg-img rt-cs17-bg-img--stand"
                          data-testid="world-cutscene-bg-stand"
                        />
                      </div>
                      <div className="rt-cs17-bg-stand__tint" />
                      <div className="rt-cs17-bg-cape-sparkles">
                        {NULL_BG_CAPE_SPARKLES.map((sp, idx) => (
                          <i
                            key={idx}
                            className="rt-cs17-bg-sparkle"
                            style={
                              {
                                left: sp.left,
                                top: sp.top,
                                width: sp.size,
                                height: sp.size,
                                animationDelay: sp.delay,
                                animationDuration: sp.dur,
                              } as CSSProperties
                            }
                          />
                        ))}
                      </div>
                      <div className="rt-cs17-bg-stand__glitch-line" />
                    </div>
                  )}

                  {nullBgMode === 'reach' && (
                    <div className="rt-cs17-bg-reach">
                      <div className="rt-cs17-bg-reach__motion">
                        <img
                          src={cutNullReachUrl}
                          alt=""
                          className="rt-cs17-bg-img rt-cs17-bg-img--reach"
                          data-testid="world-cutscene-bg-reach"
                        />
                      </div>
                      <div className="rt-cs17-bg-reach__vignette" />
                      {nullBgSwapping && (
                        <div
                          className="rt-cs17-bg-swap"
                          data-testid="world-cutscene-bg-swap"
                        >
                          <img
                            src={cutNullStandUrl}
                            alt=""
                            className="rt-cs17-bg-swap__slice rt-cs17-bg-swap__slice--1"
                          />
                          <img
                            src={cutNullReachUrl}
                            alt=""
                            className="rt-cs17-bg-swap__slice rt-cs17-bg-swap__slice--2"
                          />
                          <img
                            src={cutNullReachUrl}
                            alt=""
                            className="rt-cs17-bg-swap__slice rt-cs17-bg-swap__slice--3"
                          />
                          <div className="rt-cs17-bg-swap__flash" />
                        </div>
                      )}
                    </div>
                  )}

                  {nullBgMode === 'shatter' && (
                    <div
                      className="rt-cs17-bg-shatter"
                      data-testid="world-cutscene-bg-shatter"
                    >
                      {NULL_BG_SHATTER_SHARDS.map((shard, idx) => (
                        <div
                          key={idx}
                          className="rt-cs17-bg-shard"
                          style={
                            {
                              clipPath: shard.clip,
                              '--bgs-x': shard.tx,
                              '--bgs-y': shard.ty,
                              '--bgs-r': shard.rot,
                              animationDelay: shard.delay,
                            } as CSSProperties
                          }
                        >
                          <img
                            src={cutNullReachUrl}
                            alt=""
                            className="rt-cs17-bg-img rt-cs17-bg-img--reach-shatter"
                          />
                        </div>
                      ))}
                      {NULL_BG_SHATTER_PIXELS.map((px, idx) => (
                        <span
                          key={idx}
                          className="rt-cs17-bg-shatter-px"
                          style={
                            {
                              left: px.left,
                              top: px.top,
                              width: px.size,
                              height: px.size,
                              '--px-x': px.tx,
                              '--px-y': px.ty,
                              animationDelay: px.delay,
                            } as CSSProperties
                          }
                        />
                      ))}
                      <div className="rt-cs17-bg-shatter-flash" />
                    </div>
                  )}
                </div>
              )}

              {/* Scene D (8.8 ~ 15.4s): 3단계 자막 ("돌아올 시간이야" -> "루시드" -> 본명/???) */}
              <div className="rt-cs17-stage-sub">
                <div className="rt-cs17-sub-halo" aria-hidden="true" />

                {/* Act 1: "돌아올 시간이야" 타이핑 -> 노이즈 글리치 먹힘 */}
                {(transitionPhase === 'sub-return' ||
                  transitionPhase === 'sub-return-glitch') && (
                  <div
                    className={`rt-cs17-return-wrap ${
                      transitionPhase === 'sub-return-glitch' ? 'is-eaten' : ''
                    }`.trim()}
                  >
                    <div
                      className="rt-cs17-subtitle rt-cs17-subtitle--return"
                      data-testid="world-restricted-subtitle"
                    >
                      {visibleReturnSubtitle}
                    </div>
                    {transitionPhase === 'sub-return-glitch' && (
                      <div className="rt-cs17-return-static" aria-hidden="true">
                        <span className="rt-cs17-return-bar rt-cs17-return-bar--1" />
                        <span className="rt-cs17-return-bar rt-cs17-return-bar--2" />
                        <span className="rt-cs17-return-bar rt-cs17-return-bar--3" />
                      </div>
                    )}
                  </div>
                )}

                {/* Act 2: "루시드" 형광등 불규칙 깜빡임 -> 유리 파편 낙하 */}
                {transitionPhase === 'sub-lucid-flicker' && (
                  <div
                    className="rt-cs17-subtitle rt-cs17-subtitle--lucid"
                    data-testid="world-restricted-subtitle"
                  >
                    {LUCID_SUBTITLE}
                  </div>
                )}

                {transitionPhase === 'sub-lucid-shatter' && (
                  <div
                    className="rt-cs17-lucid-shatter"
                    data-testid="world-restricted-subtitle"
                  >
                    <span className="rt-cs17-sr-only">{LUCID_SUBTITLE}</span>
                    {LUCID_GLASS_SHARDS.map((shard, idx) => (
                      <div
                        key={idx}
                        className="rt-cs17-glass-shard"
                        aria-hidden="true"
                        style={
                          {
                            clipPath: shard.clip,
                            '--gs-x': shard.tx,
                            '--gs-y': shard.ty,
                            '--gs-r': shard.rot,
                            animationDelay: shard.delay,
                          } as CSSProperties
                        }
                      >
                        {LUCID_SUBTITLE}
                      </div>
                    ))}
                  </div>
                )}

                {/* Act 3: 유저 본명(없으면 ???) 한 글자씩 따—다—단! 빨강→하양 */}
                {(transitionPhase === 'sub-realname' || transitionPhase === 'light-bloom') && (
                  <div
                    className={`rt-cs17-realname-wrap ${
                      transitionPhase === 'light-bloom' ? 'is-blooming' : ''
                    }`.trim()}
                    data-testid="world-restricted-realname"
                  >
                    {visibleRealNameChars.map((ch, idx) => (
                      <span key={`${transitionRunId}-${idx}`} className="rt-cs17-name-char">
                        <span className="rt-cs17-name-ring" aria-hidden="true" />
                        <span className="rt-cs17-name-flash" aria-hidden="true" />
                        <span className="rt-cs17-name-glyph">{ch}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Scene E (15.0 ~ 17.0s): 정중앙 단일 SVG 하얀 빛 폭발 + 동심원 3겹 -> 순백 걷히며 NULL 페이지 */}
              <div className="rt-cs17-stage-bloom" aria-hidden="true">
                <svg
                  className="rt-cs-bloom-svg"
                  viewBox="0 0 390 844"
                  preserveAspectRatio="xMidYMid slice"
                >
                  <defs>
                    <radialGradient id="rtCs17BloomGrad" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="34%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="56%" stopColor="#ffdce0" stopOpacity="0.95" />
                      <stop offset="74%" stopColor="#ff2a36" stopOpacity="0.72" />
                      <stop offset="92%" stopColor="#800612" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <circle
                    cx="195"
                    cy="422"
                    r="560"
                    fill="url(#rtCs17BloomGrad)"
                    className="rt-cs17-bloom-core-svg"
                  />
                  <g className="rt-cs17-ring-svg rt-cs17-ring-svg--1">
                    <circle
                      cx="195"
                      cy="422"
                      r="460"
                      fill="none"
                      stroke="#ff384c"
                      strokeOpacity="0.45"
                      strokeWidth="34"
                    />
                    <circle
                      cx="195"
                      cy="422"
                      r="460"
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity="0.96"
                      strokeWidth="12"
                    />
                  </g>
                  <g className="rt-cs17-ring-svg rt-cs17-ring-svg--2">
                    <circle
                      cx="195"
                      cy="422"
                      r="460"
                      fill="none"
                      stroke="#ff5266"
                      strokeOpacity="0.35"
                      strokeWidth="24"
                    />
                    <circle
                      cx="195"
                      cy="422"
                      r="460"
                      fill="none"
                      stroke="#ffeef0"
                      strokeOpacity="0.9"
                      strokeWidth="8"
                    />
                  </g>
                  <g className="rt-cs17-ring-svg rt-cs17-ring-svg--3">
                    <circle
                      cx="195"
                      cy="422"
                      r="460"
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity="0.3"
                      strokeWidth="18"
                    />
                    <circle
                      cx="195"
                      cy="422"
                      r="460"
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity="0.88"
                      strokeWidth="5"
                    />
                  </g>
                </svg>
                <div className="rt-cs17-whiteout" />
              </div>
            </>
          ) : (
            /* prefers-reduced-motion: 줌·글리치·깨짐 없이 부드러운 교차 페이드 + 약 10초 시퀀스로 3단계 자막 전부 표시 */
            <div className="rt-cs17-reduced-wrap">
              <div
                className={`rt-cs17-reduced-veil rt-cs17-reduced-veil--${transitionPhase}`}
                aria-hidden="true"
              />
              {nullBgMode !== 'none' && (
                <div
                  className="rt-cs17-reduced-bg"
                  data-testid="world-cutscene-bg"
                  data-bg-mode={nullBgMode}
                  aria-hidden="true"
                >
                  {nullBgMode === 'stand' && (
                    <div className="rt-cs17-reduced-bg__layer rt-cs17-reduced-bg__layer--in">
                      <img
                        src={cutNullStandUrl}
                        alt=""
                        className="rt-cs17-bg-img rt-cs17-bg-img--stand"
                        data-testid="world-cutscene-bg-stand"
                      />
                      <div className="rt-cs17-bg-stand__tint" />
                    </div>
                  )}
                  {nullBgMode === 'reach' && (
                    <>
                      <div className="rt-cs17-reduced-bg__layer rt-cs17-reduced-bg__layer--out">
                        <img
                          src={cutNullStandUrl}
                          alt=""
                          className="rt-cs17-bg-img rt-cs17-bg-img--stand"
                        />
                        <div className="rt-cs17-bg-stand__tint" />
                      </div>
                      <div className="rt-cs17-reduced-bg__layer rt-cs17-reduced-bg__layer--in">
                        <img
                          src={cutNullReachUrl}
                          alt=""
                          className="rt-cs17-bg-img rt-cs17-bg-img--reach"
                          data-testid="world-cutscene-bg-reach"
                        />
                        <div className="rt-cs17-bg-reach__vignette" />
                      </div>
                    </>
                  )}
                </div>
              )}
              {transitionPhase === 'reduced-return' && (
                <div
                  className="rt-cs17-reduced-sub rt-cs17-reduced-sub--return"
                  data-testid="world-restricted-subtitle"
                >
                  {NULL_DATA.transitionSubtitle}
                </div>
              )}
              {transitionPhase === 'reduced-lucid' && (
                <div
                  className="rt-cs17-reduced-sub rt-cs17-reduced-sub--lucid"
                  data-testid="world-restricted-subtitle"
                >
                  {LUCID_SUBTITLE}
                </div>
              )}
              {transitionPhase === 'reduced-realname' && (
                <div
                  className="rt-cs17-reduced-sub rt-cs17-reduced-sub--name"
                  data-testid="world-restricted-realname"
                >
                  {resolvedRealName}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <AppBottomNavigation
        activeId="world"
        isGuest={isGuest}
        saveData={saveData}
        onNavigate={onNavigate}
        onUpdateRealName={onUpdateRealName}
        onToggleFullscreen={onToggleFullscreen}
        onToggleSound={onToggleSound}
        onPreviewBgmVolume={onPreviewBgmVolume}
        onCommitBgmVolume={onCommitBgmVolume}
        onPreviewSfxVolume={onPreviewSfxVolume}
        onCommitSfxVolume={onCommitSfxVolume}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
