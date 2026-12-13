import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import combatData from '@data/combat.json';
import stage11Data from '@data/stages/stage_1_1.json';
import testValuesData from '@data/test-values.json';
import { createGame } from '@/game';
import {
  DEFAULT_AVATAR_LOADOUT,
  formatStoryLineText,
  getSpeakerMeta,
  getStoryScript,
  type ApplyStageResultOutcome,
  type SaveData,
  type StageRewardBase,
  type StoryScript,
} from '@/services';
import type {
  ButtonId,
  CreateGame,
  GameInstance,
  GameStartOptions,
  HintEvent,
  HudSnapshot,
  InputCommand,
  PauseReason,
  StageResult,
} from '@/shared/game-interface';
import {
  BattlePad,
  BottomSheet,
  Button,
  ConfirmModal,
  DialogBox,
  GlassPanel,
  type BattlePadCooldowns,
} from '@/ui/components';
import type { RoutePath } from '@/app/router';

export { DEFAULT_AVATAR_LOADOUT };

export interface BattleScreenProps {
  saveData?: SaveData | null;
  onStageResult?: (
    result: StageResult,
    stageBaseRewards: StageRewardBase,
  ) => ApplyStageResultOutcome | void;
  onNavigate: (route: RoutePath) => void;
  createGameFn?: CreateGame;
}

interface ActiveBattleDialogue {
  requestId: string;
  script: StoryScript;
  lineIndex: number;
}

function mapHudCooldowns(hud: HudSnapshot | null): BattlePadCooldowns {
  if (!hud) return {};
  const mapped: BattlePadCooldowns = {};
  for (const [key, value] of Object.entries(hud.cooldowns) as Array<
    [ButtonId, { remainingMs: number; totalMs: number }]
  >) {
    if (value && value.remainingMs > 0) {
      mapped[key] = {
        remainingMs: value.remainingMs,
        durationMs: Math.max(1, value.totalMs),
      };
    }
  }
  return mapped;
}

function describePauseReason(reason: PauseReason | null): string {
  switch (reason) {
    case 'hidden':
    case 'blur':
      return '화면을 벗어나 전투가 자동으로 일시정지되었어요.';
    case 'menu':
    case 'user':
    default:
      return '계속하기를 누르면 전투가 재개됩니다.';
  }
}

