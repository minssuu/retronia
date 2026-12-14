import { useEffect, useId } from 'react';
import { Button } from './Button';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = '확인',
  cancelLabel = '취소',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onCancel]);

  return (
    <>
      <div
        className={`rt-backdrop ${open ? 'rt-backdrop--open' : ''}`.trim()}
        onClick={() => !loading && onCancel()}
        aria-hidden="true"
      />
      <div
        className={`rt-modal-layer ${open ? 'rt-modal-layer--open' : ''}`.trim()}
        aria-hidden={!open}
      >
        <div
          role="alertdialog"
          aria-modal={open ? 'true' : undefined}
          aria-labelledby={titleId}
          aria-describedby={descId}
          className="rt-step rt-glass rt-modal"
        >
          <h2 id={titleId} className="rt-modal__title">
            {title}
          </h2>
          <p id={descId} className="rt-modal__desc">
            {description}
          </p>
          <div className="rt-modal__actions">
            <Button variant="default" onClick={onCancel} disabled={loading}>
              {cancelLabel}
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
