import { useState, type FormEvent } from 'react';
import {
  BottomSheet,
  Button,
  ConfirmModal,
  DialogBox,
  GlassPanel,
  TabBar,
  type TabBarItem,
  useToast,
} from '@/ui/components';
import { COMPANION_COLORS, COMPANION_NAMES, type CompanionId } from '@/ui/tokens';
import {
  getPreviousStageId,
  getStageById,
  getStagesByChapter,
  getStageThumbnailUrl,
  isFullscreenSupported,
  isStageUnlocked,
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

const TAB_ICONS = {
  home: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11l8-7 8 7v9h-5v-6h-6v6H4z" />
    </svg>
  ),
  story: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14" />
    </svg>
  ),
  field: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  ),
  wardrobe: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4a2 2 0 0 1 2 2c0 1.2-2 2-2 2l7 4.5V19H5v-6.5L12 8" />
    </svg>
  ),
  menu: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <path d="M5 7h14M5 12h14M5 17h14" />
    </svg>
  ),
};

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
                className={`rt-field__input ${nameError ? 'rt-field__input--error' : ''}`.trim()}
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
    { id: 'home', label: '홈', icon: TAB_ICONS.home },
    { id: 'story', label: '스토리', icon: TAB_ICONS.story },
    { id: 'field', label: '필드', icon: TAB_ICONS.field },
    { id: 'wardrobe', label: '옷장', icon: TAB_ICONS.wardrobe },
    { id: 'menu', label: '메뉴', icon: TAB_ICONS.menu },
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

