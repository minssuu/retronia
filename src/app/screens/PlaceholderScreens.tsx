import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  BottomSheet,
  Button,
  ConfirmModal,
  CyberBackground,
  DialogBox,
  TabBar,
  type TabBarItem,
  useToast,
} from '@/ui/components';
import { COMPANION_COLORS, COMPANION_NAMES, type CompanionId } from '@/ui/tokens';
import {
  DEFAULT_BGM_VOLUME,
  DEFAULT_SFX_VOLUME,
  TEST_OPEN_COMPANIONS,
  getAffectionUnlockStatus,
  getCompanionIllustStageCards,
  getHomeIllustrationUrl,
  getNextAdventureStage,
  getPreviousStageId,
  getStageById,
  getStagesByChapter,
  getStageThumbnailUrl,
  isFullscreenSupported,
  isStageUnlocked,
  normalizeBgmVolume,
  normalizeSfxVolume,
  pickHomeLine,
  resolveSelectedHomeIllustStage,
  validateRealName,
  type AuthSession,
  type HomeIllustStage,
  type SaveData,
} from '@/services';
import { playUiSfx, resolveTabBarSfx } from '@/app/audio';
import { getReducedMotionPreferred } from '@/app/transitions';
import type { RoutePath } from '@/app/router';

interface SharedScreenProps {
  session: AuthSession | null;
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
}

interface HomeScreenProps extends SharedScreenProps {
  onSelectStage: (stageId: string) => void;
  onSelectFeaturedCompanion: (companionId: CompanionId) => void | Promise<void>;
  onSelectHomeIllust?: (companionId: CompanionId, stage: number) => void | Promise<void>;
}

