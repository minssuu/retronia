import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import worldCharactersData from '@data/world/characters.json';
import worldNullData from '@data/world/null.json';
import type { CompanionId } from '@/shared/game-interface';
import { TEST_OPEN_COMPANIONS, type AuthSession, type SaveData } from '@/services';
import { useToast } from '@/ui/components';
import { playUiSfx, stopUiSfx } from '@/app/audio';
import { getReducedMotionPreferred } from '@/app/transitions';
import type { RoutePath } from '@/app/router';
import { AppBottomNavigation } from './PlaceholderScreens';

export type RestrictedBgmMode = 'normal' | 'fadeout' | 'silent' | 'restore';

export type RestrictedTransitionPhase =
  | 'rip'
  | 'glitch'
  | 'vr-off'
  | 'black'
  | 'subtitle'
  | 'shatter'
  | 'bloom'
  | 'reveal'
  | 'reduced-fadein'
  | 'reduced-subtitle'
  | 'reduced-reveal';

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

const DETAIL_TABS: ReadonlyArray<{ id: CharacterDetailTab; label: string }> = [
  { id: 'profile', label: '프로필' },
  { id: 'combat', label: '전투' },
  { id: 'relations', label: '관계' },
  { id: 'fragments', label: '기록 조각' },
];

export const RESTRICTED_TRANSITION_MS = {
  ripEnd: 600,
  glitchEnd: 1400,
  vrOffEnd: 2000,
  blackEnd: 2400,
  subtitleEnd: 4400,
  shatterEnd: 5000,
  bloomEnd: 6000,
  total: 6600,
  reducedSubtitleStart: 500,
  reducedRevealStart: 2200,
  reducedTotal: 2800,
} as const;

const SIREN_LOOP_INTERVAL_MS = 1480;

interface CautionTapeSpec {
  id: string;
  variant: 'text-hazard' | 'stripe-warn' | 'check-arrow' | 'check-front';
  top: string;
  angle: string;
  speed: string;
  dir: 'left' | 'right';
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
    text: 'CAUTION · RESTRICTED · BACKDOOR   ',
    layer: 'front',
  },
];

const GLITCH_SLICES: ReadonlyArray<{
  top: string;
  height: string;
  shift: string;
  delay: string;
  tone: 'red' | 'cyan' | 'white';
}> = [
  { top: '8%', height: '6px', shift: '12px', delay: '0ms', tone: 'red' },
  { top: '19%', height: '16px', shift: '-14px', delay: '40ms', tone: 'red' },
  { top: '31%', height: '4px', shift: '22px', delay: '75ms', tone: 'cyan' },
  { top: '43%', height: '10px', shift: '-18px', delay: '110ms', tone: 'red' },
  { top: '54%', height: '28px', shift: '14px', delay: '140ms', tone: 'red' },
  { top: '65%', height: '5px', shift: '-24px', delay: '175ms', tone: 'cyan' },
  { top: '76%', height: '14px', shift: '16px', delay: '210ms', tone: 'red' },
  { top: '88%', height: '7px', shift: '-12px', delay: '245ms', tone: 'white' },
];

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

