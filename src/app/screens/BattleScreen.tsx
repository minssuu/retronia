import { useEffect, useRef, useState } from 'react';
import {
  BattlePad,
  Button,
  ConfirmModal,
  GlassPanel,
  type BattlePadActionId,
  type BattlePadButtonPhase,
  type BattlePadCooldowns,
  type StickAxis,
} from '@/ui/components';
import { COMPANION_COLORS, COMPANION_NAMES, type CompanionId } from '@/ui/tokens';
import { calculateStageMetrics, type StageMetrics } from '@/services';
import type { RoutePath } from '@/app/router';

export interface BattleScreenProps {
  onNavigate: (route: RoutePath) => void;
}

const DEMO_COOLDOWN_MS: Partial<Record<BattlePadActionId, number>> = {
  dash: 1200,
  skill1: 4000,
  skill2: 3000,
  skill3: 8000,
  buff: 6000,
};

export function BattleScreen({ onNavigate }: BattleScreenProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<StageMetrics>(() =>
    calculateStageMetrics(390, 490, typeof window !== 'undefined' ? window.devicePixelRatio : 1),
  );
  const [companionId, setCompanionId] = useState<CompanionId>('log');
  const [axis, setAxis] = useState<StickAxis>({ x: 0, y: 0 });
  const [lastEvent, setLastEvent] = useState<string>('대기 중');
  const [cooldowns, setCooldowns] = useState<BattlePadCooldowns>({});
  const [exitModalOpen, setExitModalOpen] = useState(false);

  // Measure actual 58% game stage pixels via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setMetrics(calculateStageMetrics(rect.width, rect.height, window.devicePixelRatio || 1));
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Tick demo cooldowns purely for shell UI inspection (real cooldowns come from Codex game module)
  useEffect(() => {
    const hasActive = Object.values(cooldowns).some((cd) => cd && cd.remainingMs > 0);
    if (!hasActive) return;

    const timer = window.setInterval(() => {
      setCooldowns((prev) => {
        const next: BattlePadCooldowns = {};
        for (const [key, value] of Object.entries(prev) as [BattlePadActionId, { remainingMs: number; durationMs: number } | undefined][]) {
          if (!value) continue;
          const remaining = Math.max(0, value.remainingMs - 100);
          if (remaining > 0) {
            next[key] = { remainingMs: remaining, durationMs: value.durationMs };
          }
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(timer);
  }, [cooldowns]);

  const handlePadAction = (action: BattlePadActionId, phase: BattlePadButtonPhase) => {
    setLastEvent(`${action}:${phase}`);
    if (phase === 'press') {
      const durationMs = DEMO_COOLDOWN_MS[action];
      if (durationMs && !cooldowns[action]) {
        setCooldowns((prev) => ({
          ...prev,
          [action]: { remainingMs: durationMs, durationMs },
        }));
      }
    }
  };

  const companions: CompanionId[] = ['log', 'crack', 'cache', 'tilt'];

  return (
    <main className="rt-battle-screen" aria-label="전투 화면">
      <section ref={stageRef} className="rt-battle-stage" aria-label="전투 게임 화면 영역 (58%)">
        <div className="rt-battle-stage__grid" aria-hidden="true" />

        <header className="rt-battle-stage__hud">
          <Button
            variant="default"
            onClick={() => setExitModalOpen(true)}
            aria-label="전투 나가기"
            style={{ minWidth: 44, padding: '0 12px' }}
          >
            ←
          </Button>
          <GlassPanel variant="pill" padding="6px 12px" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
            <span className="rt-pixel">STAGE 1-1</span>
            <span className="rt-mono" style={{ color: 'var(--rt-accent-cyan)' }}>
              STAGE 58% / PAD 42%
            </span>
          </GlassPanel>
        </header>

        <div className="rt-battle-stage__center">
          <GlassPanel hudCorners accentColor={COMPANION_COLORS[companionId]} padding="14px" style={{ width: '100%', maxWidth: 332 }}>
            <p className="rt-section-title" style={{ marginBottom: 6 }}>
              Codex 게임 캔버스 마운트 영역
            </p>
            <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--rt-text-secondary)' }}>
              루시드 지휘 · 동료 호출 색 전환 및 입력 전달 확인용 셸
            </p>

            <div className="rt-metrics-grid rt-mono">
              <div className="rt-metric-box">
                <span>CSS 크기</span>
                {metrics.cssWidth}×{metrics.cssHeight}px
              </div>
              <div className="rt-metric-box">
                <span>물리 픽셀 (DPR {metrics.dpr})</span>
                {metrics.backingWidth}×{metrics.backingHeight}px
              </div>
              <div className="rt-metric-box">
                <span>스틱 축 (X, Y)</span>
                {axis.x.toFixed(2)}, {axis.y.toFixed(2)}
              </div>
              <div className="rt-metric-box">
                <span>최근 버튼 이벤트</span>
                {lastEvent}
              </div>
            </div>

            <div className="rt-chip-row" style={{ justifyContent: 'center', marginTop: 10 }}>
              {companions.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`rt-chip ${companionId === id ? 'rt-chip--active' : ''}`.trim()}
                  style={{
                    minHeight: 32,
                    padding: '0 10px',
                    borderColor: companionId === id ? COMPANION_COLORS[id] : undefined,
                  }}
                  onClick={() => setCompanionId(id)}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: COMPANION_COLORS[id] }} />
                  {COMPANION_NAMES[id]}
                </button>
              ))}
            </div>
          </GlassPanel>
        </div>

        <div className="rt-battle-stage__sep" aria-hidden="true" />
      </section>

      <section aria-label="하단 게임패드 영역 (42%)">
        <BattlePad
          companionId={companionId}
          cooldowns={cooldowns}
          onStickChange={setAxis}
          onAction={handlePadAction}
        />
      </section>

      <ConfirmModal
        open={exitModalOpen}
        title="전투에서 나갈까요?"
        description="진행 중인 전투 화면을 닫고 스토리 맵으로 돌아갑니다."
        confirmLabel="나가기"
        cancelLabel="계속하기"
        onCancel={() => setExitModalOpen(false)}
        onConfirm={() => {
          setExitModalOpen(false);
          onNavigate('/story');
        }}
      />
    </main>
  );
}