function SettingsSheet({
  open,
  saveData,
  onClose,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onRequestLogout,
}: {
  open: boolean;
  saveData: SaveData | null;
  onClose: () => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onRequestLogout: () => void;
}) {
  const { showToast } = useToast();
  const [nameDraft, setNameDraft] = useState(saveData?.profile.realName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const canFullscreen = isFullscreenSupported();
  const fullscreenOn = saveData?.settings.fullscreen ?? true;
  const soundOn = saveData?.settings.sound ?? true;
  const savedVolume = normalizeBgmVolume(saveData?.settings.bgmVolume ?? DEFAULT_BGM_VOLUME);
  const savedSfxVolume = normalizeSfxVolume(saveData?.settings.sfxVolume ?? DEFAULT_SFX_VOLUME);
  const [volumeDraft, setVolumeDraft] = useState<number>(savedVolume);
  const latestDraftRef = useRef<number>(savedVolume);
  const lastCommittedRef = useRef<number>(savedVolume);
  const [sfxVolumeDraft, setSfxVolumeDraft] = useState<number>(savedSfxVolume);
  const latestSfxDraftRef = useRef<number>(savedSfxVolume);
  const lastSfxCommittedRef = useRef<number>(savedSfxVolume);

  useEffect(() => {
    setVolumeDraft(savedVolume);
    latestDraftRef.current = savedVolume;
    lastCommittedRef.current = savedVolume;
  }, [savedVolume]);

  useEffect(() => {
    setSfxVolumeDraft(savedSfxVolume);
    latestSfxDraftRef.current = savedSfxVolume;
    lastSfxCommittedRef.current = savedSfxVolume;
  }, [savedSfxVolume]);

  const handleVolumeChange = (rawValue: number) => {
    const next = normalizeBgmVolume(rawValue);
    setVolumeDraft(next);
    latestDraftRef.current = next;
    onPreviewBgmVolume?.(next);
  };

  const handleVolumeCommit = () => {
    const next = latestDraftRef.current;
    if (next === lastCommittedRef.current) return;
    lastCommittedRef.current = next;
    void onCommitBgmVolume?.(next);
  };

  const handleSfxVolumeChange = (rawValue: number) => {
    const next = normalizeSfxVolume(rawValue);
    setSfxVolumeDraft(next);
    latestSfxDraftRef.current = next;
    onPreviewSfxVolume?.(next);
  };

  const handleSfxVolumeCommit = () => {
    const next = latestSfxDraftRef.current;
    if (next === lastSfxCommittedRef.current) return;
    lastSfxCommittedRef.current = next;
    void onCommitSfxVolume?.(next);
  };

  const handleRealNameSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const err = validateRealName(nameDraft);
    if (err) {
      setNameError(err);
      playUiSfx('deny');
      return;
    }
    setNameError(null);
    await onUpdateRealName(nameDraft);
    showToast('본명이 변경되었어요.', 'success');
  };

  return (
    <BottomSheet open={open} title="설정" onClose={onClose}>
      <div className="rt-card-stack">
        <form onSubmit={handleRealNameSave} noValidate className="rt-card-stack">
          <div className="rt-field">
            <label htmlFor="settings-realname" className="rt-field__label">
              본명 변경 (완성형 한글 1~6자 · 현재: {saveData?.profile.realName ?? '미설정'})
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="settings-realname"
                type="text"
                maxLength={6}
                placeholder="한글 1~6자"
                value={nameDraft}
                className={`rt-step rt-field__input ${nameError ? 'rt-field__input--error' : ''}`.trim()}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  if (nameError) setNameError(null);
                }}
              />
              <Button type="submit" variant="primary" style={{ flex: 'none' }}>
                변경
              </Button>
            </div>
            {nameError && (
              <p className="rt-field__error" role="alert">
                {nameError}
              </p>
            )}
          </div>
        </form>

        <div className="rt-step rt-glass rt-setting-group" data-testid="settings-sound-group">
          <div className="rt-setting-group__row">
            <div>
              <strong>사운드</strong>
              <small>
                {soundOn ? '배경음악과 효과음을 재생해요.' : '모든 사운드가 음소거되었어요.'}
              </small>
            </div>
            <Button
              variant={soundOn ? 'primary' : 'default'}
              sfx="none"
              data-testid="settings-sound-toggle"
              onClick={() => void onToggleSound?.(!soundOn)}
            >
              {soundOn ? '켜짐' : '꺼짐'}
            </Button>
          </div>

          <div
            className={`rt-bgm-slider ${!soundOn ? 'rt-bgm-slider--muted' : ''}`.trim()}
            style={{ '--rt-slider-pct': `${volumeDraft}%` } as CSSProperties}
          >
            <label htmlFor="settings-bgm-volume" className="rt-bgm-slider__label">
              배경음악
            </label>
            <div className="rt-bgm-slider__control">
              <input
                id="settings-bgm-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumeDraft}
                aria-label="배경음악 음량"
                data-testid="settings-bgm-slider"
                className="rt-bgm-slider__input"
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                onPointerUp={handleVolumeCommit}
                onMouseUp={handleVolumeCommit}
                onTouchEnd={handleVolumeCommit}
                onKeyUp={handleVolumeCommit}
                onBlur={handleVolumeCommit}
              />
              <span className="rt-arcade rt-bgm-slider__value" data-testid="settings-bgm-value">
                {volumeDraft}
              </span>
            </div>
          </div>

          <div
            className={`rt-bgm-slider ${!soundOn ? 'rt-bgm-slider--muted' : ''}`.trim()}
            style={{ '--rt-slider-pct': `${sfxVolumeDraft}%` } as CSSProperties}
          >
            <label htmlFor="settings-sfx-volume" className="rt-bgm-slider__label">
              효과음
            </label>
            <div className="rt-bgm-slider__control">
              <input
                id="settings-sfx-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={sfxVolumeDraft}
                aria-label="효과음 음량"
                data-testid="settings-sfx-slider"
                className="rt-bgm-slider__input"
                onChange={(e) => handleSfxVolumeChange(Number(e.target.value))}
                onPointerUp={handleSfxVolumeCommit}
                onMouseUp={handleSfxVolumeCommit}
                onTouchEnd={handleSfxVolumeCommit}
                onKeyUp={handleSfxVolumeCommit}
                onBlur={handleSfxVolumeCommit}
              />
              <span className="rt-arcade rt-bgm-slider__value" data-testid="settings-sfx-value">
                {sfxVolumeDraft}
              </span>
            </div>
          </div>
        </div>

        <div className="rt-setting-row">
          <div>
            <strong>전체화면 (안드로이드)</strong>
            <small>
              {canFullscreen
                ? '로그인할 때 자동으로 전체화면에 들어가요.'
                : '이 기기는 전체화면 API를 지원하지 않아 PWA로 대체돼요.'}
            </small>
          </div>
          <Button
            variant={fullscreenOn ? 'primary' : 'default'}
            sfx="none"
            disabled={!canFullscreen}
            onClick={() => void onToggleFullscreen(!fullscreenOn)}
          >
            {fullscreenOn ? '켜짐' : '꺼짐'}
          </Button>
        </div>

        <Button
          variant="danger"
          fullWidth
          onClick={() => {
            onClose();
            onRequestLogout();
          }}
        >
          로그아웃
        </Button>
      </div>
    </BottomSheet>
  );
}

