import { useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  BottomSheet,
  Button,
  ConfirmModal,
  DialogBox,
  TabBar,
  type TabBarItem,
  useToast,
  WindowPresence,
} from '@/ui/components';
import { COMPANION_COLORS, COMPANION_NAMES, type CompanionId } from '@/ui/tokens';
import {
  DEFAULT_BGM_VOLUME,
  DEFAULT_SFX_VOLUME,
  RING_ITEM_ID,
  TEST_OPEN_COMPANIONS,
  checkRingGiveStatus,
  getAffectionUnlockStatus,
  getCompanionIllustStageCards,
  getDailyGiftRemaining,
  getHomeIllustrationUrl,
  getNextAdventureStage,
  getWeddingIllustrationUrl,
  isCompanionMarried,
  isFullscreenSupported,
  normalizeBgmVolume,
  normalizeSfxVolume,
  pickHomeLine,
  resolveSelectedHomeIllustStage,
  validateRealName,
  type AuthSession,
  type GiveGiftOutcome,
  type HomeIllustSelection,
  type HomeIllustStage,
  type SaveData,
} from '@/services';
import { playUiSfx, resolveTabBarSfx } from '@/app/audio';
import { getReducedMotionPreferred } from '@/app/transitions';
import { usePcBattleMode } from '@/app/pcBattleMode';
import { AppearancePicker } from '@/app/AppearancePicker';
import { HomeSideTabs } from '@/app/HomeSideTabs';
import { SelectAppearanceContext } from '@/app/lucidAppearance';
import type { RoutePath } from '@/app/router';
import {
  HomeGiftNotebookModal,
  HomeGiftReactionOverlay,
  HomeGiftSheet,
  buildActiveGiftReaction,
  type ActiveGiftReaction,
} from './HomeGiftOverlay';

import { HomeWeddingCutscene, type WeddingBgmPhase } from '@/app/wedding';

interface SharedScreenProps {
  session: AuthSession | null;
  isGuest?: boolean;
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
  onSelectHomeIllust?: (
    companionId: CompanionId,
    stage: HomeIllustSelection,
  ) => void | Promise<void>;
  onGiveGift?: (
    companionId: CompanionId,
    giftId: string,
  ) => GiveGiftOutcome | Promise<GiveGiftOutcome>;
  /** 웨딩 컷씬 진행에 맞춘 배경음악 전환 */
  onWeddingBgmPhase?: (phase: WeddingBgmPhase) => void;
}

