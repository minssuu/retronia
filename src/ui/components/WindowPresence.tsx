import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getReducedMotionPreferred } from '@/app/transitions/transitionRules';

/** 창이 닫힐 때 사라지는 모션 길이 (CSS의 --rt-win-exit 와 같은 값) */
export const WINDOW_EXIT_MS = 260;

type WindowPhase = 'open' | 'closing' | 'closed';

/**
 * 창이 닫힌 뒤에도 사라지는 모션이 끝날 때까지 마지막 내용을 잠시 붙잡아 둔다.
 * 닫히는 동안에는 새 데이터로 내용이 바뀌거나 비지 않는다.
 */
export function useClosingContent<T>(
  open: boolean,
  content: T,
  exitMs = WINDOW_EXIT_MS,
): { phase: WindowPhase; content: T } {
  const [phase, setPhase] = useState<WindowPhase>(open ? 'open' : 'closed');
  const lastRef = useRef(content);
  if (open) lastRef.current = content;

  let current = phase;
  if (open && phase !== 'open') current = 'open';
  else if (!open && phase === 'open') current = 'closing';
  if (current !== phase) setPhase(current);

  useEffect(() => {
    if (phase !== 'closing') return;
    const timer = setTimeout(() => setPhase('closed'), getReducedMotionPreferred() ? 0 : exitMs);
    return () => clearTimeout(timer);
  }, [phase, exitMs]);

  return { phase: current, content: current === 'closing' ? lastRef.current : content };
}

export interface WindowPresenceProps {
  open: boolean;
  exitMs?: number;
  children: ReactNode;
}

/** 열릴 때만 그리는 창을 감싸서, 닫힐 때도 자연스럽게 사라지게 한다. 모션은 components.css 의 [data-win] 참고. */
export function WindowPresence({ open, exitMs, children }: WindowPresenceProps) {
  const { phase, content } = useClosingContent<ReactNode>(open, children, exitMs);
  if (phase === 'closed') return null;
  const closing = phase === 'closing';
  return (
    <div className="rt-win" data-win={phase} inert={closing} aria-hidden={closing || undefined}>
      {content}
    </div>
  );
}