export function AppBottomNavigation({
  activeId,
  saveData,
  onNavigate,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  settingsOpen: controlledSettingsOpen,
  onSettingsOpenChange,
  isDev = import.meta.env.DEV,
}: {
  activeId: 'home' | 'story' | 'field' | 'wardrobe';
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  isDev?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const settingsOpen = controlledSettingsOpen ?? internalSettingsOpen;
  const setSettingsOpen = onSettingsOpenChange ?? setInternalSettingsOpen;

  const items: TabBarItem[] = [
    { id: 'home', label: '홈' },
    { id: 'story', label: '스토리' },
    { id: 'field', label: '필드' },
    { id: 'wardrobe', label: '옷장' },
    { id: 'menu', label: '메뉴' },
  ];

  const handleSelect = (id: string) => {
    const tabSfx = resolveTabBarSfx(id, activeId, !getReducedMotionPreferred());
    if (tabSfx) {
      playUiSfx(tabSfx);
    }
    if (id === 'menu') {
      setMenuOpen(true);
      return;
    }
    if (id === activeId) return;
    const routeMap: Record<string, RoutePath> = {
      home: '/home',
      story: '/story',
      field: '/field',
      wardrobe: '/wardrobe',
    };
    const next = routeMap[id];
    if (next) onNavigate(next);
  };

  return (
    <>
      <div className="rt-screen__tabbar-wrap">
        <TabBar items={items} activeId={activeId} onSelect={handleSelect} />
      </div>

      <BottomSheet open={menuOpen} title="화면 이동 및 메뉴" onClose={() => setMenuOpen(false)}>
        <div className="rt-card-stack">
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              setSettingsOpen(true);
            }}
          >
            설정 (본명 · 사운드 · 전체화면 · 로그아웃)
          </Button>
          <Button
            variant="default"
            sfx="none"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              onNavigate('/prologue');
            }}
          >
            프롤로그 다시 보기 (/prologue)
          </Button>
          <Button
            variant="default"
            sfx="none"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              onNavigate('/battle');
            }}
          >
            1-1 전투 (/battle)
          </Button>
          {isDev && (
            <Button
              variant="default"
              fullWidth
              onClick={() => {
                setMenuOpen(false);
                onNavigate('/dev/preview');
              }}
            >
              [DEV] 컴포넌트 미리보기 (/dev/preview)
            </Button>
          )}
          <Button
            variant="danger"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              setLogoutConfirmOpen(true);
            }}
          >
            로그아웃 (/login)
          </Button>
        </div>
      </BottomSheet>

      <SettingsSheet
        key={settingsOpen ? 'settings-open' : 'settings-closed'}
        open={settingsOpen}
        saveData={saveData}
        onClose={() => setSettingsOpen(false)}
        onUpdateRealName={onUpdateRealName}
        onToggleFullscreen={onToggleFullscreen}
        onToggleSound={onToggleSound}
        onPreviewBgmVolume={onPreviewBgmVolume}
        onCommitBgmVolume={onCommitBgmVolume}
        onPreviewSfxVolume={onPreviewSfxVolume}
        onCommitSfxVolume={onCommitSfxVolume}
        onRequestLogout={() => setLogoutConfirmOpen(true)}
      />

      <ConfirmModal
        open={logoutConfirmOpen}
        title="로그아웃할까요?"
        description="현재 세션을 종료하고 로그인 화면으로 돌아갑니다."
        confirmLabel="로그아웃"
        cancelLabel="취소"
        danger
        confirmSfx="none"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          onSignOut();
        }}
      />
    </>
  );
}