export function BattleScreen({
  saveData = null,
  onStageResult,
  onNavigate,
  createGameFn = createGame,
}: BattleScreenProps) {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<GameInstance | null>(null);
  const processedResultIdsRef = useRef<Set<string>>(new Set());
  const onStageResultRef = useRef(onStageResult);
  onStageResultRef.current = onStageResult;

  const initialAvatarRef = useRef(saveData?.wardrobe.equipped ?? DEFAULT_AVATAR_LOADOUT);
  const initialSeenEventsRef = useRef(saveData?.story.seenEventIds ?? []);

  const [sessionKey, setSessionKey] = useState(0);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [activeHint, setActiveHint] = useState<HintEvent | null>(null);
  const [activeDialogue, setActiveDialogue] = useState<ActiveBattleDialogue | null>(null);
  const [pauseReason, setPauseReason] = useState<PauseReason | null>(null);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [stageResult, setStageResult] = useState<StageResult | null>(null);
  const [resultSummary, setResultSummary] = useState<ApplyStageResultOutcome | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);

  useEffect(() => {
    const hostEl = canvasHostRef.current;
    if (!hostEl) return;

    const baseUrl = import.meta.env.BASE_URL || '/';
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;

    const options: GameStartOptions = {
      stageId: 'stage_1_1',
      companions: ['log'],
      avatar: initialAvatarRef.current,
      seenEventIds: initialSeenEventsRef.current,
      data: {
        testValues: testValuesData,
        combat: combatData,
        stage: stage11Data,
      },
      assetBaseUrl: `${normalizedBase}assets/game/`,
    };

    const game = createGameFn(hostEl, options);
    gameRef.current = game;

    const syncResize = () => {
      const rect = hostEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        game.resize(rect.width, rect.height, window.devicePixelRatio || 1);
      }
    };

    const unsubscribers = [
      game.on('ready', () => {
        syncResize();
        game.start();
      }),
      game.on('paused', ({ reason }) => {
        if (reason !== 'dialogue') {
          setPauseReason(reason);
        }
      }),
      game.on('resumed', () => {
        setPauseReason(null);
      }),
      game.on('hud', (snapshot) => {
        setHud(snapshot);
      }),
      game.on('hint', (hint) => {
        setActiveHint((prev) => {
          if (hint.show) return hint;
          if (!prev || prev.hintId === hint.hintId || prev.target === hint.target) {
            return null;
          }
          return prev;
        });
      }),
      game.on('dialogue', (request) => {
        const script = getStoryScript(request.scriptId);
        if (!script || script.lines.length === 0) {
          console.warn(`[BattleScreen] 알 수 없는 scriptId입니다: ${request.scriptId}`);
          game.dialogueDone(request.requestId);
          return;
        }
        setActiveDialogue({
          requestId: request.requestId,
          script,
          lineIndex: 0,
        });
      }),
      game.on('result', (result) => {
        if (processedResultIdsRef.current.has(result.resultId)) {
          return;
        }
        processedResultIdsRef.current.add(result.resultId);
        const outcome = onStageResultRef.current?.(result, stage11Data.rewards) ?? null;
        setPauseReason(null);
        setExitModalOpen(false);
        setActiveDialogue(null);
        setActiveHint(null);
        setStageResult(result);
        setResultSummary(outcome);
      }),
      game.on('error', (err) => {
        if (err.fatal) {
          setFatalError(err.message);
        }
      }),
    ];

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncResize);
      observer.observe(hostEl);
    } else {
      window.addEventListener('resize', syncResize);
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        game.pause('hidden');
      }
      // 탭 복귀 시 자동 재개 금지: 사용자가 계속하기 버튼을 눌러야 resume() 호출
    };

    const handleWindowBlur = () => {
      game.pause('blur');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      observer?.disconnect();
      if (!observer) {
        window.removeEventListener('resize', syncResize);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      for (const unsub of unsubscribers) {
        unsub();
      }
      game.destroy();
      if (gameRef.current === game) {
        gameRef.current = null;
      }
    };
  }, [createGameFn, sessionKey]);

  const handlePadInput = useCallback((command: InputCommand) => {
    gameRef.current?.input(command);
  }, []);

  const handlePauseClick = () => {
    if (stageResult || fatalError || activeDialogue) return;
    gameRef.current?.pause('user');
    setPauseReason((prev) => prev ?? 'user');
  };

  const handleResumeClick = () => {
    setExitModalOpen(false);
    gameRef.current?.resume();
  };

  const handleBackClick = () => {
    if (!stageResult && !fatalError) {
      gameRef.current?.pause('menu');
    }
    setExitModalOpen(true);
  };

  const handleCancelExit = () => {
    setExitModalOpen(false);
    if (pauseReason === 'menu') {
      gameRef.current?.resume();
    }
  };

  const handleDialogueNext = () => {
    if (!activeDialogue) return;
    const nextIdx = activeDialogue.lineIndex + 1;
    if (nextIdx < activeDialogue.script.lines.length) {
      setActiveDialogue({ ...activeDialogue, lineIndex: nextIdx });
      return;
    }
    const doneRequestId = activeDialogue.requestId;
    setActiveDialogue(null);
    gameRef.current?.dialogueDone(doneRequestId);
  };

  const handleRetry = () => {
    initialAvatarRef.current = saveData?.wardrobe.equipped ?? DEFAULT_AVATAR_LOADOUT;
    initialSeenEventsRef.current = saveData?.story.seenEventIds ?? [];
    setStageResult(null);
    setResultSummary(null);
    setHud(null);
    setActiveHint(null);
    setActiveDialogue(null);
    setPauseReason(null);
    setFatalError(null);
    setExitModalOpen(false);
    setSessionKey((prev) => prev + 1);
  };

  const padCooldowns = useMemo(() => mapHudCooldowns(hud), [hud]);
  const disabledButtons = hud?.disabledButtons ?? [];
  const lockedButtons = hud?.lockedButtons ?? [];
  const activeCompanion = hud ? hud.activeCompanion : 'log';
  const hp = hud ? hud.lucid.hp : 100;
  const hpMax = hud ? Math.max(1, hud.lucid.hpMax) : 100;
  const hpPercent = Math.max(0, Math.min(100, Math.round((hp / hpMax) * 100)));
  const currencyGained = hud?.currencyGained;

  const dialogueLine = activeDialogue
    ? activeDialogue.script.lines[activeDialogue.lineIndex] ?? null
    : null;
  const dialogueMeta = dialogueLine ? getSpeakerMeta(dialogueLine.speaker) : null;

  const showPauseOverlay =
    pauseReason !== null &&
    !exitModalOpen &&
    activeDialogue === null &&
    stageResult === null &&
    fatalError === null;
  const padPaused =
    pauseReason !== null ||
    exitModalOpen ||
    activeDialogue !== null ||
    stageResult !== null ||
    fatalError !== null;

  const resultTitle =
    stageResult?.outcome === 'clear'
      ? 'STAGE CLEAR'
      : stageResult?.outcome === 'fail'
        ? '전투 실패'
        : '전투 종료';

  const displayedCurrency = resultSummary
    ? resultSummary.appliedRewards.currency
    : (stageResult?.rewards?.currency ?? 0);
  const displayedAp = resultSummary
    ? resultSummary.appliedRewards.ap
    : (stageResult?.rewards?.ap ?? 0);
  const isRepeatClear = Boolean(
    stageResult?.outcome === 'clear' && resultSummary && !resultSummary.isFirstClear,
  );

  return (
    <main className="rt-battle-screen" aria-label="전투 화면">
      <section
        className={`rt-battle-stage ${dialogueLine?.effect ? `rt-prologue--fx-${dialogueLine.effect}` : ''}`.trim()}
        aria-label="전투 게임 화면 영역 (58%)"
      >
        <div
          ref={canvasHostRef}
          className="rt-battle-stage__canvas-host"
          data-testid="battle-canvas-host"
        />

        {dialogueLine?.effect && (
          <div
            key={`${activeDialogue?.requestId}-${activeDialogue?.lineIndex}-${dialogueLine.effect}`}
            className={`rt-story-fx rt-story-fx--${dialogueLine.effect}`}
            aria-hidden="true"
          />
        )}

        <header className="rt-battle-stage__hud">
          <Button
            variant="default"
            onClick={handleBackClick}
            aria-label="전투 나가기"
            style={{ minWidth: 44, padding: '0 12px' }}
          >
            ←
          </Button>
          <Button
            variant="default"
            onClick={handlePauseClick}
            aria-label="일시정지"
            style={{ minWidth: 44, padding: '0 12px' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1.2" />
              <rect x="14" y="5" width="4" height="14" rx="1.2" />
            </svg>
          </Button>

          <GlassPanel variant="pill" padding="6px 10px" className="rt-battle-hp-pill">
            <span className="rt-battle-hp-pill__heart" aria-hidden="true">
              ♥
            </span>
            <div
              className="rt-battle-hp-bar"
              role="progressbar"
              aria-label="루시드 체력"
              aria-valuemin={0}
              aria-valuemax={hpMax}
              aria-valuenow={hp}
            >
              <i style={{ width: `${hpPercent}%` }} />
            </div>
            <span className="rt-mono rt-battle-hp-pill__val">
              {hp}/{hpMax}
            </span>
            {typeof currencyGained === 'number' && (
              <span
                className="rt-battle-currency rt-mono"
                data-testid="battle-currency-gained"
                aria-label={`획득 재화 ${currencyGained}`}
              >
                <span className="rt-battle-currency__coin" aria-hidden="true" />
                {currencyGained}
              </span>
            )}
            <span className="rt-pixel rt-battle-hp-pill__stage">1-1</span>
          </GlassPanel>
        </header>

        {activeDialogue && dialogueLine && dialogueMeta && (
          <div className="rt-battle-dialogue-layer" data-testid="battle-dialogue-layer">
            <DialogBox
              key={`${activeDialogue.requestId}-${activeDialogue.lineIndex}`}
              speakerName={dialogueMeta.name}
              speakerColor={dialogueMeta.color}
              tone={dialogueMeta.tone}
              expression={dialogueLine.expression}
              text={formatStoryLineText(dialogueLine.text, {
                realName: saveData?.profile.realName ?? null,
                trueEndingUnlocked: saveData?.flags.trueEndingUnlocked ?? false,
              })}
              onNext={handleDialogueNext}
            />
          </div>
        )}

        <div className="rt-battle-stage__sep" aria-hidden="true" />
      </section>

      <section aria-label="하단 게임패드 영역 (42%)">
        <BattlePad
          companionId={activeCompanion}
          cooldowns={padCooldowns}
          disabledButtons={disabledButtons}
          lockedButtons={lockedButtons}
          buff={hud?.buff ?? null}
          activeHint={activeDialogue ? null : activeHint}
          paused={padPaused}
          onInput={handlePadInput}
        />
      </section>

      {showPauseOverlay && (
        <div className="rt-battle-overlay" role="dialog" aria-modal="true" aria-label="일시정지">
          <GlassPanel variant="elevated" hudCorners className="rt-battle-overlay__card">
            <p className="rt-section-title" style={{ marginBottom: 4 }}>
              PAUSED
            </p>
            <h2 className="rt-battle-overlay__title">일시정지</h2>
            <p className="rt-battle-overlay__desc">{describePauseReason(pauseReason)}</p>
            <div className="rt-card-stack" style={{ width: '100%', marginTop: 6 }}>
              <Button variant="primary" size="lg" fullWidth onClick={handleResumeClick}>
                계속하기
              </Button>
              <Button variant="default" fullWidth onClick={() => onNavigate('/story')}>
                나가기
              </Button>
            </div>
          </GlassPanel>
        </div>
      )}

      {fatalError && (
        <div className="rt-battle-overlay" role="alertdialog" aria-modal="true" aria-label="전투 오류">
          <GlassPanel variant="elevated" hudCorners className="rt-battle-overlay__card">
            <p className="rt-section-title" style={{ color: 'var(--rt-danger)', marginBottom: 4 }}>
              ERROR
            </p>
            <h2 className="rt-battle-overlay__title">전투를 시작할 수 없어요</h2>
            <p className="rt-battle-overlay__desc">{fatalError}</p>
            <div className="rt-card-stack" style={{ width: '100%', marginTop: 6 }}>
              <Button variant="primary" fullWidth onClick={handleRetry}>
                다시 시도
              </Button>
              <Button variant="default" fullWidth onClick={() => onNavigate('/story')}>
                나가기
              </Button>
            </div>
          </GlassPanel>
        </div>
      )}

      <BottomSheet
        open={stageResult !== null}
        title={resultTitle}
        hideCloseButton
        onClose={() => {
          // 결과 시트는 버튼으로만 닫음
        }}
      >
        {stageResult && (
          <div className="rt-card-stack">
            {isRepeatClear && (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--rt-text-muted)' }}>
                이미 클리어한 스테이지예요. 처치 재화만 지급됩니다.
              </p>
            )}

            <div className="rt-result-stats rt-mono">
              <div className="rt-metric-box">
                <span>스테이지</span>
                {stageResult.stageId}
              </div>
              <div className="rt-metric-box">
                <span>소요 시간</span>
                {(stageResult.elapsedMs / 1000).toFixed(1)}s
              </div>
              {stageResult.outcome === 'clear' && (
                <>
                  <div className="rt-metric-box">
                    <span>획득 화폐</span>
                    +{displayedCurrency}
                  </div>
                  <div className="rt-metric-box">
                    <span>획득 AP</span>
                    +{displayedAp}
                  </div>
                </>
              )}
            </div>

            <Button variant="primary" size="lg" fullWidth onClick={() => onNavigate('/home')}>
              메인홈으로
            </Button>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Button variant="default" fullWidth onClick={handleRetry}>
                재도전
              </Button>
              <Button variant="default" fullWidth onClick={() => onNavigate('/story')}>
                스토리 맵
              </Button>
            </div>
          </div>
        )}
      </BottomSheet>

      <ConfirmModal
        open={exitModalOpen}
        title="전투에서 나갈까요?"
        description="진행 중인 전투 화면을 닫고 스토리 맵으로 돌아갑니다."
        confirmLabel="나가기"
        cancelLabel="계속하기"
        onCancel={handleCancelExit}
        onConfirm={() => {
          setExitModalOpen(false);
          onNavigate('/story');
        }}
      />
    </main>
  );
}
