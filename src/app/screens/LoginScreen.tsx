import { useState, type FormEvent } from 'react';
import {
  authService,
  getFullscreenPreference,
  isFullscreenSupported,
  isIosDevice,
  setFullscreenPreference,
  tryEnterFullscreen,
  validateEmail,
  validatePassword,
  type AuthService,
  type AuthSession,
} from '@/services';
import { BottomSheet, Button, CyberBackground, GlassPanel, useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';

export interface LoginScreenProps {
  service?: AuthService;
  onAuthenticated: (session: AuthSession, isNewAccount: boolean) => void;
  onGuestStart?: () => void;
  onNavigate: (route: RoutePath) => void;
  isDev?: boolean;
}

type AuthMode = 'signin' | 'signup';

export function LoginScreen({
  service = authService,
  onAuthenticated,
  onGuestStart,
  onNavigate,
  isDev = import.meta.env.DEV,
}: LoginScreenProps) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [fullscreenEnabled, setFullscreenEnabled] = useState<boolean>(getFullscreenPreference);

  // Password reset BottomSheet state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetEmailError, setResetEmailError] = useState<string | null>(null);
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const ios = isIosDevice();
  const canFullscreen = isFullscreenSupported();

  const clearErrors = () => {
    setEmailError(null);
    setPasswordError(null);
    setConfirmError(null);
    setFormError(null);
  };

  const handleModeChange = (nextMode: AuthMode) => {
    setMode(nextMode);
    clearErrors();
  };

  const handleToggleFullscreen = () => {
    const next = !fullscreenEnabled;
    setFullscreenEnabled(next);
    setFullscreenPreference(next);
    playUiSfx('toggle', { toggleState: next ? 'on' : 'off' });
    showToast(next ? '로그인 시 전체화면 진입이 켜졌어요.' : '로그인 시 전체화면 진입이 꺼졌어요.');
  };

  const handleGuestStart = () => {
    if (submitting) return;
    if (fullscreenEnabled && canFullscreen) {
      void tryEnterFullscreen();
    }
    onGuestStart?.();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    const cErr =
      mode === 'signup' && passwordConfirm !== password
        ? '비밀번호가 서로 일치하지 않아요.'
        : null;

    setEmailError(eErr);
    setPasswordError(pErr);
    setConfirmError(cErr);
    setFormError(null);

    if (eErr || pErr || cErr) {
      playUiSfx('deny');
      return;
    }

    // Android fullscreen entry must be initiated directly from the user tap gesture
    if (fullscreenEnabled && canFullscreen) {
      void tryEnterFullscreen();
    }

    setSubmitting(true);
    try {
      const result =
        mode === 'signin'
          ? await service.signIn(email, password)
          : await service.signUp(email, password);

      if (!result.ok) {
        setFormError(result.error.message);
        playUiSfx('deny');
        return;
      }

      showToast(
        mode === 'signin' ? '레트로니아에 접속했어요.' : '가입이 완료되었어요.',
        'success',
      );
      onAuthenticated(result.data, mode === 'signup');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resetSubmitting) return;

    const err = validateEmail(resetEmail);
    setResetEmailError(err);
    if (err) return;

    setResetSubmitting(true);
    try {
      const result = await service.requestPasswordReset(resetEmail);
      if (!result.ok) {
        setResetEmailError(result.error.message);
        return;
      }
      setResetOpen(false);
      setResetEmail('');
      setResetEmailError(null);
      showToast(result.data.message, 'success', 3200);
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <main className="rt-screen" aria-label="로그인 화면">
      <CyberBackground />
      <div className="rt-screen__scroll rt-screen__scroll--centered">
        <header className="rt-login-brand">
          <span className="rt-login-brand__eyebrow rt-arcade">CYBER ACTION RPG</span>
          <h1 className="rt-login-brand__title rt-arcade">RETRONiA</h1>
          <p className="rt-login-brand__subtitle">레트로니아 · 로그인하여 이어하기</p>
        </header>

        <GlassPanel holo className="rt-login-card">
          <div className="rt-step rt-auth-tabs" role="tablist" aria-label="인증 방식 선택">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className={`rt-step rt-auth-tab ${mode === 'signin' ? 'rt-auth-tab--active' : ''}`.trim()}
              onClick={() => handleModeChange('signin')}
            >
              로그인
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={`rt-step rt-auth-tab ${mode === 'signup' ? 'rt-auth-tab--active' : ''}`.trim()}
              onClick={() => handleModeChange('signup')}
            >
              회원가입
            </button>
          </div>

          <form onSubmit={handleSubmit} noValidate className="rt-card-stack">
            {formError && (
              <div className="rt-alert-error" role="alert">
                {formError}
              </div>
            )}

            <div className="rt-field">
              <label htmlFor="auth-email" className="rt-field__label">
                이메일
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                disabled={submitting}
                aria-invalid={emailError ? 'true' : undefined}
                aria-describedby={emailError ? 'auth-email-err' : undefined}
                className={`rt-step rt-field__input ${emailError ? 'rt-field__input--error' : ''}`.trim()}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                  if (formError) setFormError(null);
                }}
              />
              {emailError && (
                <p id="auth-email-err" className="rt-field__error" role="alert">
                  {emailError}
                </p>
              )}
            </div>

            <div className="rt-field">
              <label htmlFor="auth-password" className="rt-field__label">
                비밀번호
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder="8자 이상 입력"
                value={password}
                disabled={submitting}
                aria-invalid={passwordError ? 'true' : undefined}
                aria-describedby={passwordError ? 'auth-password-err' : undefined}
                className={`rt-step rt-field__input ${passwordError ? 'rt-field__input--error' : ''}`.trim()}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                  if (formError) setFormError(null);
                }}
              />
              {passwordError && (
                <p id="auth-password-err" className="rt-field__error" role="alert">
                  {passwordError}
                </p>
              )}
            </div>

            {mode === 'signup' && (
              <div className="rt-field">
                <label htmlFor="auth-password-confirm" className="rt-field__label">
                  비밀번호 확인
                </label>
                <input
                  id="auth-password-confirm"
                  name="passwordConfirm"
                  type="password"
                  autoComplete="new-password"
                  placeholder="비밀번호를 한 번 더 입력"
                  value={passwordConfirm}
                  disabled={submitting}
                  aria-invalid={confirmError ? 'true' : undefined}
                  aria-describedby={confirmError ? 'auth-confirm-err' : undefined}
                  className={`rt-step rt-field__input ${confirmError ? 'rt-field__input--error' : ''}`.trim()}
                  onChange={(e) => {
                    setPasswordConfirm(e.target.value);
                    if (confirmError) setConfirmError(null);
                  }}
                />
                {confirmError && (
                  <p id="auth-confirm-err" className="rt-field__error" role="alert">
                    {confirmError}
                  </p>
                )}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              accent="pink"
              size="lg"
              fullWidth
              sfx="none"
              loading={submitting}
            >
              {mode === 'signin' ? '로그인' : '가입하고 시작하기'}
            </Button>
          </form>

          <div className="rt-login-links">
            <Button
              variant="ghost"
              onClick={() => {
                setResetEmail(email);
                setResetEmailError(null);
                setResetOpen(true);
              }}
            >
              비밀번호 찾기
            </Button>

            {canFullscreen && (
              <Button variant="ghost" sfx="none" onClick={handleToggleFullscreen}>
                전체화면 {fullscreenEnabled ? '켜짐' : '꺼짐'}
              </Button>
            )}
          </div>
        </GlassPanel>

        <div className="rt-guest-entry">
          <Button
            type="button"
            variant="default"
            size="lg"
            fullWidth
            sfx="none"
            disabled={submitting}
            data-testid="login-guest-btn"
            onClick={handleGuestStart}
          >
            게스트로 시작하기
          </Button>
          <p className="rt-guest-entry__note" data-testid="login-guest-note">
            게스트는 진행 데이터가 저장되지 않아요. 창을 닫거나 로그아웃하면 처음부터 시작해요.
          </p>
        </div>

        <GlassPanel variant="subtle" className="rt-install-card">
          <span className="rt-install-card__icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12" />
              <path d="M7 10l5 5 5-5" />
              <path d="M5 19h14" />
            </svg>
          </span>
          <span>
            {ios
              ? 'iOS에서는 공유 버튼 → 홈 화면에 추가를 누르면 주소창 없이 앱처럼 실행돼요.'
              : '홈 화면에 추가하면 주소창 없이 전체화면 웹앱으로 실행할 수 있어요.'}
          </span>
        </GlassPanel>

        <p className="rt-login-footnote">
          계정당 세이브 1개 · 자동저장 전용
          {service.mode === 'mock' ? ' · 현재 모의 인증 단계' : ''}
        </p>

        {isDev && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Button variant="ghost" onClick={() => onNavigate('/dev/preview')}>
              [DEV] 컴포넌트 미리보기 →
            </Button>
          </div>
        )}
      </div>

      <BottomSheet
        open={resetOpen}
        title="비밀번호 재설정"
        onClose={() => !resetSubmitting && setResetOpen(false)}
      >
        <form onSubmit={handleResetSubmit} noValidate className="rt-card-stack">
          <p style={{ margin: 0, fontSize: 13, color: 'var(--rt-text-secondary)' }}>
            가입한 이메일을 입력하면 비밀번호 재설정 링크를 보내드려요.
          </p>
          <div className="rt-field">
            <label htmlFor="reset-email" className="rt-field__label">
              재설정할 이메일
            </label>
            <input
              id="reset-email"
              type="email"
              inputMode="email"
              placeholder="you@example.com"
              value={resetEmail}
              disabled={resetSubmitting}
              className={`rt-step rt-field__input ${resetEmailError ? 'rt-field__input--error' : ''}`.trim()}
              onChange={(e) => {
                setResetEmail(e.target.value);
                if (resetEmailError) setResetEmailError(null);
              }}
            />
            {resetEmailError && (
              <p className="rt-field__error" role="alert">
                {resetEmailError}
              </p>
            )}
          </div>
          <Button type="submit" variant="primary" size="lg" fullWidth loading={resetSubmitting}>
            재설정 메일 보내기
          </Button>
        </form>
      </BottomSheet>
    </main>
  );
}
