import { useEffect, useRef, useState } from 'react';
import type {
  HudSnapshot,
  ObjectiveIconId,
  StageObjectiveSnapshot,
} from '@/shared/game-interface';

function getNormalizedBaseUrl(): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

export function getObjectiveIconUrl(icon: string): string {
  return `${getNormalizedBaseUrl()}assets/ui/objective/${icon}.png`;
}

/** ms -> M:SS (예: 47000 -> "0:47", 80000 -> "1:20") */
export function formatObjectiveTimer(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${min}:${String(rem).padStart(2, '0')}`;
}

export function formatObjectiveValue(obj: StageObjectiveSnapshot): string {
  const hasCur = typeof obj.cur === 'number' && Number.isFinite(obj.cur);
  const hasGoal = typeof obj.goal === 'number' && Number.isFinite(obj.goal) && obj.goal > 0;
  const hasCount = hasCur && hasGoal;
  const hasTimer = typeof obj.timerMs === 'number' && Number.isFinite(obj.timerMs);
  const hasPercent = typeof obj.percent === 'number' && Number.isFinite(obj.percent);

  if (obj.id === 'remaining' || (hasCur && !hasGoal && !hasTimer && !hasPercent)) {
    return `${Math.max(0, Math.floor(obj.cur!))}`;
  }
  if (hasCount && hasTimer) {
    return `${Math.max(0, Math.floor(obj.cur!))} / ${Math.floor(obj.goal!)} · ${formatObjectiveTimer(obj.timerMs!)}`;
  }
  if (hasCount && hasPercent) {
    return `${Math.max(0, Math.floor(obj.cur!))} / ${Math.floor(obj.goal!)} · ${Math.max(0, Math.min(100, Math.round(obj.percent!)))}%`;
  }
  if (hasTimer) {
    return formatObjectiveTimer(obj.timerMs!);
  }
  if (hasPercent) {
    return `${Math.max(0, Math.min(100, Math.round(obj.percent!)))}%`;
  }
  if (hasCount) {
    return `${Math.max(0, Math.floor(obj.cur!))} / ${Math.floor(obj.goal!)}`;
  }
  return '';
}

export function computeObjectiveFillRatio(obj: StageObjectiveSnapshot): {
  blocks: number;
  filled: number;
} {
  const hasCount = typeof obj.cur === 'number' && typeof obj.goal === 'number' && obj.goal > 0;
  if (hasCount) {
    const cur = Math.max(0, obj.cur!);
    const goal = Math.max(1, obj.goal!);
    if (goal <= 10) {
      return { blocks: goal, filled: Math.min(goal, Math.round(cur)) };
    }
    return { blocks: 10, filled: Math.min(10, Math.round((cur / goal) * 10)) };
  }
  if (typeof obj.percent === 'number' && Number.isFinite(obj.percent)) {
    const pct = Math.max(0, Math.min(100, obj.percent));
    return { blocks: 10, filled: Math.round((pct / 100) * 10) };
  }
  if (typeof obj.timerMs === 'number' && Number.isFinite(obj.timerMs)) {
    const sec = Math.max(0, obj.timerMs / 1000);
    const ratio = Math.max(0, Math.min(1, 1 - sec / 80));
    return { blocks: 10, filled: Math.round(ratio * 10) };
  }
  if (obj.id === 'remaining' || (typeof obj.cur === 'number' && !obj.goal)) {
    return { blocks: 0, filled: 0 };
  }
  return { blocks: 10, filled: 0 };
}

/**
 * 스테이지가 구조화된 `hud.objective`를 보내지 않을 때 사용하는 한국어 폴백 (기획서 2장 기준).
 * `hud.objective`가 있으면 절대 거꾸로 계산하지 않고 그대로 반환한다.
 */
export function resolveStageObjective(
  stageId: string,
  hud: HudSnapshot | null,
): StageObjectiveSnapshot | null {
  if (hud?.objective) {
    return hud.objective;
  }
  if (!hud) return null;

  const p = Math.max(0, Math.min(1, hud.stageProgress ?? 0));
  const bossPct =
    hud.boss && hud.boss.hpMax > 0
      ? Math.max(0, Math.ceil((hud.boss.hp / hud.boss.hpMax) * 100))
      : Math.max(0, Math.ceil((1 - p) * 100));

  switch (stageId) {
    case 'stage_1_1':
      return {
        id: 'purify_crack',
        icon: 'crack',
        text: '균열 정화',
        cur: Math.round(p * 3),
        goal: 3,
        step: 1,
        steps: 1,
      };
    case 'stage_1_2':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'waves',
        icon: 'wave',
        text: '몰려오는 적 처치',
        cur: Math.max(1, Math.min(3, Math.round(p * 3) || 1)),
        goal: 3,
        step: 1,
        steps: 2,
      };
    case 'stage_1_3':
      return {
        id: 'purify_crack',
        icon: 'crack',
        text: '균열 정화',
        cur: Math.round(p * 3),
        goal: 3,
        step: 1,
        steps: 1,
      };
    case 'stage_1_4':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'runes',
        icon: 'rune',
        text: '룬 활성화',
        cur: Math.round(p * 4),
        goal: 4,
        step: 1,
        steps: 2,
      };
    case 'stage_1_5':
      if (p >= 0.9) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 3, steps: 3 };
      }
      if (p >= 0.75) {
        return { id: 'frost_bear', icon: 'bear', text: '서리 곰 처치', step: 2, steps: 3 };
      }
      return {
        id: 'lamps',
        icon: 'lamp',
        text: '수정 등불 밝히기',
        cur: Math.min(3, Math.round(p * 4)),
        goal: 3,
        step: 1,
        steps: 3,
      };
    case 'stage_1_6':
      if (p >= 1 && (!hud.boss || hud.boss.hp <= 0)) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'boss_knight',
        icon: 'boss',
        text: '잠든 기사 처치',
        percent: bossPct,
        step: 1,
        steps: 2,
      };
    case 'stage_2_1':
      return {
        id: 'waves',
        icon: 'wave',
        text: '웨이브 돌파',
        cur: Math.max(1, Math.min(5, Math.round(p * 5) || 1)),
        goal: 5,
        step: 1,
        steps: 1,
      };
    case 'stage_2_2':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'relays',
        icon: 'relay',
        text: '중계기 파괴',
        cur: Math.round(p * 3),
        goal: 3,
        step: 1,
        steps: 2,
      };
    case 'stage_2_3':
      if (p >= 1) {
        return { id: 'clear_enemies', icon: 'wave', text: '남은 적 처치', step: 2, steps: 3 };
      }
      return {
        id: 'survive',
        icon: 'timer',
        text: '버티기',
        timerMs: Math.max(0, Math.ceil(80 * (1 - p)) * 1000),
        step: 1,
        steps: 3,
      };
    case 'stage_2_4':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'waves',
        icon: 'wave',
        text: '웨이브 돌파',
        cur: Math.min(4, Math.round(p * 4) + 1),
        goal: 4,
        step: 1,
        steps: 2,
      };
    case 'stage_2_5':
      if (p >= 1 && (!hud.boss || hud.boss.hp <= 0)) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'boss_golem',
        icon: 'boss',
        text: '서버 골렘 처치',
        percent: bossPct,
        step: 1,
        steps: 2,
      };
    case 'stage_3_1':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'waves',
        icon: 'wave',
        text: '웨이브 돌파',
        cur: Math.max(1, Math.min(3, Math.round(p * 3) || 1)),
        goal: 3,
        step: 1,
        steps: 2,
      };
    case 'stage_3_2':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'shards',
        icon: 'key',
        text: '데이터 조각 모으기',
        cur: Math.round(p * 10),
        goal: 10,
        step: 1,
        steps: 2,
      };
    case 'stage_3_3':
      if (p >= 1) {
        return { id: 'purify_crack', icon: 'crack', text: '균열 정화', step: 2, steps: 2 };
      }
      return {
        id: 'scanner',
        icon: 'scanner',
        text: '스캐너 지키기',
        percent: Math.floor(p * 100),
        step: 1,
        steps: 2,
      };
    case 'stage_4_1':
      return {
        id: 'clear_rooms',
        icon: 'room',
        text: '방 정리',
        cur: hud.quest?.cur ?? 0,
        goal: hud.quest?.goal ?? 3,
        step: 1,
        steps: 2,
      };
    case 'stage_4_2':
      return {
        id: 'catch_bugs',
        icon: 'bug',
        text: '버그 잡기',
        cur: hud.quest?.cur ?? 0,
        goal: hud.quest?.goal ?? 100,
        step: 1,
        steps: 2,
      };
    case 'stage_4_3':
      return {
        id: 'coin_keys',
        icon: 'coin_key',
        text: '코인 키 모으기',
        cur: hud.quest?.cur ?? 0,
        goal: hud.quest?.goal ?? 4,
        timerMs: typeof hud.quest?.timer === 'number' ? hud.quest.timer : null,
        step: 1,
        steps: 2,
      };
    case 'stage_4_4':
      return {
        id: 'floors',
        icon: 'floor',
        text: '층 돌파',
        cur: hud.quest?.cur ?? 0,
        goal: hud.quest?.goal ?? 3,
        timerMs: typeof hud.quest?.timer === 'number' ? hud.quest.timer : null,
        step: 1,
        steps: 2,
      };
    case 'stage_4_5':
      return {
        id: 'boss_gameover',
        icon: 'boss',
        text: 'GAME OVER 처치',
        cur: hud.quest?.kind === 'boss' ? hud.quest.cur : null,
        goal: hud.quest?.kind === 'boss' ? hud.quest.goal : null,
        percent: hud.boss ? bossPct : hud.quest ? null : bossPct,
        step: 1,
        steps: 2,
      };
    default:
      if (hud.quest) {
        const q = hud.quest;
        const map: Record<typeof q.kind, { icon: ObjectiveIconId; text: string }> = {
          clearRooms: { icon: 'room', text: '방 정리' },
          kills: { icon: 'bug', text: '버그 잡기' },
          keys: { icon: 'coin_key', text: '코인 키 모으기' },
          floors: { icon: 'floor', text: '층 돌파' },
          boss: { icon: 'boss', text: '보스 추격' },
        };
        const m = map[q.kind];
        return {
          id: q.kind,
          icon: m.icon,
          text: m.text,
          cur: q.cur,
          goal: q.goal,
          timerMs: typeof q.timer === 'number' ? q.timer : null,
          step: 1,
          steps: 1,
        };
      }
      return null;
  }
}

/** Codex가 assets/ui/objective/<id>.png를 넣기 전에도 깨지지 않는 도트 자리 표시 아이콘 */
function FallbackObjectiveSvg({ icon }: { icon: string }) {
  switch (icon) {
    case 'crack':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="6" y="1" width="2" height="12" fill="#000000" />
          <rect x="4" y="3" width="6" height="8" fill="#000000" />
          <rect x="6" y="2" width="2" height="4" fill="#E41A2E" />
          <rect x="5" y="5" width="4" height="3" fill="#FF3D5A" />
          <rect x="6" y="8" width="2" height="4" fill="#E41A2E" />
        </svg>
      );
    case 'wave':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="2" y="10" width="2" height="2" fill="#FFD23F" />
          <rect x="4" y="8" width="2" height="2" fill="#3DF2FF" />
          <rect x="6" y="6" width="2" height="2" fill="#E8FDFF" />
          <rect x="8" y="4" width="2" height="2" fill="#3DF2FF" />
          <rect x="10" y="2" width="2" height="2" fill="#FFFFFF" />
          <rect x="3" y="7" width="3" height="1" fill="#FF3DA8" />
        </svg>
      );
    case 'key':
    case 'coin_key':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="2" y="4" width="5" height="6" fill="#FFD23F" />
          <rect x="3" y="5" width="3" height="4" fill="#131A40" />
          <rect x="7" y="6" width="5" height="2" fill="#FFD23F" />
          <rect x="9" y="8" width="1" height="2" fill="#FFD23F" />
          <rect x="11" y="8" width="1" height="2" fill="#FFD23F" />
        </svg>
      );
    case 'boss':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="3" y="2" width="8" height="7" fill="#EDEBF5" />
          <rect x="4" y="9" width="6" height="3" fill="#EDEBF5" />
          <rect x="4" y="4" width="2" height="2" fill="#FF3D5A" />
          <rect x="8" y="4" width="2" height="2" fill="#FF3D5A" />
          <rect x="6" y="7" width="2" height="1" fill="#101430" />
          <rect x="5" y="10" width="1" height="2" fill="#101430" />
          <rect x="8" y="10" width="1" height="2" fill="#101430" />
        </svg>
      );
    case 'timer':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="5" y="1" width="4" height="1" fill="#3DF2FF" />
          <rect x="3" y="3" width="8" height="9" fill="#3DF2FF" />
          <rect x="4" y="4" width="6" height="7" fill="#0B112B" />
          <rect x="6" y="5" width="1" height="3" fill="#FFD23F" />
          <rect x="7" y="7" width="2" height="1" fill="#FFD23F" />
        </svg>
      );
    case 'lamp':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="5" y="1" width="4" height="2" fill="#8A6BFF" />
          <rect x="4" y="3" width="6" height="7" fill="#3DF2FF" />
          <rect x="5" y="4" width="4" height="5" fill="#E8FDFF" />
          <rect x="5" y="10" width="4" height="2" fill="#8A6BFF" />
        </svg>
      );
    case 'rune':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="5" y="2" width="2" height="10" fill="#45E0C0" />
          <rect x="7" y="2" width="3" height="2" fill="#45E0C0" />
          <rect x="9" y="4" width="1" height="2" fill="#45E0C0" />
          <rect x="7" y="6" width="2" height="2" fill="#45E0C0" />
          <rect x="8" y="8" width="2" height="4" fill="#45E0C0" />
        </svg>
      );
    case 'relay':
    case 'scanner':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="6" y="2" width="2" height="2" fill="#FF3DA8" />
          <rect x="4" y="4" width="6" height="2" fill="#3DF2FF" />
          <rect x="6" y="6" width="2" height="5" fill="#B9C1E0" />
          <rect x="3" y="11" width="8" height="2" fill="#8A6BFF" />
        </svg>
      );
    case 'bug':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="4" y="4" width="6" height="6" fill="#FF3DA8" />
          <rect x="5" y="5" width="1" height="1" fill="#FFF" />
          <rect x="8" y="5" width="1" height="1" fill="#FFF" />
          <rect x="2" y="5" width="2" height="1" fill="#3DF2FF" />
          <rect x="10" y="5" width="2" height="1" fill="#3DF2FF" />
          <rect x="2" y="8" width="2" height="1" fill="#3DF2FF" />
          <rect x="10" y="8" width="2" height="1" fill="#3DF2FF" />
        </svg>
      );
    case 'room':
    case 'floor':
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="2" y="2" width="10" height="10" fill="#8A6BFF" />
          <rect x="3" y="3" width="8" height="8" fill="#131A40" />
          <rect x="4" y="5" width="6" height="2" fill="#3DF2FF" />
          <rect x="4" y="8" width="6" height="2" fill="#FFD23F" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 14 14" shapeRendering="crispEdges" width="24" height="24" aria-hidden="true">
          <rect x="3" y="3" width="8" height="8" fill="#FFD23F" />
          <rect x="5" y="5" width="4" height="4" fill="#FF3DA8" />
        </svg>
      );
  }
}

function ObjectiveIcon({ icon }: { icon: string }) {
  const [failed, setFailed] = useState(false);
  const src56 = getObjectiveIconUrl(icon);
  const src28 = getObjectiveIconUrl(`${icon}@28`);

  useEffect(() => {
    setFailed(false);
  }, [src56]);

  if (failed) {
    return (
      <span className="rt-obj__icon-fallback" data-testid="objective-icon-fallback" data-icon={icon}>
        <FallbackObjectiveSvg icon={icon} />
      </span>
    );
  }

  return (
    <img
      src={src56}
      srcSet={`${src28} 1x, ${src56} 2x`}
      alt=""
      width={28}
      height={28}
      className="rt-shop-pixel-icon rt-obj__icon-img"
      data-testid="objective-icon-img"
      data-icon={icon}
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

export interface StageObjectivePanelProps {
  objective: StageObjectiveSnapshot | null;
  variant: 'mobile' | 'pc';
  questLostFloat?: boolean;
  testId?: string;
}

/**
 * 전투 상단(모바일 BattleTopBar) · 오른쪽 위(PC PcBattleHud) 공용 스테이지 목표 칸.
 * - 숫자 증가: 0.3초 살짝 확대 + 아이콘 반짝 (효과음 없음)
 * - 단계 전환: 0.5초 노란 "완료" 채움 -> 새 문구 올라옴 (효과음 없음)
 * - 정화 단계: 검정+빨강 테두리 1회 깜빡임
 */
export function StageObjectivePanel({
  objective,
  variant,
  questLostFloat = false,
  testId,
}: StageObjectivePanelProps) {
  const [bump, setBump] = useState(false);
  const [stepAnim, setStepAnim] = useState(false);
  const [purifyFlash, setPurifyFlash] = useState(false);

  const prevRef = useRef<{
    id: string;
    step: number;
    cur: number | null;
    percent: number | null;
    icon: string;
  } | null>(null);

  useEffect(() => {
    if (!objective) {
      prevRef.current = null;
      return;
    }

    const curStep = objective.step ?? 1;
    const curVal = typeof objective.cur === 'number' ? objective.cur : null;
    const curPct = typeof objective.percent === 'number' ? objective.percent : null;
    const prev = prevRef.current;

    prevRef.current = {
      id: objective.id,
      step: curStep,
      cur: curVal,
      percent: curPct,
      icon: objective.icon,
    };

    if (!prev) return;

    const stepChanged = prev.step !== curStep || prev.id !== objective.id;
    const timers: number[] = [];

    if (stepChanged) {
      setStepAnim(true);
      timers.push(window.setTimeout(() => setStepAnim(false), 500));

      if (objective.icon === 'crack') {
        setPurifyFlash(true);
        timers.push(window.setTimeout(() => setPurifyFlash(false), 750));
      }
    } else {
      const countIncreased = curVal !== null && prev.cur !== null && curVal > prev.cur;
      const pctChanged = curPct !== null && prev.percent !== null && curPct !== prev.percent;
      if (countIncreased || pctChanged) {
        setBump(true);
        timers.push(window.setTimeout(() => setBump(false), 300));
      }
    }

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [objective?.id, objective?.step, objective?.cur, objective?.percent, objective?.icon]);

  if (!objective) return null;

  const valueText = formatObjectiveValue(objective);
  const { blocks, filled } = computeObjectiveFillRatio(objective);
  const totalSteps = Math.max(1, objective.steps ?? 1);
  const currentStep = Math.max(1, Math.min(totalSteps, objective.step ?? 1));
  const showGauge = Boolean(valueText);
  const isPurify = objective.icon === 'crack';

  const cls = [
    'rt-step',
    'rt-obj',
    `rt-obj--${variant}`,
    isPurify ? 'is-purify' : '',
    bump ? 'is-bump' : '',
    stepAnim ? 'is-step-transition' : '',
    purifyFlash ? 'is-purify-flash' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={cls}
      role="status"
      aria-label={`스테이지 목표: ${objective.text}${valueText ? ` ${valueText}` : ''}`}
      data-testid={testId ?? (variant === 'pc' ? 'pc-quest-chip' : 'battle-objective-card')}
      data-objective-id={objective.id}
      data-objective-step={String(currentStep)}
      data-objective-steps={String(totalSteps)}
      data-bump={bump ? 'true' : undefined}
      data-step-transition={stepAnim ? 'true' : undefined}
      data-purify-flash={purifyFlash ? 'true' : undefined}
    >
      {stepAnim && (
        <span className="rt-obj__done-banner" data-testid="objective-step-complete" aria-hidden="true">
          완료
        </span>
      )}

      <div className="rt-obj__icon">
        <ObjectiveIcon icon={objective.icon} />
      </div>

      <div className="rt-obj__body">
        <div className="rt-obj__row1">
          <span
            key={`${objective.id}-${currentStep}`}
            className="rt-obj__text"
            data-testid="objective-text"
          >
            {objective.text}
          </span>

          {totalSteps >= 2 && (
            <span
              className="rt-obj__dots"
              aria-label={`단계 ${currentStep} / ${totalSteps}`}
              data-testid="objective-step-dots"
            >
              {Array.from({ length: totalSteps }, (_, idx) => {
                const stepNum = idx + 1;
                const state =
                  stepNum < currentStep ? 'done' : stepNum === currentStep ? 'current' : 'todo';
                return (
                  <i
                    key={`dot-${stepNum}`}
                    className={`rt-obj__dot rt-obj__dot--${state}`}
                    aria-hidden="true"
                  />
                );
              })}
            </span>
          )}
        </div>

        {showGauge && (
          <div className="rt-obj__row2">
            {blocks > 0 && (
              <div className="rt-obj__gauge" aria-hidden="true" data-testid="objective-gauge">
                {Array.from({ length: blocks }, (_, idx) => (
                  <i key={`blk-${idx}`} className={idx < filled ? 'is-on' : ''} />
                ))}
              </div>
            )}
            <span className="rt-arcade rt-obj__val" data-testid="objective-value">
              {valueText}
            </span>
          </div>
        )}
      </div>

      {questLostFloat && (
        <span className="rt-arcade rt-pc-quest__lost" data-testid="quest-lost-pop">
          -1
        </span>
      )}
    </div>
  );
}
