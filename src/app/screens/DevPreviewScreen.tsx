import { useState } from 'react';
import {
  BattlePad,
  BottomSheet,
  Button,
  ConfirmModal,
  CyberBackground,
  DialogBox,
  GlassPanel,
  TabBar,
  type BattlePadCooldowns,
  type TabBarItem,
  useToast,
} from '@/ui/components';
import {
  COMPANION_COLORS,
  COMPANION_NAMES,
  TOKENS,
  type CompanionId,
} from '@/ui/tokens';
import { APP_ROUTES, type RoutePath } from '@/app/router';

export interface DevPreviewScreenProps {
  onNavigate: (route: RoutePath) => void;
}

const PREVIEW_TABS: TabBarItem[] = [
  { id: 'home', label: '홈', icon: <span>⌂</span> },
  { id: 'world', label: '세계관', icon: <span>▤</span> },
  { id: 'field', label: '필드', icon: <span>✦</span> },
  { id: 'shop', label: '상점', icon: <span>◈</span> },
  { id: 'upgrade', label: '강화', icon: <span>▲</span> },
];

export function DevPreviewScreen({ onNavigate }: DevPreviewScreenProps) {
  const { showToast } = useToast();
  const [companion, setCompanion] = useState<CompanionId>('log');
  const [dialogIndex, setDialogIndex] = useState(0);
  const [activeTab, setActiveTab] = useState('home');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [demoCooldowns, setDemoCooldowns] = useState<BattlePadCooldowns>({
    skill1: { remainingMs: 2400, durationMs: 4000 },
    buff: { remainingMs: 1800, durationMs: 6000 },
  });

  const sampleLines = [
    '타자기 효과 테스트 문장입니다. 터치하면 즉시 완성되거나 다음 대사로 넘어갑니다.',
    '이름표 색상은 현재 선택된 동료 색 토큰을 그대로 반영합니다.',
  ];

  const colorSwatches = [
    { name: 'Bg Base', value: TOKENS.color.bgBase },
    { name: 'Accent Cyan', value: TOKENS.color.accentCyan },
    { name: 'Accent Violet', value: TOKENS.color.accentViolet },
    { name: 'Cool Silver', value: TOKENS.color.textSecondary },
    { name: '로그 (Log)', value: COMPANION_COLORS.log },
    { name: '크랙 (Crack)', value: COMPANION_COLORS.crack },
    { name: '캐시 (Cache)', value: COMPANION_COLORS.cache },
    { name: '틸트 (Tilt)', value: COMPANION_COLORS.tilt },
  ];

  return (
    <main className="rt-screen" aria-label="개발 전용 컴포넌트 미리보기">
      <CyberBackground />
      <header className="rt-screen__topbar">
        <span className="rt-step rt-badge rt-arcade">DEV PREVIEW · HOLO ARCADE</span>
        <Button variant="ghost" onClick={() => onNavigate('/login')}>
          로그인으로
        </Button>
      </header>

      <div className="rt-screen__scroll" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
        {/* Route switcher */}
        <GlassPanel padding="16px">
          <p className="rt-section-title">1. 라우트 이동 테스트 ({APP_ROUTES.length}개 경로)</p>
          <div className="rt-chip-row">
            {APP_ROUTES.map((r) => (
              <Button key={r} variant="default" onClick={() => onNavigate(r)}>
                {r}
              </Button>
            ))}
            <Button variant="default" onClick={() => onNavigate('/dev/zone4')}>
              /dev/zone4
            </Button>
          </div>
        </GlassPanel>

        {/* Design Tokens */}
        <GlassPanel hudCorners padding="16px">
          <p className="rt-section-title">2. 디자인 토큰 (색 · 글꼴)</p>
          <div className="rt-swatch-grid">
            {colorSwatches.map((s) => (
              <div key={s.name} className="rt-swatch">
                <span className="rt-swatch__color" style={{ background: s.value }} />
                <div className="rt-swatch__meta">
                  <strong>{s.name}</strong>
                  <span className="rt-mono" style={{ color: 'var(--rt-text-muted)' }}>
                    {s.value}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, display: 'grid', gap: 6, fontSize: 13 }}>
            <div>본문 Pretendard: 레트로니아 글래스 아케이드 UI</div>
            <div className="rt-mono">숫자·HUD JetBrains Mono: HP 100/100 · SYNC 98.2%</div>
            <div className="rt-pixel" style={{ color: 'var(--rt-accent-cyan)' }}>
              도트 제목 Galmuri / Silkscreen: STAGE 1-1 CLEAR!
            </div>
          </div>
        </GlassPanel>

        {/* GlassPanel & Buttons */}
        <GlassPanel padding="16px" className="rt-card-stack">
          <p className="rt-section-title" style={{ marginBottom: 0 }}>
            3. Button · GlassPanel
          </p>
          <div className="rt-card-stack">
            <Button variant="primary" size="lg" fullWidth onClick={() => showToast('강조 버튼 클릭!', 'success')}>
              강조 버튼 (Primary)
            </Button>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Button variant="default" onClick={() => showToast('기본 버튼 클릭')}>
                기본 (Default)
              </Button>
              <Button variant="default" disabled>
                비활성 (Disabled)
              </Button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Button variant="danger" onClick={() => showToast('위험 액션 토스트', 'error')}>
                위험 (Danger)
              </Button>
              <Button variant="primary" loading>
                로딩 중
              </Button>
            </div>
          </div>
        </GlassPanel>

        {/* DialogBox */}
        <GlassPanel padding="16px" className="rt-card-stack">
          <p className="rt-section-title" style={{ marginBottom: 0 }}>
            4. DialogBox (이름표 · 타자기 · 넘기기)
          </p>
          <div className="rt-chip-row">
            {(['log', 'crack', 'cache', 'tilt'] as CompanionId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`rt-chip ${companion === id ? 'rt-chip--active' : ''}`.trim()}
                style={{ borderColor: companion === id ? COMPANION_COLORS[id] : undefined }}
                onClick={() => setCompanion(id)}
              >
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: COMPANION_COLORS[id] }} />
                {COMPANION_NAMES[id]}
              </button>
            ))}
          </div>
          <div style={{ paddingTop: 10 }}>
            <DialogBox
              speakerName={COMPANION_NAMES[companion]}
              speakerColor={COMPANION_COLORS[companion]}
              text={sampleLines[dialogIndex] ?? sampleLines[0]!}
              onNext={() => setDialogIndex((i) => (i + 1) % sampleLines.length)}
            />
          </div>
        </GlassPanel>

        {/* TabBar */}
        <GlassPanel padding="16px" className="rt-card-stack">
          <p className="rt-section-title" style={{ marginBottom: 0 }}>
            5. TabBar
          </p>
          <TabBar
            items={PREVIEW_TABS}
            activeId={activeTab}
            onSelect={(id) => {
              setActiveTab(id);
              showToast(`탭 선택: ${id}`);
            }}
          />
        </GlassPanel>

        {/* BottomSheet, ConfirmModal, Toast */}
        <GlassPanel padding="16px" className="rt-card-stack">
          <p className="rt-section-title" style={{ marginBottom: 0 }}>
            6. BottomSheet · ConfirmModal · Toast
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Button variant="default" onClick={() => setSheetOpen(true)}>
              바텀시트 열기
            </Button>
            <Button variant="default" onClick={() => setModalOpen(true)}>
              확인 모달 열기
            </Button>
          </div>
          <div className="rt-chip-row">
            <Button variant="ghost" onClick={() => showToast('정보 토스트 메시지입니다.', 'info')}>
              Toast(Info)
            </Button>
            <Button variant="ghost" onClick={() => showToast('저장 완료!', 'success')}>
              Toast(Success)
            </Button>
            <Button variant="ghost" onClick={() => showToast('오류가 발생했어요.', 'error')}>
              Toast(Error)
            </Button>
          </div>
        </GlassPanel>

        {/* BattlePad 7-button proposal */}
        <GlassPanel padding="16px" className="rt-card-stack">
          <p className="rt-section-title" style={{ marginBottom: 0 }}>
            7. 전투 패드 7버튼 배치안 (Claude 검토용)
          </p>
          <div className="rt-chip-row">
            <Button
              variant="default"
              onClick={() =>
                setDemoCooldowns({
                  dash: { remainingMs: 900, durationMs: 1200 },
                  skill1: { remainingMs: 2500, durationMs: 4000 },
                  skill2: { remainingMs: 1500, durationMs: 3000 },
                  skill3: { remainingMs: 5200, durationMs: 8000 },
                  buff: { remainingMs: 3100, durationMs: 6000 },
                })
              }
            >
              쿨타임 표시 미리보기
            </Button>
            <Button variant="ghost" onClick={() => setDemoCooldowns({})}>
              쿨타임 초기화
            </Button>
          </div>
          <div className="rt-preview-pad-box">
            <BattlePad
              companionId={companion}
              cooldowns={demoCooldowns}
              onAction={(act, phase) => {
                if (phase === 'press') {
                  showToast(`패드 입력: ${act}`);
                }
              }}
            />
          </div>
        </GlassPanel>
      </div>

      <BottomSheet open={sheetOpen} title="바텀시트 미리보기" onClose={() => setSheetOpen(false)}>
        <div className="rt-card-stack">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--rt-text-secondary)' }}>
            상점, 인벤토리, 동행 선택 등에 재사용되는 유리 바텀시트입니다. 배경 터치 또는 ESC 키로 닫힙니다.
          </p>
          <Button variant="primary" fullWidth onClick={() => setSheetOpen(false)}>
            닫기
          </Button>
        </div>
      </BottomSheet>

      <ConfirmModal
        open={modalOpen}
        title="확인 모달 미리보기"
        description="중요한 액션 전에 사용자 확인을 받는 공통 모달입니다."
        confirmLabel="진행"
        cancelLabel="취소"
        onCancel={() => setModalOpen(false)}
        onConfirm={() => {
          setModalOpen(false);
          showToast('모달 확인을 눌렀어요.', 'success');
        }}
      />
    </main>
  );
}
