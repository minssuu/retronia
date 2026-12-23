import { useCallback, useEffect, useId, type ReactNode } from 'react';
import { playUiSfx } from '@/app/audio';
import { useClosingContent } from './WindowPresence';

export interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  hideCloseButton?: boolean;
  children: ReactNode;
}

export function BottomSheet({
  open,
  title,
  onClose,
  hideCloseButton = false,
  children,
}: BottomSheetProps) {
  const titleId = useId();
  // 내려가는 동안 제목·내용이 먼저 사라지지 않게 붙잡아 둔다
  const { content: shown } = useClosingContent(open, { title, children }, 340);

  const handleClose = useCallback(() => {
    playUiSfx('back');
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, handleClose]);

  return (
    <>
      <div
        className={`rt-backdrop ${open ? 'rt-backdrop--open' : ''}`.trim()}
        onClick={handleClose}
        aria-hidden="true"
      />
      <section
        role="dialog"
        aria-modal={open ? 'true' : undefined}
        aria-labelledby={titleId}
        aria-hidden={!open}
        className={`rt-step rt-glass rt-glass--sheet rt-sheet ${open ? 'rt-sheet--open' : ''}`.trim()}
      >
        <div className="rt-sheet__grab" aria-hidden="true" />
        <header className="rt-sheet__header">
          <h2 id={titleId} className="rt-sheet__title">
            {shown.title}
          </h2>
          {!hideCloseButton && (
            <button
              type="button"
              className="rt-sheet__close"
              data-sfx-handled="true"
              onClick={handleClose}
              aria-label="닫기"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </header>
        <div className="rt-sheet__body">{shown.children}</div>
      </section>
    </>
  );
}
