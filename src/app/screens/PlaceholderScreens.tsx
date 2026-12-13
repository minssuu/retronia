import { useState } from 'react';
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
import type { AuthSession } from '@/services';
import type { RoutePath } from '@/app/router';

interface SharedScreenProps {
  session: AuthSession | null;
  onNavigate: (route: RoutePath) => void;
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

function AppBottomNavigation({
  activeId,
  onNavigate,
  onSignOut,
  isDev = import.meta.env.DEV,
}: {
  activeId: 'home' | 'story' | 'field' | 'wardrobe';
  onNavigate: (route: RoutePath) => void;
  onSignOut: () => void;
  isDev?: boolean;
}) {
  const [fieldSheetOpen, setFieldSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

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
            자유 전투 필드는 첫 빌드 이후 단계에서 열립니다. 지금은 1-1 전투 셸에서 화면 분할과 7버튼 패드를 먼저 확인해 볼 수 있어요.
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
            variant="default"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              onNavigate('/prologue');
            }}
          >
            프롤로그 화면 (/prologue)
          </Button>
          <Button
            variant="default"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              onNavigate('/battle');
            }}
          >
            1-1 전투 셸 (/battle)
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

export function PrologueScreen({ onNavigate }: SharedScreenProps) {
  const [step, setStep] = useState(0);
  const placeholders = [
    {
      speaker: '시스템',
      color: '#3DF2FF',
      text: '[프롤로그 자리 표시용 1/2] 정식 프롤로그 대본과 본명 입력 순서는 Claude 제공 후 연결됩니다.',
    },
    {
      speaker: COMPANION_NAMES.log,
      color: COMPANION_COLORS.log,
      text: '[프롤로그 자리 표시용 2/2] 완료 후 1-1 전투 튜토리얼 또는 메인홈으로 이동할 수 있습니다.',
    },
  ];
  const current = placeholders[step] ?? placeholders[0]!;

  return (
    <main className="rt-screen" aria-label="프롤로그 화면">
      <div className="rt-app-grid-bg" aria-hidden="true" />
      <header className="rt-screen__topbar">
        <span className="rt-badge rt-mono">PROLOGUE · SHELL</span>
        <Button variant="ghost" onClick={() => onNavigate('/home')}>
          메인홈으로
        </Button>
      </header>

      <div className="rt-screen__scroll">
        <GlassPanel hudCorners padding="20px">
          <p className="rt-section-title">프롤로그 자리 표시용</p>
          <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--rt-text-secondary)' }}>
            첫 로그인 시 1회 재생되는 프롤로그(독백 → 로그 등장 → 본명 입력 → 외형 확인 → 1-1 연결) 영역입니다.
          </p>
          <div className="rt-chip-row">
            <Button variant="primary" onClick={() => onNavigate('/battle')}>
              1-1 전투 셸 이동
            </Button>
            <Button variant="default" onClick={() => onNavigate('/home')}>
              메인홈 이동
            </Button>
          </div>
        </GlassPanel>

        <div style={{ marginTop: 'auto', paddingTop: 24 }}>
          <DialogBox
            speakerName={current.speaker}
            speakerColor={current.color}
            text={current.text}
            onNext={() => setStep((prev) => (prev + 1) % placeholders.length)}
          />
        </div>
      </div>
    </main>
  );
}

export function HomeScreen({ session, onNavigate, onSignOut, isDev }: SharedScreenProps) {
  const [companion, setCompanion] = useState<CompanionId>('log');
  const companions: CompanionId[] = ['log', 'crack', 'cache', 'tilt'];

  return (
    <main className="rt-screen" aria-label="메인홈 화면">
      <div className="rt-app-grid-bg" aria-hidden="true" />
      <header className="rt-screen__topbar">
        <span className="rt-badge rt-mono">HOME · SHELL</span>
        <span className="rt-badge rt-badge--muted rt-mono">
          {session?.user.email ?? '미로그인 미리보기'}
        </span>
      </header>

      <div className="rt-screen__scroll">
        <GlassPanel hudCorners accentColor={COMPANION_COLORS[companion]} padding="20px">
          <p className="rt-section-title">메인홈 자리 표시용</p>
          <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--rt-text-secondary)' }}>
            대표 동료 풀스크린 일러스트(1440×3120 안전영역 기준)와 재화 HUD가 배치될 화면입니다.
          </p>
          <div className="rt-chip-row">
            {companions.map((id) => (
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
              </button>
            ))}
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
        onNavigate={onNavigate}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}

export function StoryMapScreen({ onNavigate, onSignOut, isDev }: SharedScreenProps) {
  const { showToast } = useToast();
  const chapters = [1, 2, 3, 4, 5, 6, 7];

  return (
    <main className="rt-screen" aria-label="스토리 맵 화면">
      <div className="rt-app-grid-bg" aria-hidden="true" />
      <header className="rt-screen__topbar">
        <span className="rt-badge rt-mono">STORY MAP · 7×5</span>
        <span className="rt-badge rt-badge--muted">첫 빌드: 1-1만 열림 (Q7)</span>
      </header>

      <div className="rt-screen__scroll">
        {chapters.map((chapter) => (
          <GlassPanel key={chapter} variant={chapter === 1 ? 'card' : 'subtle'} padding="14px">
            <p className="rt-section-title" style={{ marginBottom: 10 }}>
              Chapter {chapter} {chapter === 1 ? '· 튜토리얼 구간' : '· 잠금'}
            </p>
            <div className="rt-stage-grid">
              {[1, 2, 3, 4, 5].map((stage) => {
                const isOpen = chapter === 1 && stage === 1;
                const label = `${chapter}-${stage}`;
                return (
                  <button
                    key={label}
                    type="button"
                    className={`rt-stage-node ${isOpen ? 'rt-stage-node--open' : ''}`.trim()}
                    onClick={() => {
                      if (isOpen) {
                        onNavigate('/battle');
                      } else {
                        showToast(`${label} 스테이지는 현재 잠겨 있어요.`);
                      }
                    }}
                  >
                    {isOpen ? label : `🔒 ${label}`}
                  </button>
                );
              })}
            </div>
          </GlassPanel>
        ))}
      </div>

      <AppBottomNavigation
        activeId="story"
        onNavigate={onNavigate}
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
  { id: 'dress', name: '원피스', defaultItem: '흰색 원피스 (기본)' },
  { id: 'shoes', name: '신발', defaultItem: '기본 신발 (TBD)' },
  { id: 'head_acc', name: '머리 장식', defaultItem: '미착용' },
  { id: 'hand_prop', name: '손 소품', defaultItem: '지휘 소품 자리 (Q10)' },
] as const;

export function WardrobeScreen({ onNavigate, onSignOut, isDev }: SharedScreenProps) {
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
        onNavigate={onNavigate}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