const ALL_COMPANIONS: CompanionId[] = ['log', 'crack', 'cache', 'tilt'];

export function HomeScreen({
  saveData,
  onNavigate,
  onSelectStage,
  onSelectFeaturedCompanion,
  onSelectHomeIllust,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  isDev,
}: HomeScreenProps) {
  const { showToast } = useToast();
  const joinedCompanions = saveData?.party.joined ?? [];
  const featuredCompanion: CompanionId =
    saveData?.party.featuredCompanion ?? joinedCompanions[0] ?? 'log';

  const [companion, setCompanion] = useState<CompanionId>(featuredCompanion);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [affectionSheetOpen, setAffectionSheetOpen] = useState(false);
  const [companionSheetOpen, setCompanionSheetOpen] = useState(false);
  const [localHomeIllust, setLocalHomeIllust] = useState<Partial<Record<CompanionId, number>>>(
    () => saveData?.homeIllust ?? {},
  );
  const [missingIllust, setMissingIllust] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCompanion(featuredCompanion);
  }, [featuredCompanion]);

  useEffect(() => {
    if (saveData?.homeIllust) {
      setLocalHomeIllust(saveData.homeIllust);
    }
  }, [saveData?.homeIllust]);

  const affectionVal = saveData?.affection[companion] ?? 0;
  const affectionStatus = useMemo(() => getAffectionUnlockStatus(affectionVal), [affectionVal]);

  const [currentLine, setCurrentLine] = useState<string>(() =>
    pickHomeLine(companion, affectionVal),
  );
  const [lineSeed, setLineSeed] = useState(0);

  useEffect(() => {
    setCurrentLine(pickHomeLine(companion, affectionVal));
    setLineSeed((prev) => prev + 1);
  }, [companion, affectionVal]);

  const handleNextLine = useCallback(() => {
    setCurrentLine((prev) => pickHomeLine(companion, affectionVal, prev));
    setLineSeed((prev) => prev + 1);
  }, [companion, affectionVal]);

  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const iconsBaseUrl = `${normalizedBase}adventure/ui/icons_v2/`;

  const companionColor = COMPANION_COLORS[companion];
  const companionName = COMPANION_NAMES[companion];
  const savedIllustStage = saveData?.homeIllust?.[companion] ?? localHomeIllust[companion];
  const activeIllustStage = useMemo(
    () => resolveSelectedHomeIllustStage(companion, affectionVal, savedIllustStage),
    [companion, affectionVal, savedIllustStage],
  );
  const illustUrl = useMemo(
    () => (activeIllustStage ? getHomeIllustrationUrl(companion, activeIllustStage) : null),
    [companion, activeIllustStage],
  );
  const isIllustMissing = !illustUrl || Boolean(missingIllust[illustUrl]);

  const illustStageCards = useMemo(
    () => getCompanionIllustStageCards(companion, affectionVal, savedIllustStage),
    [companion, affectionVal, savedIllustStage],
  );

  const currency = saveData?.wallet.currency ?? 0;
  const nextStage = useMemo(
    () => getNextAdventureStage(saveData?.story.clearedStages ?? []),
    [saveData?.story.clearedStages],
  );

  const selectableCompanions: CompanionId[] = useMemo(
    () => Array.from(new Set<CompanionId>([...TEST_OPEN_COMPANIONS, ...joinedCompanions])),
    [joinedCompanions],
  );

  const handleChooseCompanion = async (nextId: CompanionId) => {
    if (!selectableCompanions.includes(nextId)) {
      playUiSfx('deny');
      showToast(`${COMPANION_NAMES[nextId]}은(는) 아직 합류하지 않았어요.`);
      return;
    }
    playUiSfx('tap');
    setCompanion(nextId);
    setCompanionSheetOpen(false);
    await onSelectFeaturedCompanion(nextId);
    showToast(`${COMPANION_NAMES[nextId]}을(를) 대표 동료로 선택했어요.`, 'success');
  };

  const handleSelectIllustStage = async (stage: HomeIllustStage) => {
    const targetCard = illustStageCards.find((card) => card.stage === stage);
    if (!targetCard || !targetCard.selectable) {
      return;
    }
    setLocalHomeIllust((prev) => ({ ...prev, [companion]: stage }));
    await onSelectHomeIllust?.(companion, stage);
    showToast(`${stage}단계 일러스트로 설정했어요`, 'success');
  };

  return (
    <main
      className="rt-home"
      aria-label="메인홈 화면"
      style={{ '--rt-home-companion': companionColor } as CSSProperties}
    >
      {/* 풀스크린 일러스트 (아주 옅은 홀로그램 막 — 2026-12-17 인선 요청, 탭하면 다음 대사) */}
      <div
        className="rt-home__bg-tap"
        role="presentation"
        data-testid="home-illustration-tap"
        data-sfx="tap"
        onClick={handleNextLine}
      >
        {!isIllustMissing && illustUrl ? (
          <img
            key={illustUrl}
            src={illustUrl}
            alt={`${companionName} ${activeIllustStage}단계 메인홈 일러스트`}
            className="rt-home__illust"
            data-testid="home-illust-img"
            onError={() =>
              setMissingIllust((prev) => (prev[illustUrl] ? prev : { ...prev, [illustUrl]: true }))
            }
          />
        ) : (
          <div className="rt-home__illust-placeholder" data-testid="home-illust-placeholder">
            <span>
              {companionName} 메인홈 일러스트
              <br />
              (준비 중)
            </span>
          </div>
        )}
        <div className="rt-home__holo" aria-hidden="true" data-testid="home-holo" />
        <div className="rt-home__scrim" aria-hidden="true" />
      </div>

      {/* 상단 HUD: 왼쪽 동료 호감도 + 오른쪽 재화/설정 */}
      <header className="rt-home__topbar">
        <div className="rt-step rt-glass rt-home__aff-card" data-testid="home-affection-hud">
          <div className="rt-home__aff-head">
            <span className="rt-arcade rt-home__npc-tag">NPC</span>
            <strong className="rt-home__npc-name">{companionName}</strong>
            <span className="rt-arcade rt-home__aff-num" data-testid="home-affection-value">
              ♥ {affectionStatus.value}/100
            </span>
          </div>
          <div
            className="rt-home__aff-blocks"
            role="progressbar"
            aria-label={`${companionName} 호감도`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={affectionStatus.value}
          >
            {Array.from({ length: 20 }, (_, i) => {
              const filled = i < affectionStatus.filledBlocks;
              const partial = i === affectionStatus.filledBlocks && affectionStatus.hasPartialBlock;
              return (
                <span
                  key={`aff-${i}`}
                  className={`rt-home__aff-block ${filled ? 'rt-home__aff-block--filled' : partial ? 'rt-home__aff-block--partial' : ''}`.trim()}
                />
              );
            })}
          </div>
          <span className="rt-home__aff-next" data-testid="home-affection-next">
            {affectionStatus.statusText}
          </span>
        </div>

        <div className="rt-home__top-actions">
          <span className="rt-step rt-glass rt-arcade rt-home__coin" data-testid="home-currency">
            ◆ {currency.toLocaleString('en-US')}
          </span>
          <button
            type="button"
            className="rt-step rt-glass rt-press rt-home__gear"
            aria-label="설정 열기"
            onClick={() => setSettingsOpen(true)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path
                d="M6 0h2v2h2v2h2v2h2v2h-2v2h-2v2H8v2H6v-2H4v-2H2V8H0V6h2V4h2V2h2zm0 5v4h2V5z"
                fill="#3DF2FF"
              />
            </svg>
          </button>
        </div>
      </header>

      {/* 오른쪽 세로 버튼 3개: 선물 · 호감도 · 동행 */}
      <aside className="rt-home__side-actions" aria-label="동료 상호작용">
        <button
          type="button"
          className="rt-step rt-glass rt-press rt-home__side-btn"
          data-sfx="deny"
          style={{ '--rt-side-color': '#FF3DA8' } as CSSProperties}
          onClick={() => showToast('준비 중이에요')}
        >
          <img src={`${iconsBaseUrl}buff_attack.png`} alt="" className="rt-home__side-icon" />
          <span>선물</span>
        </button>
        <button
          type="button"
          className="rt-step rt-glass rt-press rt-home__side-btn"
          style={{ '--rt-side-color': '#F2C14E' } as CSSProperties}
          data-testid="home-affection-btn"
          onClick={() => setAffectionSheetOpen(true)}
        >
          <img src={`${iconsBaseUrl}buff_charge.png`} alt="" className="rt-home__side-icon" />
          <span>호감도</span>
        </button>
        <button
          type="button"
          className="rt-step rt-glass rt-press rt-home__side-btn"
          style={{ '--rt-side-color': '#3DF2FF' } as CSSProperties}
          onClick={() => setCompanionSheetOpen(true)}
        >
          <img src={`${iconsBaseUrl}buff_speed.png`} alt="" className="rt-home__side-icon" />
          <span>동행</span>
        </button>
      </aside>

      {/* 하단 대사창 + 모험 계속 버튼 */}
      <div className="rt-home__bottom-stack">
        <DialogBox
          key={`${companion}-${lineSeed}`}
          speakerName={companionName}
          speakerColor={companionColor}
          metaLabel={`CH.01 · ${companion.toUpperCase()}`}
          text={currentLine}
          onNext={handleNextLine}
        />

        <div className="rt-home__adventure-drop">
          <button
            type="button"
            className="rt-step rt-press rt-home__adventure-btn"
            data-testid="home-adventure-btn"
            data-sfx="none"
            onClick={() => onSelectStage(nextStage.stageId)}
          >
            <span className="rt-arcade rt-home__adventure-play" aria-hidden="true">
              ▶
            </span>
            <span className="rt-home__adventure-copy">
              <strong>모험 계속</strong>
              <small>
                {nextStage.title} · {companionName} 동행
              </small>
            </span>
            <span className="rt-arcade rt-home__adventure-tag" aria-hidden="true">
              PRESS
              <br />
              START
            </span>
          </button>
        </div>
      </div>

      <BottomSheet
        open={affectionSheetOpen}
        title={`${companionName} 호감도`}
        onClose={() => setAffectionSheetOpen(false)}
      >
        {affectionSheetOpen && (
          <div className="rt-card-stack" data-testid="home-affection-sheet">
            <div
              className="rt-step rt-glass rt-home__aff-card rt-aff-sheet__summary"
              style={{ '--rt-home-companion': companionColor } as CSSProperties}
            >
              <div className="rt-home__aff-head">
                <span className="rt-arcade rt-home__npc-tag">LV.{affectionStatus.currentStage}</span>
                <strong className="rt-home__npc-name">{companionName}</strong>
                <span className="rt-arcade rt-home__aff-num" data-testid="affection-sheet-value">
                  ♥ {affectionStatus.value}/100
                </span>
              </div>
              <div className="rt-home__aff-blocks" aria-hidden="true">
                {Array.from({ length: 20 }, (_, i) => {
                  const filled = i < affectionStatus.filledBlocks;
                  const partial =
                    i === affectionStatus.filledBlocks && affectionStatus.hasPartialBlock;
                  return (
                    <span
                      key={`sheet-aff-${i}`}
                      className={`rt-home__aff-block ${filled ? 'rt-home__aff-block--filled' : partial ? 'rt-home__aff-block--partial' : ''}`.trim()}
                    />
                  );
                })}
              </div>
              <span className="rt-home__aff-next" data-testid="affection-sheet-status">
                {affectionStatus.statusText}
              </span>
            </div>

            <div className="rt-companion-grid">
              {illustStageCards.map((card) => {
                const stateLabel = !card.hasArt
                  ? '준비 중'
                  : !card.unlocked
                    ? `♥ ${card.requiredAffection} 필요`
                    : card.selected
                      ? '메인홈 적용 중'
                      : '터치하여 설정';
                return (
                  <button
                    key={card.stage}
                    type="button"
                    disabled={!card.selectable}
                    data-testid={`affection-stage-card-${card.stage}`}
                    data-stage-state={
                      !card.hasArt ? 'wip' : !card.unlocked ? 'locked' : card.selected ? 'active' : 'unlocked'
                    }
                    className={`rt-step rt-glass rt-press rt-companion-card rt-aff-stage-card ${
                      card.selected ? 'rt-companion-card--active' : ''
                    } ${!card.selectable ? 'rt-companion-card--locked' : ''}`.trim()}
                    style={{ '--rt-chip-color': companionColor } as CSSProperties}
                    onClick={() => void handleSelectIllustStage(card.stage)}
                  >
                    <span className="rt-step rt-aff-stage__thumb">
                      {card.hasArt && card.url ? (
                        <>
                          <img
                            src={card.url}
                            alt={`${companionName} ${card.stage}단계 일러스트`}
                            className={`rt-aff-stage__img ${!card.unlocked ? 'rt-aff-stage__img--locked' : ''}`.trim()}
                          />
                          {!card.unlocked && (
                            <span className="rt-aff-stage__lock-veil" aria-hidden="true">
                              <svg width="18" height="20" viewBox="0 0 16 18">
                                <path
                                  d="M5 7V5a3 3 0 0 1 6 0v2h2a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h2zm2 0h2V5a1 1 0 0 0-2 0v2zm0 4v3h2v-3H7z"
                                  fill="currentColor"
                                />
                              </svg>
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="rt-aff-stage__wip">준비 중</span>
                      )}
                    </span>
                    <span className="rt-companion-card__head">
                      <span className="rt-companion-card__dot" aria-hidden="true" />
                      <strong>{card.stage}단계</strong>
                      {card.selected && <span className="rt-arcade rt-companion-card__badge">ON</span>}
                    </span>
                    <span className="rt-companion-card__meta">{stateLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </BottomSheet>

      <BottomSheet
        open={companionSheetOpen}
        title="대표 동료 선택"
        onClose={() => setCompanionSheetOpen(false)}
      >
        <div className="rt-card-stack">
          <p style={{ margin: 0, fontSize: 13, color: 'var(--rt-text-secondary)' }}>
            합류한 동료 중 메인홈과 모험에 동행할 대표 동료를 고르세요.
          </p>
          <div className="rt-companion-grid">
            {ALL_COMPANIONS.map((id) => {
              const joined = selectableCompanions.includes(id);
              const active = companion === id;
              const aff = saveData?.affection[id] ?? 0;
              return (
                <button
                  key={id}
                  type="button"
                  data-sfx="none"
                  className={`rt-step rt-glass rt-press rt-companion-card ${active ? 'rt-companion-card--active' : ''} ${!joined ? 'rt-companion-card--locked' : ''}`.trim()}
                  style={{ '--rt-chip-color': COMPANION_COLORS[id] } as CSSProperties}
                  onClick={() => void handleChooseCompanion(id)}
                >
                  <span className="rt-companion-card__head">
                    <span className="rt-companion-card__dot" aria-hidden="true" />
                    <strong>{COMPANION_NAMES[id]}</strong>
                    {active && <span className="rt-arcade rt-companion-card__badge">ON</span>}
                  </span>
                  <span className="rt-companion-card__meta">
                    {joined ? `호감도 ♥ ${aff}/100` : '미합류'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </BottomSheet>

      <AppBottomNavigation
        activeId="home"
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
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
        isDev={isDev}
      />
    </main>
  );
}

interface StoryMapScreenProps extends SharedScreenProps {
  onSelectStage: (stageId: string) => void;
}

export function StoryMapScreen({
  saveData,
  onNavigate,
  onSelectStage,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  isDev,
}: StoryMapScreenProps) {
  const { showToast } = useToast();
  const stages = getStagesByChapter(1);
  const clearedList = saveData?.story.clearedStages ?? [];
  const clearedSet = new Set(clearedList);
  const clearedInChapter1 = stages.filter((stage) => clearedSet.has(stage.stageId)).length;

  return (
    <main className="rt-screen" aria-label="스토리 맵 화면">
      <CyberBackground />
      <header className="rt-screen__topbar">
        <span className="rt-step rt-badge rt-arcade">ZONE 01 · LOG</span>
        <span
          className="rt-step rt-badge rt-badge--muted rt-arcade"
          data-testid="story-progress-badge"
        >
          CLEAR {clearedInChapter1}/{stages.length}
        </span>
      </header>

      <div className="rt-screen__scroll">
        <div className="rt-stage-list" role="list" aria-label="1구역 스테이지 목록">
          {stages.map((stage) => {
            const isUnlocked = isStageUnlocked(stage.stageId, clearedList);
            const isCleared = clearedSet.has(stage.stageId);
            const thumbUrl = getStageThumbnailUrl(stage.background);
            const prevStageId = getPreviousStageId(stage.stageId);
            const prevStage = prevStageId ? getStageById(prevStageId) : null;
            const state = isCleared ? 'cleared' : isUnlocked ? 'open' : 'locked';

            return (
              <button
                key={stage.stageId}
                type="button"
                role="listitem"
                className={`rt-step rt-glass rt-press rt-stage-card rt-stage-card--${state}`}
                data-stage-id={stage.stageId}
                data-stage-state={state}
                data-sfx="none"
                aria-disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) {
                    onSelectStage(stage.stageId);
                  } else {
                    playUiSfx('deny');
                    const reqLabel = prevStage ? prevStage.shortLabel : '1-1';
                    showToast(`${reqLabel} 스테이지를 먼저 클리어해야 열려요.`);
                  }
                }}
              >
                <div className="rt-step rt-stage-card__thumb">
                  {thumbUrl && (
                    <img
                      src={thumbUrl}
                      alt={stage.title}
                      className="rt-stage-card__img"
                      loading="lazy"
                    />
                  )}
                  <span className="rt-arcade rt-stage-card__code">{stage.shortLabel}</span>
                  {!isUnlocked && (
                    <span className="rt-stage-card__lock-veil" aria-hidden="true">
                      🔒
                    </span>
                  )}
                </div>

                <div className="rt-stage-card__body">
                  <div className="rt-stage-card__head">
                    <strong className="rt-stage-card__title">{stage.title}</strong>
                    <span
                      className={`rt-step rt-stage-card__status rt-stage-card__status--${state}`}
                      aria-label={isCleared ? '클리어' : isUnlocked ? '진입 가능' : '잠김'}
                    >
                      {isCleared ? '✓' : isUnlocked ? '출격' : '🔒'}
                    </span>
                  </div>
                  <p className="rt-stage-card__meta rt-arcade">
                    {isUnlocked
                      ? `COIN +${stage.rewards.currency} · AP +${stage.rewards.ap}`
                      : `${prevStage ? prevStage.shortLabel : '1-1'} CLEAR REQUIRED`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <AppBottomNavigation
        activeId="story"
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
