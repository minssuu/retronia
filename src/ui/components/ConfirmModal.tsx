import { useCallback, useEffect, useId } from 'react';
import { playUiSfx, type SfxId } from '@/app/audio';
import { Button } from './Button';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  confirmSfx?: SfxId | 'none';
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
  confirmSfx = 'tap',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const titleId = useId();
  const descId = useId();

  const handleDismiss = useCallback(() => {
    if (loading) return;
    playUiSfx('back');
    onCancel();
  }, [loading, onCancel]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, handleDismiss]);

  return (
    <>
      <div
        className={`rt-backdrop ${open ? 'rt-backdrop--open' : ''}`.trim()}
        onClick={handleDismiss}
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
            <Button variant="default" sfx="back" onClick={onCancel} disabled={loading}>
              {cancelLabel}
            </Button>
            <Button
              variant={danger ? 'danger' : 'primary'}
              sfx={confirmSfx}
              onClick={onConfirm}
              loading={loading}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