export function HomeScreen({
  session,
  saveData,
  onNavigate,
  onUpdateRealName,
  onToggleFullscreen,
  onSignOut,
  isDev,
}: SharedScreenProps) {
  const [companion, setCompanion] = useState<CompanionId>(
    saveData?.party.featuredCompanion ?? 'log',
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const companions: CompanionId[] = ['log', 'crack', 'cache', 'tilt'];
  const currency = saveData?.wallet.currency ?? 0;
  const ap = saveData?.skills.ap ?? 0;
  const clearedCount = saveData?.story.clearedStages.length ?? 0;
  const affectionVal = saveData?.affection[companion] ?? 0;

  return (
    <main className="rt-screen" aria-label="메인홈 화면">
      <div className="rt-app-grid-bg" aria-hidden="true" />
      <header className="rt-screen__topbar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="rt-badge rt-mono" data-testid="home-currency">
            COIN {currency}
          </span>
          <span className="rt-badge rt-badge--muted rt-mono" data-testid="home-ap">
            AP {ap}
          </span>
        </div>
        <Button
          variant="default"
          aria-label="설정 열기"
          style={{ minWidth: 44, padding: '0 12px' }}
          onClick={() => setSettingsOpen(true)}
        >
          ⚙
        </Button>
      </header>

      <div className="rt-screen__scroll">
        <GlassPanel hudCorners accentColor={COMPANION_COLORS[companion]} padding="18px">
          <p className="rt-section-title">메인홈 · 진행 요약</p>
          <p style={{ margin: '0 0 10px', fontSize: 13.5, color: 'var(--rt-text-secondary)' }}>
            {session?.user.email ?? '미로그인 미리보기'} · 클리어 스테이지 {clearedCount}개 ·{' '}
            {COMPANION_NAMES[companion]} 호감도 {affectionVal}
          </p>
          <div className="rt-chip-row">
            {companions.map((id) => {
              const joined = saveData?.party.joined.includes(id) ?? false;
              return (
                <button
                  key={id}
                  type="button"
                  className={`rt-chip ${companion === id ? 'rt-chip--active' : ''}`.trim()}
                  style={{
                    borderColor: companion === id ? COMPANION_COLORS[id] : undefined,
                  }}
                  onClick={() => setCompanion(id)}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: COMPANION_COLORS[id],
                    }}
                  />
                  {COMPANION_NAMES[id]}
                  {joined ? ' ✓' : ''}
                </button>
              );
            })}
          </div>
        </GlassPanel>

        <div style={{ marginTop: 'auto', paddingTop: 18 }}>
          <DialogBox
            speakerName={COMPANION_NAMES[companion]}
            speakerColor={COMPANION_COLORS[companion]}
            text="[메인홈 대사 자리 표시용] 호감도 단계별 대표 동료 대사는 Claude 제공 후 연결됩니다."
          />
        </div>
      </div>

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
      <div className="rt-app-grid-bg" aria-hidden="true" />
      <header className="rt-screen__topbar">
        <span className="rt-badge rt-mono">1구역 · 로그의 영지</span>
        <span className="rt-badge rt-badge--muted rt-mono" data-testid="story-progress-badge">
          클리어 {clearedInChapter1}/{stages.length}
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
                className={`rt-stage-card rt-stage-card--${state}`}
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
                <div className="rt-stage-card__thumb">
                  {thumbUrl && (
                    <img
                      src={thumbUrl}
                      alt={stage.title}
                      className="rt-stage-card__img"
                      loading="lazy"
                    />
                  )}
                  <span className="rt-stage-card__code rt-mono">{stage.shortLabel}</span>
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
                      className={`rt-stage-card__status rt-stage-card__status--${state}`}
                      aria-label={isCleared ? '클리어' : isUnlocked ? '진입 가능' : '잠김'}
                    >
                      {isCleared ? '✓' : isUnlocked ? '출격' : '🔒'}
                    </span>
                  </div>
                  <p className="rt-stage-card__meta rt-mono">
                    {isUnlocked
                      ? `COIN +${stage.rewards.currency} · AP +${stage.rewards.ap}`
                      : `${prevStage ? prevStage.shortLabel : '1-1'} 클리어 시 해금`}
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

const WARDROBE_SLOTS = [
  { id: 'hair', name: '머리카락', defaultItem: '검은 단발 (기본)' },
  { id: 'eyes', name: '얼굴(눈)', defaultItem: '검은 눈 (기본)' },
  { id: 'top', name: '상의', defaultItem: '원피스 착용 중 대체' },
  { id: 'bottom', name: '하의', defaultItem: '원피스 착용 중 대체' },
  { id: 'onepiece', name: '원피스', defaultItem: '흰색 원피스 (기본)' },
  { id: 'shoes', name: '신발', defaultItem: '기본 신발 (TBD)' },
  { id: 'headAccessory', name: '머리 장식', defaultItem: '미착용' },
  { id: 'handProp', name: '손 소품', defaultItem: '지휘 소품 자리 (Q10)' },
] as const;

export function WardrobeScreen({
  saveData,
  onNavigate,
  onUpdateRealName,
  onToggleFullscreen,
  onSignOut,
  isDev,
}: SharedScreenProps) {
  const { showToast } = useToast();

  return (
    <main className="rt-screen" aria-label="옷장 화면">
      <div className="rt-app-grid-bg" aria-hidden="true" />
      <header className="rt-screen__topbar">
        <span className="rt-badge rt-mono">WARDROBE · Q10</span>
        <span className="rt-badge rt-badge--muted">루시드 파츠 8슬롯</span>
      </header>

      <div className="rt-screen__scroll">
        <GlassPanel hudCorners padding="16px">
          <p className="rt-section-title">옷장 자리 표시용</p>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--rt-text-secondary)' }}>
            확정된 Q3(흰색 원피스·검은 단발·검은 눈)와 Q10(8개 파츠 슬롯) 기준 자리입니다. 실제 파츠 에셋과 코디 저장은 다음 단계에서 연결합니다.
          </p>
        </GlassPanel>

        <div className="rt-slot-grid">
          {WARDROBE_SLOTS.map((slot) => (
            <button
              key={slot.id}
              type="button"
              className="rt-slot-card"
              style={{ textAlign: 'left' }}
              onClick={() => showToast(`${slot.name} 슬롯은 에셋 연동 후 교체할 수 있어요.`)}
            >
              <strong style={{ fontSize: 14 }}>{slot.name}</strong>
              <span style={{ fontSize: 12, color: 'var(--rt-text-muted)' }}>{slot.defaultItem}</span>
            </button>
          ))}
        </div>
      </div>

      <AppBottomNavigation
        activeId="wardrobe"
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
