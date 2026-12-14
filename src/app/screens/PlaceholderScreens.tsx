import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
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
  getAffectionUnlockStatus,
  getHomeIllustrationUrl,
  getNextAdventureStage,
  getPreviousStageId,
  getStageById,
  getStagesByChapter,
  getStageThumbnailUrl,
  isFullscreenSupported,
  isStageUnlocked,
  pickHomeLine,
  validateRealName,
  type AuthSession,
  type SaveData,
} from '@/services';
import type { RoutePath } from '@/app/router';

interface SharedScreenProps {
  session: AuthSession | null;
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
}

interface HomeScreenProps extends SharedScreenProps {
  onSelectStage: (stageId: string) => void;
  onSelectFeaturedCompanion: (companionId: CompanionId) => void | Promise<void>;
}

function SettingsSheet({
  open,
  saveData,
  onClose,
  onUpdateRealName,
  onToggleFullscreen,
  onRequestLogout,
}: {
  open: boolean;
  saveData: SaveData | null;
  onClose: () => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onRequestLogout: () => void;
}) {
  const { showToast } = useToast();
  const [nameDraft, setNameDraft] = useState(saveData?.profile.realName ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const canFullscreen = isFullscreenSupported();
  const fullscreenOn = saveData?.settings.fullscreen ?? true;

  const handleRealNameSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const err = validateRealName(nameDraft);
    if (err) {
      setNameError(err);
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

function AppBottomNavigation({
  activeId,
  saveData,
  onNavigate,
  onUpdateRealName,
  onToggleFullscreen,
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
  onSignOut: () => void;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  isDev?: boolean;
}) {
  const [fieldSheetOpen, setFieldSheetOpen] = useState(false);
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
    if (id === 'field') {
      setFieldSheetOpen(true);
      return;
    }
    if (id === 'menu') {
      setMenuOpen(true);
      return;
    }
    const routeMap: Record<string, RoutePath> = {
      home: '/home',
      story: '/story',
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

      <BottomSheet
        open={fieldSheetOpen}
        title="자유 전투 필드 (준비 중)"
        onClose={() => setFieldSheetOpen(false)}
      >
        <div className="rt-card-stack">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--rt-text-secondary)' }}>
            자유 전투 필드는 첫 빌드 이후 단계에서 열립니다. 지금은 1-1 전투에서 조작과 패드를 바로 확인해 볼 수 있어요.
          </p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              setFieldSheetOpen(false);
              onNavigate('/battle');
            }}
          >
            1-1 전투 셸 바로가기 (/battle)
          </Button>
          <Button variant="default" fullWidth onClick={() => setFieldSheetOpen(false)}>
            닫기
          </Button>
        </div>
      </BottomSheet>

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
            설정 (본명 변경 · 전체화면 · 로그아웃)
          </Button>
          <Button
            variant="default"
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
        onRequestLogout={() => setLogoutConfirmOpen(true)}
      />

      <ConfirmModal
        open={logoutConfirmOpen}
        title="로그아웃할까요?"
        description="현재 세션을 종료하고 로그인 화면으로 돌아갑니다."
        confirmLabel="로그아웃"
        cancelLabel="취소"
        danger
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
  onUpdateRealName,
  onToggleFullscreen,
  onSignOut,
  isDev,
}: HomeScreenProps) {
  const { showToast } = useToast();
  const joinedCompanions = saveData?.party.joined ?? [];
  const featuredCompanion: CompanionId =
    saveData?.party.featuredCompanion ?? joinedCompanions[0] ?? 'log';

  const [companion, setCompanion] = useState<CompanionId>(featuredCompanion);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [companionSheetOpen, setCompanionSheetOpen] = useState(false);
  const [missingIllust, setMissingIllust] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCompanion(featuredCompanion);
  }, [featuredCompanion]);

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
  const illustUrl = getHomeIllustrationUrl(companion);
  const isIllustMissing = Boolean(missingIllust[companion]);

  const currency = saveData?.wallet.currency ?? 0;
  const nextStage = useMemo(
    () => getNextAdventureStage(saveData?.story.clearedStages ?? []),
    [saveData?.story.clearedStages],
  );

  const selectableCompanions: CompanionId[] =
    joinedCompanions.length > 0 ? joinedCompanions : ['log'];

  const handleChooseCompanion = async (nextId: CompanionId) => {
    if (!selectableCompanions.includes(nextId)) {
      showToast(`${COMPANION_NAMES[nextId]}은(는) 아직 합류하지 않았어요.`);
      return;
    }
    setCompanion(nextId);
    setCompanionSheetOpen(false);
    await onSelectFeaturedCompanion(nextId);
    showToast(`${COMPANION_NAMES[nextId]}을(를) 대표 동료로 선택했어요.`, 'success');
  };

  return (
    <main
      className="rt-home"
      aria-label="메인홈 화면"
      style={{ '--rt-home-companion': companionColor } as CSSProperties}
    >
      {/* 풀스크린 일러스트 (필터/주사선 없음, 탭하면 다음 대사) */}
      <div
        className="rt-home__bg-tap"
        role="presentation"
        data-testid="home-illustration-tap"
        onClick={handleNextLine}
      >
        {!isIllustMissing ? (
          <img
            key={companion}
            src={illustUrl}
            alt={`${companionName} 메인홈 일러스트`}
            className="rt-home__illust"
            onError={() =>
              setMissingIllust((prev) => (prev[companion] ? prev : { ...prev, [companion]: true }))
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

      {/* 오른쪽 세로 버튼 3개: 선물 · 스토리 · 동행 */}
      <aside className="rt-home__side-actions" aria-label="동료 상호작용">
        <button
          type="button"
          className="rt-step rt-glass rt-press rt-home__side-btn"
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
          onClick={() => showToast('준비 중이에요')}
        >
          <img src={`${iconsBaseUrl}buff_charge.png`} alt="" className="rt-home__side-icon" />
          <span>스토리</span>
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
                aria-disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) {
                    onSelectStage(stage.stageId);
                  } else {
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
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
