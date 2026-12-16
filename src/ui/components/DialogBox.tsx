import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { TOKENS } from '@/ui/tokens';

export type DialogBoxTone = 'default' | 'system' | 'narration' | 'glitch';

export interface DialogBoxProps {
  /** 이름표 텍스트. system·narration처럼 이름표가 필요 없으면 null/undefined 전달 */
  speakerName?: string | null;
  speakerColor?: string;
  /** 우측 상단 보조 오락실 태그 (예: CH.01 · LOG) */
  metaLabel?: string | null;
  tone?: DialogBoxTone;
  /** P1 초상 표정 자리. 이미지가 없으면 비어 있는 슬롯 속성만 유지 */
  expression?: string;
  portraitUrl?: string | null;
  text: string;
  speedMs?: number;
  showIndicator?: boolean;
  /** 인디케이터 문구 (기본 'TAP ▼', 튜토리얼에서는 'CTRL / 공격 ▼' 등) */
  indicatorLabel?: string;
  /** true이면 대화창 탭으로 넘어가지 않고 외부 입력(Ctrl/공격 버튼)으로만 진행 */
  requireExternalAdvance?: boolean;
  onNext?: () => void;
  className?: string;
}

export function DialogBox({
  speakerName,
  speakerColor = TOKENS.color.accentCyan,
  metaLabel = null,
  tone = 'default',
  expression,
  portraitUrl = null,
  text,
  speedMs = TOKENS.motion.typewriterMs,
  showIndicator = true,
  indicatorLabel = 'TAP ▼',
  requireExternalAdvance = false,
  onNext,
  className = '',
}: DialogBoxProps) {
  const [visibleCount, setVisibleCount] = useState(() => (speedMs <= 0 ? text.length : 0));

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (speedMs <= 0 || prefersReduced) {
      setVisibleCount(text.length);
      return;
    }

    setVisibleCount(0);
    if (text.length === 0) return;

    const timer = window.setInterval(() => {
      setVisibleCount((prev) => {
        const next = prev + 1;
        if (next >= text.length) {
          window.clearInterval(timer);
        }
        return Math.min(next, text.length);
      });
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [text, speedMs]);

  const isComplete = visibleCount >= text.length;

  const handleClick = () => {
    if (!isComplete) {
      setVisibleCount(text.length);
      return;
    }
    if (requireExternalAdvance) return;
    onNext?.();
  };

  // 스페이스바로 넘기기 (PC 테스트). 외부 키 전용(requireExternalAdvance)이면 스페이스 무시.
  const clickRef = useRef(handleClick);
  clickRef.current = handleClick;
  useEffect(() => {
    if (!onNext || requireExternalAdvance) return;
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e.target)) return;
      e.preventDefault();
      if (!e.repeat) clickRef.current();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e.target)) e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [onNext, requireExternalAdvance]);

  const hasNameTag = Boolean(speakerName && speakerName.trim().length > 0);
  const toneClass = tone === 'default' ? '' : `rt-dialog--${tone}`;
  const ariaSpeaker = hasNameTag ? `${speakerName} 대사` : '내레이션';

  return (
    <button
      type="button"
      className={`rt-dialog ${toneClass} ${!hasNameTag ? 'rt-dialog--no-tag' : ''} ${className}`.trim()}
      style={{ '--rt-dialog-color': speakerColor } as CSSProperties}
      data-tone={tone}
      data-expression={expression ?? undefined}
      onClick={handleClick}
      aria-label={`${ariaSpeaker}: ${isComplete ? '다음으로 넘기기' : '전체 보기'}`}
    >
      <span className="rt-step rt-holo rt-dialog__frame">
        <span className="rt-step rt-glass rt-dialog__inner">
          {(hasNameTag || metaLabel) && (
            <span className="rt-dialog__header">
              {hasNameTag && (
                <span
                  className={`rt-dialog__tag ${tone === 'glitch' ? 'rt-dialog__tag--glitch' : ''}`.trim()}
                  data-text={speakerName ?? undefined}
                >
                  {speakerName}
                </span>
              )}
              <span className="rt-dialog__rule" aria-hidden="true" />
              {metaLabel && <span className="rt-dialog__meta rt-arcade">{metaLabel}</span>}
            </span>
          )}

          {portraitUrl && (
            <span className="rt-dialog__portrait" aria-hidden="true">
              <img src={portraitUrl} alt="" />
            </span>
          )}

          <p className={`rt-dialog__text ${tone === 'system' ? 'rt-mono' : ''}`.trim()}>
            {text.slice(0, visibleCount)}
          </p>

          {showIndicator && isComplete && (
            <span className="rt-dialog__next rt-arcade" aria-hidden="true">
              {indicatorLabel}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}