function CautionTapeBand({
  spec,
  ripping = false,
}: {
  spec: CautionTapeSpec;
  ripping?: boolean;
}) {
  const repeated = spec.text.repeat(6);
  const style = {
    '--tape-top': spec.top,
    '--tape-angle': spec.angle,
    '--tape-speed': spec.speed,
  } as CSSProperties;

  if (ripping) {
    return (
      <div
        className={`rt-tape rt-tape--${spec.variant} rt-tape--rip`}
        style={style}
        aria-hidden="true"
      >
        <div className="rt-tape__half rt-tape__half--left">
          <div className={`rt-tape__track rt-tape__track--${spec.dir}`}>
            <span>{repeated}</span>
          </div>
        </div>
        <div className="rt-tape__half rt-tape__half--right">
          <div className={`rt-tape__track rt-tape__track--${spec.dir}`}>
            <span>{repeated}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rt-tape rt-tape--${spec.variant} rt-tape--${spec.layer}`}
      style={style}
      aria-hidden="true"
    >
      <div className="rt-tape__sway">
        <div className={`rt-tape__track rt-tape__track--${spec.dir}`}>
          <span>{repeated}</span>
          <span>{repeated}</span>
        </div>
      </div>
    </div>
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
  const [warnOpen, setWarnOpen] = useState(false);
  const [warnGlitching, setWarnGlitching] = useState(false);
  const [transitionPhase, setTransitionPhase] = useState<RestrictedTransitionPhase | null>(null);
  const [transitionRunId, setTransitionRunId] = useState(0);
  const [transitionReduced, setTransitionReduced] = useState(false);
  const [subtitleChars, setSubtitleChars] = useState(0);

  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const onRestrictedBgmChangeRef = useRef(onRestrictedBgmChange);
  onRestrictedBgmChangeRef.current = onRestrictedBgmChange;

  const clearTransitionTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearTransitionTimers();
      stopUiSfx('siren_loop', 80);
      stopUiSfx('low_hum', 80);
    };
  }, [clearTransitionTimers]);

  // 경고창이 떠 있는 동안: 사이렌 반복 + 2~4초마다 무작위 글리치 흔들림
  useEffect(() => {
    if (!warnOpen) {
      stopUiSfx('siren_loop', 140);
      setWarnGlitching(false);
      return;
    }

    const reduced = getReducedMotionPreferred();
    const sirenStartTimer = setTimeout(() => {
      playUiSfx('siren_loop');
    }, 260);
    const sirenInterval = setInterval(() => {
      playUiSfx('siren_loop');
    }, SIREN_LOOP_INTERVAL_MS);

    let glitchTimer: ReturnType<typeof setTimeout> | null = null;
    let glitchOffTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextGlitch = () => {
      if (reduced) return;
      const waitMs = 2000 + Math.floor(Math.random() * 2000);
      glitchTimer = setTimeout(() => {
        setWarnGlitching(true);
        glitchOffTimer = setTimeout(() => {
          setWarnGlitching(false);
          scheduleNextGlitch();
        }, 280);
      }, waitMs);
    };
    scheduleNextGlitch();

    return () => {
      clearTimeout(sirenStartTimer);
      clearInterval(sirenInterval);
      if (glitchTimer !== null) clearTimeout(glitchTimer);
      if (glitchOffTimer !== null) clearTimeout(glitchOffTimer);
      stopUiSfx('siren_loop', 140);
      setWarnGlitching(false);
    };
  }, [warnOpen]);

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

  const subtitleGraphemes = useMemo(() => Array.from(NULL_DATA.transitionSubtitle), []);

  const worldBgCssVar = `url("${resolvePublicAsset('assets/ui/world/bg.webp')}")`;
  const worldBannerCssVar = `url("${resolvePublicAsset('assets/ui/world/banner.webp')}")`;

  const handleOpenBanner = () => {
    if (transitionPhase) return;
    playUiSfx('world_card');
    setView('world-intro');
  };

  const handleSelectCharacter = (entry: WorldCharacterEntry) => {
    if (transitionPhase) return;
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
    if (transitionPhase) return;
    playUiSfx('warn_open');
    setWarnOpen(true);
  };

  const handleCancelWarning = () => {
    if (transitionPhase) return;
    stopUiSfx('siren_loop', 140);
    playUiSfx('back');
    setWarnOpen(false);
  };

  const handleEnterRestricted = () => {
    if (transitionPhase) return;
    clearTransitionTimers();
    stopUiSfx('siren_loop', 100);
    setWarnOpen(false);
    setSubtitleChars(0);

    const reducedMotion = getReducedMotionPreferred();
    setTransitionReduced(reducedMotion);
    setTransitionRunId((prev) => prev + 1);

    const pushTimer = (fn: () => void, ms: number) => {
      timersRef.current.push(setTimeout(fn, ms));
    };

    if (reducedMotion) {
      setTransitionPhase('reduced-fadein');
      onRestrictedBgmChangeRef.current?.('fadeout');

      pushTimer(() => {
        setTransitionPhase('reduced-subtitle');
        setSubtitleChars(subtitleGraphemes.length);
        onRestrictedBgmChangeRef.current?.('silent');
      }, RESTRICTED_TRANSITION_MS.reducedSubtitleStart);

      pushTimer(() => {
        setView('null');
        setTransitionPhase('reduced-reveal');
      }, RESTRICTED_TRANSITION_MS.reducedRevealStart);

      pushTimer(() => {
        setTransitionPhase(null);
      }, RESTRICTED_TRANSITION_MS.reducedTotal);
      return;
    }

    // 0.0 ~ 0.6s: 경고띠 찢김 + 비상등 가속 + 흔들림 (siren_rise + tape_rip)
    setTransitionPhase('rip');
    playUiSfx('siren_rise');
    playUiSfx('tape_rip');

    // 0.6 ~ 1.4s: 붉은 글리치·색분리·노이즈 점점 커짐 + BGM 0.8초 페이드아웃
    pushTimer(() => {
      setTransitionPhase('glitch');
      onRestrictedBgmChangeRef.current?.('fadeout');
      playUiSfx('glitch_burst');
    }, RESTRICTED_TRANSITION_MS.ripEnd);

    // 1.4 ~ 2.0s: VR 화면 꺼짐 (렌즈 휨 -> 가로 한 줄 -> 점 + 잔상) + power_down
    pushTimer(() => {
      setTransitionPhase('vr-off');
      onRestrictedBgmChangeRef.current?.('silent');
      playUiSfx('power_down');
    }, RESTRICTED_TRANSITION_MS.glitchEnd);

    // 2.0 ~ 2.4s: 검은 정적, 점 하나 남았다 소멸 (완전 암전 상태에서 미리 NULL 페이지를 마운트해 세계관 잔상 원천 차단)
    pushTimer(() => {
      setView('null');
      setTransitionPhase('black');
    }, RESTRICTED_TRANSITION_MS.vrOffEnd);

    // 2.4 ~ 4.4s: 붉은 자막 "돌아올 시간이야" 한 글자씩 지글 + low_hum
    pushTimer(() => {
      setTransitionPhase('subtitle');
      playUiSfx('low_hum');
      setSubtitleChars(1);
      if (subtitleGraphemes[0]?.trim()) {
        playUiSfx('subtitle_tick');
      }
    }, RESTRICTED_TRANSITION_MS.blackEnd);

    const stepMs = 200;
    for (let i = 1; i < subtitleGraphemes.length; i++) {
      const nextCount = i + 1;
      const char = subtitleGraphemes[i] ?? '';
      pushTimer(() => {
        setSubtitleChars(nextCount);
        if (char.trim()) {
          playUiSfx('subtitle_tick');
        }
      }, RESTRICTED_TRANSITION_MS.blackEnd + i * stepMs);
    }

    // 4.4 ~ 5.0s: 자막 글리치 조각나 흩어짐 + glitch_shatter
    pushTimer(() => {
      setTransitionPhase('shatter');
      stopUiSfx('low_hum', 120);
      playUiSfx('glitch_shatter');
    }, RESTRICTED_TRANSITION_MS.subtitleEnd);

    // 5.0 ~ 6.0s: 하얀 빛 + 충격파 고리 3겹 확산 + light_bloom
    pushTimer(() => {
      setTransitionPhase('bloom');
      playUiSfx('light_bloom');
    }, RESTRICTED_TRANSITION_MS.shatterEnd);

    // 6.0 ~ 6.6s: 하얀 화면에서 NULL 페이지가 천천히 떠오름
    pushTimer(() => {
      setTransitionPhase('reveal');
    }, RESTRICTED_TRANSITION_MS.bloomEnd);

    // 6.6s: 전환 완료
    pushTimer(() => {
      setTransitionPhase(null);
    }, RESTRICTED_TRANSITION_MS.total);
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

  const visibleSubtitle = subtitleGraphemes.slice(0, subtitleChars).join('');
  const isNullView = view === 'null';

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

      {/* ───── 4. NULL 페이지 (빈 틀) ───── */}
      {view === 'null' && (
        <div className="rt-world__stage rt-world-null" data-testid="world-null-page">
          <div className="rt-world-null__grid" aria-hidden="true" />

          <button
            type="button"
            className="rt-world-null__exit"
            data-testid="world-null-exit"
            data-sfx="none"
            onClick={handleExitNull}
          >
            ‹ EXIT
          </button>

          <div className="rt-world-null__hd">
            <div className="rt-world-null__k">{NULL_DATA.sectorLabel}</div>
            <h1 className="rt-world-null__t">{NULL_DATA.codename}</h1>
            <div className="rt-world-null__ko">{NULL_DATA.realName}</div>
          </div>

          <div className="rt-world-null__ph" data-testid="world-null-placeholder">
            {NULL_DATA.summary || NULL_DATA.placeholderText}
          </div>

          <div className="rt-world-null__redact" aria-hidden="true">
            <span style={{ width: '60%' }} />
            <span style={{ width: '82%' }} />
            <span style={{ width: '44%' }} />
          </div>

          <div className="rt-world-null__tbd">{NULL_DATA.redactedCaption}</div>
        </div>
      )}

      {/* ───── 강화된 경고창 (비상등 + 노랑·검정 경고띠 4줄 + 랜덤 글리치 + 사이렌) ───── */}
      {warnOpen && (
        <div
          className="rt-world-warn"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rt-world-warn-heading"
          data-testid="world-warn-modal"
        >
          {/* 회전하는 붉은 비상등 + 숨 쉬듯 일렁이는 붉은 가장자리 */}
          <div className="rt-warn-beacon" aria-hidden="true" data-testid="world-warn-beacon" />
          <div className="rt-warn-vignette" aria-hidden="true" />

          {/* 경고창 뒤쪽 경고띠 3줄 */}
          <div className="rt-warn-tapes rt-warn-tapes--back" aria-hidden="true">
            {CAUTION_TAPES.filter((t) => t.layer === 'back').map((spec) => (
              <CautionTapeBand key={spec.id} spec={spec} />
            ))}
          </div>

          <div
            className={`rt-world-warn__box ${warnGlitching ? 'is-glitching' : ''}`.trim()}
            data-testid="world-warn-box"
          >
            <div className="rt-world-warn__hz" aria-hidden="true" />
            <h2 id="rt-world-warn-heading" className="rt-world-warn__title">
              WARNING
            </h2>
            <div className="rt-world-warn__sub">ACCESS RESTRICTED · NULL SECTOR</div>
            <p className="rt-world-warn__body">
              이 구역에는 <b>거대한 스포일러</b>가 있습니다.
              <br />
              <b>엔딩을 보기 전</b>에는 열람을 금지합니다.
            </p>
            <div className="rt-world-warn__btns">
              <button
                type="button"
                className="rt-world-warn__btn rt-world-warn__btn--back"
                data-testid="world-warn-back"
                data-sfx="none"
                onClick={handleCancelWarning}
              >
                돌아가기
              </button>
              <button
                type="button"
                className="rt-world-warn__btn rt-world-warn__btn--go"
                data-testid="world-warn-enter"
                data-sfx="none"
                onClick={handleEnterRestricted}
              >
                들어가기
              </button>
            </div>
            <div className="rt-world-warn__hz rt-world-warn__hz--bottom" aria-hidden="true" />
          </div>

          {/* 경고창 앞쪽 가장자리를 스쳐 지나가는 경고띠 1줄 (입체감, 클릭 통과) */}
          <div className="rt-warn-tapes rt-warn-tapes--front" aria-hidden="true">
            {CAUTION_TAPES.filter((t) => t.layer === 'front').map((spec) => (
              <CautionTapeBand key={spec.id} spec={spec} />
            ))}
          </div>
        </div>
      )}

      {/* ───── 출입 금지 구역 6.6초 연속 겹침 컷씬 오버레이 ───── */}
      {transitionPhase && (
        <div
          key={transitionRunId}
          className={`rt-null-tx rt-null-tx--${transitionPhase} ${
            transitionReduced ? 'rt-null-tx--reduced' : 'rt-null-tx--full'
          }`}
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
              {/* 0.0 ~ 1.6s: 어둠 + 가속 비상등 + 흔들림 + 경고띠 찢어져 날아감 */}
              <div className="rt-cs-stage-rip" aria-hidden="true">
                <div className="rt-cs-beacon-fast" />
                <div className="rt-cs-edge-alarm" />
                <div className="rt-cs-tapes-rip">
                  {CAUTION_TAPES.map((spec) => (
                    <CautionTapeBand key={`rip-${spec.id}`} spec={spec} ripping />
                  ))}
                </div>
              </div>

              {/* 0.45 ~ 1.55s: 붉은 글리치 조각 + 색 분리 + 점증 노이즈 */}
              <div className="rt-cs-stage-glitch" aria-hidden="true">
                <div className="rt-cs-rgb-tear" />
                <div className="rt-cs-static" />
                {GLITCH_SLICES.map((bar, idx) => (
                  <div
                    key={idx}
                    className={`rt-cs-slice rt-cs-slice--${bar.tone}`}
                    style={
                      {
                        '--t': bar.top,
                        '--h': bar.height,
                        '--x': bar.shift,
                        animationDelay: bar.delay,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>

              {/* 1.35 ~ 2.4s: VR 렌즈 휨 + 가로선 -> 점 붕괴 + 잔상 정적 */}
              <div className="rt-cs-stage-vr" aria-hidden="true">
                <div className="rt-cs-vr-lens" />
                <div className="rt-cs-vr-collapse" />
                <div className="rt-cs-vr-line" />
                <div className="rt-cs-vr-afterglow" />
                <div className="rt-cs-vr-dot" />
              </div>

              {/* 2.35 ~ 5.15s: 붉은 깜빡임 + 자막 한 글자씩 지글 -> 글리치 조각 흩어짐 */}
              <div className="rt-cs-stage-sub">
                <div className="rt-cs-sub-halo" aria-hidden="true" />
                {(transitionPhase === 'subtitle' || transitionPhase === 'shatter') && (
                  <div
                    className={`rt-cs-subtitle-wrap ${
                      transitionPhase === 'shatter' ? 'is-shattering' : ''
                    }`.trim()}
                  >
                    <div
                      className="rt-cs-subtitle rt-cs-subtitle--main"
                      data-testid="world-restricted-subtitle"
                    >
                      {visibleSubtitle}
                    </div>
                    {transitionPhase === 'shatter' && (
                      <>
                        <div className="rt-cs-subtitle rt-cs-subtitle--shard1" aria-hidden="true">
                          {visibleSubtitle}
                        </div>
                        <div className="rt-cs-subtitle rt-cs-subtitle--shard2" aria-hidden="true">
                          {visibleSubtitle}
                        </div>
                        <div className="rt-cs-subtitle rt-cs-subtitle--shard3" aria-hidden="true">
                          {visibleSubtitle}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* 4.90 ~ 6.60s: 정중앙 단일 하얀 빛 폭발 + 3겹 동심원 충격파 고리 -> NULL 페이지 부상 */}
              <div className="rt-cs-stage-bloom" aria-hidden="true">
                <svg
                  className="rt-cs-bloom-svg"
                  viewBox="0 0 390 844"
                  preserveAspectRatio="xMidYMid slice"
                >
                  <defs>
                    <radialGradient id="rtCsBloomGrad" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="34%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="56%" stopColor="#ffdce0" stopOpacity="0.95" />
                      <stop offset="74%" stopColor="#ff2e40" stopOpacity="0.72" />
                      <stop offset="92%" stopColor="#800612" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <circle
                    cx="195"
                    cy="422"
                    r="560"
                    fill="url(#rtCsBloomGrad)"
                    className="rt-cs-bloom-core-svg"
                  />
                  <g className="rt-cs-ring-svg rt-cs-ring-svg--1">
                    <circle cx="195" cy="422" r="460" fill="none" stroke="#ff384c" strokeOpacity="0.45" strokeWidth="34" />
                    <circle cx="195" cy="422" r="460" fill="none" stroke="#ffffff" strokeOpacity="0.96" strokeWidth="12" />
                  </g>
                  <g className="rt-cs-ring-svg rt-cs-ring-svg--2">
                    <circle cx="195" cy="422" r="460" fill="none" stroke="#ff5266" strokeOpacity="0.35" strokeWidth="24" />
                    <circle cx="195" cy="422" r="460" fill="none" stroke="#ffeef0" strokeOpacity="0.9" strokeWidth="8" />
                  </g>
                  <g className="rt-cs-ring-svg rt-cs-ring-svg--3">
                    <circle cx="195" cy="422" r="460" fill="none" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="18" />
                    <circle cx="195" cy="422" r="460" fill="none" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="5" />
                  </g>
                </svg>
                <div className="rt-cs-bloom-scan" />
                <div className="rt-cs-whiteout" />
              </div>
            </>
          ) : (
            <>
              {(transitionPhase === 'reduced-fadein' || transitionPhase === 'reduced-reveal') && (
                <div
                  className={`rt-null-tx__reduced-veil rt-null-tx__reduced-veil--${transitionPhase}`}
                  aria-hidden="true"
                />
              )}
              {transitionPhase === 'reduced-subtitle' && (
                <div
                  className="rt-null-tx__subtitle rt-null-tx__subtitle--steady"
                  data-testid="world-restricted-subtitle"
                >
                  {visibleSubtitle}
                </div>
              )}
            </>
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
