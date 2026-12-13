import { useEffect, useState, type CSSProperties } from 'react';
import { TOKENS } from '@/ui/tokens';

export type DialogBoxTone = 'default' | 'system' | 'narration' | 'glitch';

export interface DialogBoxProps {
  /** 이름표 텍스트. system·narration처럼 이름표가 필요 없으면 null/undefined 전달 */
  speakerName?: string | null;
  speakerColor?: string;
  tone?: DialogBoxTone;
  /** P1 초상 표정 자리. 이미지가 없으면 비어 있는 슬롯 속성만 유지 */
  expression?: string;
  portraitUrl?: string | null;
  text: string;
  speedMs?: number;
  showIndicator?: boolean;
  onNext?: () => void;
  className?: string;
}

export function DialogBox({
  speakerName,
  speakerColor = TOKENS.color.accentCyan,
  tone = 'default',
  expression,
  portraitUrl = null,
  text,
  speedMs = TOKENS.motion.typewriterMs,
  showIndicator = true,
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
    onNext?.();
  };

  const hasNameTag = Boolean(speakerName && speakerName.trim().length > 0);
  const toneClass = tone === 'default' ? '' : `rt-dialog--${tone}`;
  const ariaSpeaker = hasNameTag ? `${speakerName} 대사` : '내레이션';

  return (
    <button
      type="button"
      className={`rt-glass rt-dialog ${toneClass} ${!hasNameTag ? 'rt-dialog--no-tag' : ''} ${className}`.trim()}
      style={{ '--rt-dialog-color': speakerColor } as CSSProperties}
      data-tone={tone}
      data-expression={expression ?? undefined}
      onClick={handleClick}
      aria-label={`${ariaSpeaker}: ${isComplete ? '다음으로 넘기기' : '전체 보기'}`}
    >
      {hasNameTag && (
        <span
          className={`rt-dialog__tag ${tone === 'glitch' ? 'rt-dialog__tag--glitch' : ''}`.trim()}
          data-text={speakerName ?? undefined}
        >
          {speakerName}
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
        <span className="rt-dialog__next" aria-hidden="true">
          ▼
        </span>
      )}
    </button>
  );
}
