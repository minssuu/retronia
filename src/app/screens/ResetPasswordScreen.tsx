import { useState, type FormEvent } from 'react';
import {
  authService,
  validatePassword,
  type AuthService,
  type RecoveryTokens,
} from '@/services';
import { Button, CyberBackground, GlassPanel, useToast } from '@/ui/components';
import type { RoutePath } from '@/app/router';

export interface ResetPasswordScreenProps {
  service?: AuthService;
  recoveryTokens: RecoveryTokens | null;
  onComplete: () => void;
  onNavigate: (route: RoutePath) => void;
}

export function ResetPasswordScreen({
  service = authService,
  recoveryTokens,
  onComplete,
  onNavigate,
}: ResetPasswordScreenProps) {
  const { showToast } = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const pErr = validatePassword(password);
    const cErr = confirm !== password ? '비밀번호가 서로 일치하지 않아요.' : null;
    setPasswordError(pErr);
    setConfirmError(cErr);
    setFormError(null);
    if (pErr || cErr) return;

    setSubmitting(true);
    try {
      const result = await service.updatePassword(password, recoveryTokens?.accessToken);
      if (!result.ok) {
        setFormError(result.error.message);
        return;
      }
      showToast('비밀번호가 변경되었어요. 새 비밀번호로 로그인해 주세요.', 'success', 3000);
      onComplete();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="rt-screen" aria-label="새 비밀번호 설정 화면">
      <CyberBackground />
      <div className="rt-screen__scroll rt-screen__scroll--centered">
        <header className="rt-login-brand">
          <span className="rt-login-brand__eyebrow rt-arcade">PASSWORD RECOVERY</span>
          <h1 className="rt-login-brand__title rt-arcade">RETRONiA</h1>
          <p className="rt-login-brand__subtitle">새 비밀번호를 설정해 주세요</p>
        </header>

        <GlassPanel holo className="rt-login-card">
          <form onSubmit={handleSubmit} noValidate className="rt-card-stack">
            {formError && (
              <div className="rt-alert-error" role="alert">
                {formError}
              </div>
            )}

            <div className="rt-field">
              <label htmlFor="recovery-new-password" className="rt-field__label">
                새 비밀번호
              </label>
              <input
                id="recovery-new-password"
                type="password"
                autoComplete="new-password"
                placeholder="8자 이상 입력"
                value={password}
                disabled={submitting}
                className={`rt-step rt-field__input ${passwordError ? 'rt-field__input--error' : ''}`.trim()}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
              />
              {passwordError && (
                <p className="rt-field__error" role="alert">
                  {passwordError}
                </p>
              )}
            </div>

            <div className="rt-field">
              <label htmlFor="recovery-confirm-password" className="rt-field__label">
                새 비밀번호 확인
              </label>
              <input
                id="recovery-confirm-password"
                type="password"
                autoComplete="new-password"
                placeholder="새 비밀번호를 한 번 더 입력"
                value={confirm}
                disabled={submitting}
                className={`rt-step rt-field__input ${confirmError ? 'rt-field__input--error' : ''}`.trim()}
                onChange={(e) => {
                  setConfirm(e.target.value);
                  if (confirmError) setConfirmError(null);
                }}
              />
              {confirmError && (
                <p className="rt-field__error" role="alert">
                  {confirmError}
                </p>
              )}
            </div>

            <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
              비밀번호 변경하기
            </Button>

            <Button variant="ghost" fullWidth onClick={() => onNavigate('/login')}>
              로그인 화면으로 돌아가기
            </Button>
          </form>
        </GlassPanel>
      </div>
    </main>
  );
}
