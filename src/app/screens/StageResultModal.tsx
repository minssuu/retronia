import { useEffect } from 'react';
import { playUiSfx } from '@/app/audio/sfxSynth';
import { formatClock, type StageStarResult } from '@/app/stageStars';

/** 12x12 격자 픽셀 별 (시안 _mockup/clear 와 동일) */
const STAR_PATH = (() => {
  const rows: Array<Array<[number, number]>> = [
    [[6, 6]], [[6, 6]], [[5, 7]], [[5, 7]], [[0, 12]], [[1, 11]], [[2, 10]], [[3, 9]], [[3, 9]],
    [[2, 5], [7, 10]], [[2, 4], [8, 10]], [[1, 3], [9, 11]], [[1, 2], [10, 11]],
  ];
  return rows
    .flatMap((segs, y) => segs.map(([a, b]) => `M${a} ${y}h${b - a + 1}v1h-${b - a + 1}z`))
    .join('');
})();

function PixelStar({ on, big, delayMs }: { on: boolean; big?: boolean; delayMs: number }) {
  return (
    <svg
      className={`rt-sr-star${big ? ' rt-sr-star--big' : ''}${on ? ' is-on' : ''}`}
      viewBox="-0.5 -0.5 14 14"
      shapeRendering="crispEdges"
      style={{ animationDelay: `${delayMs}ms` }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rt-sr-star-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6b0" />
          <stop offset=".45" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#e08a12" />
        </linearGradient>
      </defs>
      <path d={STAR_PATH} fill={on ? 'url(#rt-sr-star-g)' : '#1b2148'} />
    </svg>
  );
}

const COMPANION_NAMES: Record<string, string> = { log: '로그', crack: '크랙', tilt: '틸트', cache: '캐시' };

export interface StageResultModalProps {
  outcome: 'clear' | 'fail';
  /** "ZONE 01 · 1-2 눈 절벽" */
  stageLabel: string;
  star: StageStarResult;
  currency: number;
  ap: number;
  affection: Partial<Record<string, number>>;
  bonusAp: number;
  isRepeatClear: boolean;
  /** 실패 시 진행 표시 (예: "WAVE 2 / 3") */
  progressLabel?: string | null;
  nextLabel?: string | null;
  onRetry: () => void;
  onField: () => void;
  onNext?: () => void;
  onHome: () => void;
  onUpgrade: () => void;
}

const STAR_DELAYS = [380, 640, 900] as const;

export function StageResultModal(props: StageResultModalProps) {
  const { outcome, star } = props;
  const clear = outcome === 'clear';

  useEffect(() => {
    if (!clear) {
      playUiSfx('deny');
      return;
    }
    const timers = STAR_DELAYS.slice(0, star.stars).map((ms: number) =>
      window.setTimeout(() => playUiSfx('select'), ms + 120),
    );
    if (props.bonusAp > 0) {
      timers.push(window.setTimeout(() => playUiSfx('reward'), STAR_DELAYS[2] + 500));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
    // 결과창은 한 번 뜨고 값이 바뀌지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const affectionEntries = Object.entries(props.affection).filter(
    ([, v]) => typeof v === 'number' && v > 0,
  ) as Array<[string, number]>;
  const firstAffection = affectionEntries[0];

  const cleared = { ok: star.cleared, label: '스테이지 클리어', value: null as string | null };
  const maxCracks = star.rule.maxCracks;
  const conds = maxCracks ? [
    cleared,
    { ok: star.hpOk, label: `균열 ${maxCracks[0]}개 넘기지 않기`, value: `최대 ${star.cracksMax ?? 0}개` },
    { ok: star.timeOk, label: `균열 ${maxCracks[1]}개 넘기지 않기`, value: `최대 ${star.cracksMax ?? 0}개` },
  ] : [
    cleared,
    {
      ok: star.hpOk,
      label: `남은 체력 ${Math.round(star.rule.hpRatio * 100)}% 이상`,
      value: `${Math.round(star.hpRatio * 100)}%`,
    },
    {
      ok: star.timeOk,
      label: `${formatClock(star.rule.timeSec * 1000)} 안에 클리어`,
      value: formatClock(star.activeMs),
    },
  ];

  return (
    <div
      className={`rt-sr${clear ? ' rt-sr--clear' : ' rt-sr--fail'}`}
      role="dialog"
      aria-modal="true"
      aria-label={clear ? '스테이지 클리어' : '스테이지 실패'}
      data-testid="stage-result"
    >
      <div className="rt-sr__dim" />
      {clear ? <div className="rt-sr__rays" /> : <div className="rt-sr__glitch" aria-hidden="true" />}
      <div className="rt-sr__card">
        <div className="rt-sr__inner">
          <div className="rt-sr__tag">{props.stageLabel}</div>
          <h2 className="rt-sr__title">
            STAGE
            <br />
            {clear ? 'CLEAR!' : 'FAILED'}
          </h2>

          {!clear && (
            <>
              <p className="rt-sr__sub">{maxCracks ? '균열이 너무 많이 열렸어요' : '루시드가 쓰러졌어요'}</p>
              <div className="rt-sr__time">
                {props.progressLabel ? <span>{props.progressLabel}</span> : null}
                <span>
                  시간 <b>{formatClock(star.activeMs)}</b>
                </span>
              </div>
            </>
          )}

          <div className="rt-sr__stars">
            <PixelStar on={clear && star.stars >= 1} delayMs={STAR_DELAYS[0]} />
            <PixelStar on={clear && star.stars >= 2} big delayMs={STAR_DELAYS[1]} />
            <PixelStar on={clear && star.stars >= 3} delayMs={STAR_DELAYS[2]} />
          </div>

          {clear && (
            <>
              <div className="rt-sr__conds">
                {conds.map((c) => (
                  <div key={c.label} className={`rt-sr__cond${c.ok ? '' : ' is-no'}`}>
                    <span className="rt-sr__ck">{c.ok ? '✓' : '✗'}</span>
                    {c.label}
                    {c.value ? <span className="rt-sr__v">{c.value}</span> : null}
                  </div>
                ))}
              </div>
              <div className={`rt-sr__rew${firstAffection ? '' : ' rt-sr__rew--2'}`}>
                <div className="rt-sr__rw">
                  <span>코인</span>
                  <b>+{props.currency}</b>
                </div>
                <div className="rt-sr__rw">
                  <span>AP</span>
                  <b>+{props.ap}</b>
                </div>
                {firstAffection ? (
                  <div className="rt-sr__rw">
                    <span>{COMPANION_NAMES[firstAffection[0]] ?? firstAffection[0]} 호감</span>
                    <b>+{firstAffection[1]}</b>
                  </div>
                ) : null}
              </div>
              {props.bonusAp > 0 ? (
                <div className="rt-sr__bonus">
                  <i>★★★</i>첫 별 3개 보너스 AP +{props.bonusAp}
                </div>
              ) : (
                <p className="rt-sr__hint">
                  {props.isRepeatClear
                    ? star.stars >= 3
                      ? '이미 클리어한 스테이지 · 처치 코인만 지급'
                      : '별 3개를 모으면 보너스 AP +1'
                    : star.stars >= 3
                      ? '별 3개 달성!'
                      : '별 3개를 모으면 보너스 AP +1'}
                </p>
              )}
            </>
          )}

          {!clear && <p className="rt-sr__hint">{maxCracks ? '균열이 열리면 다가가서 공격 버튼으로 정화해 주세요' : '강화 탭에서 스킬을 올리고 다시 도전해 보세요'}</p>}

          <div className="rt-sr__btns">
            {clear ? (
              <>
                <button type="button" className="rt-sr__b" onClick={props.onRetry}>
                  재도전
                </button>
                <button type="button" className="rt-sr__b" onClick={props.onField}>
                  필드로
                </button>
                {props.onNext && props.nextLabel ? (
                  <button type="button" className="rt-sr__b is-primary" onClick={props.onNext}>
                    다음 ▶ {props.nextLabel}
                  </button>
                ) : (
                  <button type="button" className="rt-sr__b is-primary" onClick={props.onHome}>
                    메인홈
                  </button>
                )}
              </>
            ) : (
              <>
                <button type="button" className="rt-sr__b" onClick={props.onUpgrade}>
                  강화
                </button>
                <button type="button" className="rt-sr__b" onClick={props.onField}>
                  필드로
                </button>
                <button type="button" className="rt-sr__b is-primary" onClick={props.onRetry}>
                  재도전
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