function SettingsSheet({
  open,
  isGuest = false,
  isDev = false,
  saveData,
  onClose,
  onNavigate,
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
  isGuest?: boolean;
  isDev?: boolean;
  saveData: SaveData | null;
  onClose: () => void;
  onNavigate: (route: RoutePath) => void;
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
  const { isPcEnv, pcBattlePref, setPcBattlePref } = usePcBattleMode();
  const selectAppearance = useContext(SelectAppearanceContext);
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
      <div className="rt-settings-stack">
        {isGuest && (
          <div className="rt-step rt-settings-guest-banner" role="status" data-testid="settings-guest-banner">
            <span className="rt-settings-guest-banner__dot" aria-hidden="true" />
            <span>게스트 플레이 중 · 저장 안 됨</span>
          </div>
        )}

        <form onSubmit={handleRealNameSave} noValidate className="rt-settings-form">
          <div className="rt-field">
            <label htmlFor="settings-realname" className="rt-field__label">
              본명 변경 (한글 1~6자)
            </label>
            <div className="rt-settings-name-row">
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
              <Button type="submit" variant="primary" className="rt-settings-toggle-btn">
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

        <div className="rt-field" data-testid="settings-appearance">
          <span className="rt-field__label">루시드 외형</span>
          <AppearancePicker
            compact
            value={saveData?.wardrobe?.appearanceId}
            onChange={(id) => {
              void selectAppearance(id);
              showToast('루시드 외형을 바꿨어요.', 'success');
            }}
          />
        </div>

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

        <div className="rt-step rt-glass rt-setting-row" data-testid="settings-fullscreen-row">
          <div>
            <strong>전체화면 (안드로이드)</strong>
            <small>
              {canFullscreen
                ? '다음 로그인 때도 자동으로 전체화면으로 설정됩니다.'
                : '이 기기에서는 전체화면을 지원하지 않습니다.'}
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

        {isPcEnv && (
          <div className="rt-step rt-glass rt-setting-row" data-testid="settings-pc-battle-row">
            <div>
              <strong>PC 전용 전투 화면</strong>
              <small>전투 화면을 창 전체 크기로 넓힙니다.</small>
            </div>
            <Button
              variant={pcBattlePref ? 'primary' : 'default'}
              data-testid="settings-pc-battle-toggle"
              onClick={() => setPcBattlePref(!pcBattlePref)}
            >
              {pcBattlePref ? '켜짐' : '꺼짐'}
            </Button>
          </div>
        )}

        <div className="rt-settings-actions">
          <Button
            variant="default"
            sfx="none"
            fullWidth
            data-testid="settings-prologue-btn"
            onClick={() => {
              onClose();
              onNavigate('/prologue');
            }}
          >
            프롤로그 다시 보기
          </Button>

          <Button
            variant="danger"
            fullWidth
            data-testid="settings-logout-btn"
            onClick={() => {
              onClose();
              onRequestLogout();
            }}
          >
            {isGuest ? '게스트 종료' : '로그아웃'}
          </Button>

          {isDev && (
            <Button
              variant="ghost"
              fullWidth
              data-testid="settings-dev-preview-btn"
              onClick={() => {
                onClose();
                onNavigate('/dev/preview');
              }}
            >
              [DEV] 컴포넌트 미리보기
            </Button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}

export function AppBottomNavigation({
  activeId,
  onReselect,
  isGuest = false,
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
  activeId: 'home' | 'world' | 'field' | 'shop' | 'upgrade';
  /** 지금 있는 탭을 다시 눌렀을 때 */
  onReselect?: () => void;
  isGuest?: boolean;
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
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const settingsOpen = controlledSettingsOpen ?? internalSettingsOpen;
  const setSettingsOpen = onSettingsOpenChange ?? setInternalSettingsOpen;

  const items: TabBarItem[] = [
    { id: 'home', label: '홈' },
    { id: 'world', label: '세계관' },
    { id: 'field', label: '필드' },
    { id: 'shop', label: '상점' },
    { id: 'upgrade', label: '강화' },
  ];

  const handleSelect = (id: string) => {
    const tabSfx = resolveTabBarSfx(id, activeId, !getReducedMotionPreferred());
    if (tabSfx) {
      playUiSfx(tabSfx);
    }
    if (id === activeId) {
      onReselect?.();
      return;
    }
    const routeMap: Record<string, RoutePath> = {
      home: '/home',
      world: '/world',
      field: '/field',
      shop: '/shop',
      upgrade: '/upgrade',
    };
    const next = routeMap[id];
    if (next) onNavigate(next);
  };

  return (
    <>
      <div className="rt-screen__tabbar-wrap">
        <TabBar items={items} activeId={activeId} onSelect={handleSelect} />
      </div>

      <SettingsSheet
        key={settingsOpen ? 'settings-open' : 'settings-closed'}
        open={settingsOpen}
        isGuest={isGuest}
        isDev={isDev}
        saveData={saveData}
        onClose={() => setSettingsOpen(false)}
        onNavigate={onNavigate}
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
        title={isGuest ? '게스트 플레이를 종료할까요?' : '로그아웃할까요?'}
        description={
          isGuest
            ? '게스트 진행 데이터는 저장되지 않고 로그인 화면으로 돌아갑니다.'
            : '현재 세션을 종료하고 로그인 화면으로 돌아갑니다.'
        }
        confirmLabel={isGuest ? '게스트 종료' : '로그아웃'}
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
  isGuest = false,
  saveData,
  onNavigate,
  onSelectStage,
  onSelectFeaturedCompanion,
  onSelectHomeIllust,
  onGiveGift,
  onWeddingBgmPhase,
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
  const [giftSheetOpen, setGiftSheetOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [weddingScene, setWeddingScene] = useState<{ companionId: CompanionId; replay: boolean } | null>(
    null,
  );
  const [activeGiftReaction, setActiveGiftReaction] = useState<ActiveGiftReaction | null>(null);
  const giftRxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preserveReactionLineRef = useRef(false);
  const lastCompanionRef = useRef<CompanionId>(companion);
  const [localHomeIllust, setLocalHomeIllust] = useState<
    Partial<Record<CompanionId, HomeIllustSelection>>
  >(() => saveData?.homeIllust ?? {});
  const [missingIllust, setMissingIllust] = useState<Record<string, boolean>>({});

  useEffect(() => {
    return () => {
      if (giftRxTimerRef.current) clearTimeout(giftRxTimerRef.current);
    };
  }, []);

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
    const companionChanged = lastCompanionRef.current !== companion;
    lastCompanionRef.current = companion;
    if (!companionChanged && preserveReactionLineRef.current) {
      preserveReactionLineRef.current = false;
      return;
    }
    setCurrentLine(pickHomeLine(companion, affectionVal));
    setLineSeed((prev) => prev + 1);
  }, [companion, affectionVal]);

  const handleNextLine = useCallback(() => {
    setCurrentLine((prev) => pickHomeLine(companion, affectionVal, prev));
    setLineSeed((prev) => prev + 1);
  }, [companion, affectionVal]);

  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

  const companionColor = COMPANION_COLORS[companion];
  const companionName = COMPANION_NAMES[companion];
  const isMarried = isCompanionMarried(saveData?.marriage, companion);
  const savedIllustStage = saveData?.homeIllust?.[companion] ?? localHomeIllust[companion];
  const activeIllustStage = useMemo(
    () => resolveSelectedHomeIllustStage(companion, affectionVal, savedIllustStage, undefined, isMarried),
    [companion, affectionVal, savedIllustStage, isMarried],
  );
  const illustUrl = useMemo(
    () => (activeIllustStage ? getHomeIllustrationUrl(companion, activeIllustStage) : null),
    [companion, activeIllustStage],
  );
  const weddingIllustUrl = useMemo(() => getWeddingIllustrationUrl(companion), [companion]);
  const isIllustMissing = !illustUrl || Boolean(missingIllust[illustUrl]);
  const isWeddingArtMissing = Boolean(missingIllust[weddingIllustUrl]);

  const illustStageCards = useMemo(
    () => getCompanionIllustStageCards(companion, affectionVal, savedIllustStage, undefined, undefined, isMarried),
    [companion, affectionVal, savedIllustStage, isMarried],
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

  const handleSelectIllustStage = async (stage: HomeIllustStage | 'wedding') => {
    if (stage === 'wedding') {
      if (!isMarried) return;
      await handleSetWeddingHome(companion);
      return;
    }
    const targetCard = illustStageCards.find((card) => card.stage === stage);
    if (!targetCard || !targetCard.selectable) {
      return;
    }
    setLocalHomeIllust((prev) => ({ ...prev, [companion]: stage }));
    await onSelectHomeIllust?.(companion, stage);
    showToast(`${stage}단계 일러스트로 설정했어요`, 'success');
  };

  /** 기념 카드가 나오는 순간 결혼을 저장한다. 그 전에 끄면 반지는 그대로 남는다 */
  const handleUnlockWedding = async (marriedCompId: CompanionId): Promise<boolean> => {
    if (!onGiveGift) return false;
    preserveReactionLineRef.current = true;
    try {
      const outcome = await onGiveGift(marriedCompId, RING_ITEM_ID);
      if (outcome.ok && outcome.married) return true;
    } catch {
      // 아래에서 같은 안내로 처리
    } finally {
      preserveReactionLineRef.current = false;
    }
    showToast('결혼을 저장하지 못했어요. 반지는 그대로 있어요.');
    return false;
  };

  const handleSetWeddingHome = async (marriedCompId: CompanionId) => {
    setLocalHomeIllust((prev) => ({ ...prev, [marriedCompId]: 'wedding' }));
    await onSelectHomeIllust?.(marriedCompId, 'wedding');
    showToast('웨딩 일러스트로 설정했어요', 'success');
  };

  const handleCloseWedding = () => {
    setWeddingScene(null);
    onWeddingBgmPhase?.('off');
  };

  const handleGiveGiftToCompanion = async (giftId: string) => {
    if (!onGiveGift) return;
    if (giftId === RING_ITEM_ID) {
      const ringStatus = checkRingGiveStatus(saveData, companion);
      if (ringStatus === 'already_married') {
        playUiSfx('deny');
        showToast('이미 결혼한 동료예요.');
        return;
      }
      if (ringStatus === 'ready') {
        setGiftSheetOpen(false);
        playUiSfx('tap');
        setWeddingScene({ companionId: companion, replay: false });
        return;
      }
    }

    preserveReactionLineRef.current = true;
    const outcome = await onGiveGift(companion, giftId);
    if (!outcome.ok) {
      preserveReactionLineRef.current = false;
      playUiSfx('deny');
      return;
    }
    if (outcome.affectionAfter === outcome.affectionBefore) {
      preserveReactionLineRef.current = false;
    }
    setGiftSheetOpen(false);
    setCurrentLine(outcome.line);
    setLineSeed((prev) => prev + 1);

    if (outcome.refused) {
      playUiSfx('deny');
      return;
    }

    if (outcome.limited) {
      playUiSfx('tap');
    } else if (!outcome.married && outcome.tier === 'dislike') {
      playUiSfx('deny');
    } else {
      playUiSfx('reward');
    }

    if (giftRxTimerRef.current) clearTimeout(giftRxTimerRef.current);
    setActiveGiftReaction(buildActiveGiftReaction(outcome));
    giftRxTimerRef.current = setTimeout(() => {
      setActiveGiftReaction(null);
      giftRxTimerRef.current = null;
    }, 2400);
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
              {activeIllustStage === 'wedding'
                ? `${companionName} 웨딩 일러스트`
                : `${companionName} 메인홈 일러스트`}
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
            {activeGiftReaction && !activeGiftReaction.limited && activeGiftReaction.delta !== 0 ? (
              <span
                className={`rt-arcade rt-home__aff-mood ${
                  activeGiftReaction.delta > 0 ? 'is-up' : 'is-down'
                }`}
                data-testid="home-gift-affection-mood"
              >
                {activeGiftReaction.delta > 0 ? '♥ UP' : '♥ DOWN'}
              </span>
            ) : (
              <span className="rt-arcade rt-home__aff-num" data-testid="home-affection-value">
                ♥ {affectionStatus.value}/100
              </span>
            )}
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

      {/* 오른쪽 사이드 탭: 선물 · 호감도 · 동행 */}
      <HomeSideTabs
        companion={companion}
        affection={affectionStatus.value}
        giftsRemaining={getDailyGiftRemaining(saveData?.giftLog, companion)}
        assetBaseUrl={normalizedBase}
        onOpenGift={() => setGiftSheetOpen(true)}
        onOpenAffection={() => setAffectionSheetOpen(true)}
        onOpenCompanion={() => setCompanionSheetOpen(true)}
      />

      {/* 선물 반응 연출 오버레이 (비행 아이콘 + 하트/금 간 하트 + 첫 기록 토스트) */}
      <HomeGiftReactionOverlay reaction={activeGiftReaction} />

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

              {isMarried && (
                <button
                  type="button"
                  data-testid="affection-stage-card-wedding"
                  data-stage-state={activeIllustStage === 'wedding' ? 'active' : 'unlocked'}
                  className={`rt-step rt-glass rt-press rt-companion-card rt-aff-stage-card rt-aff-stage-card--wedding ${
                    activeIllustStage === 'wedding' ? 'rt-companion-card--active' : ''
                  }`.trim()}
                  style={{ '--rt-chip-color': '#FFD23F' } as CSSProperties}
                  onClick={() => void handleSelectIllustStage('wedding')}
                >
                  <span className="rt-step rt-aff-stage__thumb">
                    {!isWeddingArtMissing ? (
                      <img
                        src={weddingIllustUrl}
                        alt={`${companionName} 웨딩 일러스트`}
                        className="rt-aff-stage__img"
                        onError={() =>
                          setMissingIllust((prev) =>
                            prev[weddingIllustUrl] ? prev : { ...prev, [weddingIllustUrl]: true },
                          )
                        }
                      />
                    ) : (
                      <span className="rt-aff-stage__wip" data-testid="wedding-illust-wip">
                        준비 중
                      </span>
                    )}
                  </span>
                  <span className="rt-companion-card__head">
                    <span className="rt-companion-card__dot" aria-hidden="true" />
                    <strong>웨딩</strong>
                    {activeIllustStage === 'wedding' ? (
                      <span className="rt-arcade rt-companion-card__badge">ON</span>
                    ) : (
                      <span className="rt-arcade rt-companion-card__badge rt-companion-card__badge--gold">
                        ♥
                      </span>
                    )}
                  </span>
                  <span className="rt-companion-card__meta">
                    {activeIllustStage === 'wedding'
                      ? '메인홈 적용 중'
                      : isWeddingArtMissing
                        ? '해금됨 · 준비 중'
                        : '터치하여 설정'}
                  </span>
                </button>
              )}
            </div>
            {isMarried && (
              <button
                type="button"
                className="rt-step rt-glass rt-press rt-aff-replay"
                data-testid="wedding-replay-btn"
                onClick={() => {
                  setAffectionSheetOpen(false);
                  setWeddingScene({ companionId: companion, replay: true });
                }}
              >
                웨딩 장면 다시 보기
              </button>
            )}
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

      <WindowPresence open={giftSheetOpen}>
        <HomeGiftSheet
          open={giftSheetOpen}
          companionId={companion}
          saveData={saveData}
          onClose={() => setGiftSheetOpen(false)}
          onOpenNotebook={() => {
            setGiftSheetOpen(false);
            setNotebookOpen(true);
          }}
          onGoToShop={() => onNavigate('/shop')}
          onGiveGift={handleGiveGiftToCompanion}
        />
      </WindowPresence>

      <WindowPresence open={notebookOpen}>
        <HomeGiftNotebookModal
          open={notebookOpen}
          initialCompanionId={companion}
          unlockedCompanions={selectableCompanions}
          saveData={saveData}
          onClose={() => setNotebookOpen(false)}
        />
      </WindowPresence>

      <WindowPresence open={weddingScene !== null} exitMs={620}>
        <HomeWeddingCutscene
          companionId={weddingScene?.companionId ?? null}
          marriedAt={weddingScene ? saveData?.marriage?.[weddingScene.companionId]?.at : null}
          replay={weddingScene?.replay}
          onUnlock={weddingScene?.replay ? undefined : handleUnlockWedding}
          onSetHome={handleSetWeddingHome}
          onClose={handleCloseWedding}
          onBgmPhase={onWeddingBgmPhase}
        />
      </WindowPresence>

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
        isGuest={isGuest}
        settingsOpen={settingsOpen}
        onSettingsOpenChange={setSettingsOpen}
        isDev={isDev}
      />
    </main>
  );
}
