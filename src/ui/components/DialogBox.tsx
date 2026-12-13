import { useEffect, useState, type CSSProperties } from 'react';
import { TOKENS } from '@/ui/tokens';

export interface DialogBoxProps {
  speakerName: string;
  speakerColor?: string;
  text: string;
  speedMs?: number;
  showIndicator?: boolean;
  onNext?: () => void;
  className?: string;
}

export function DialogBox({
  speakerName,
  speakerColor = TOKENS.color.accentCyan,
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

  return (
    <button
      type="button"
      className={`rt-glass rt-dialog ${className}`.trim()}
      style={{ '--rt-dialog-color': speakerColor } as CSSProperties}
      onClick={handleClick}
      aria-label={`${speakerName} 대사: ${isComplete ? '다음으로 넘기기' : '전체 보기'}`}
    >
      <span className="rt-dialog__tag">{speakerName}</span>
      <p className="rt-dialog__text">{text.slice(0, visibleCount)}</p>
      {showIndicator && isComplete && (
        <span className="rt-dialog__next" aria-hidden="true">
          ▼
        </span>
      )}
    </button>
  );
}
