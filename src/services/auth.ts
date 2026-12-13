export interface AuthUser {
  id: string;
  email: string;
  createdAt: string;
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  expiresAtMs: number;
}

export type AuthErrorCode =
  | 'INVALID_EMAIL'
  | 'WEAK_PASSWORD'
  | 'PASSWORD_MISMATCH'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_ALREADY_EXISTS'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export interface AuthError {
  code: AuthErrorCode;
  message: string;
}

export type AuthResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AuthError };

export interface AuthService {
  readonly mode: 'mock' | 'supabase';
  signIn(email: string, password: string): Promise<AuthResult<AuthSession>>;
  signUp(email: string, password: string): Promise<AuthResult<AuthSession>>;
  requestPasswordReset(email: string): Promise<AuthResult<{ message: string }>>;
  signOut(): Promise<AuthResult<void>>;
  getSession(): Promise<AuthSession | null>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return '이메일을 입력해 주세요.';
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return '올바른 이메일 형식이 아니에요.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return '비밀번호를 입력해 주세요.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 해요.`;
  }
  return null;
}

const MOCK_STORAGE_KEY = 'retronia_mock_session_v1';

/**
 * 실제 Supabase 연동 전 단계용 가짜 인증 구현체.
 * - 테스트 전용 오류 트리거:
 *   - `fail@retronia.test`: 로그인 실패(INVALID_CREDENTIALS)
 *   - `taken@retronia.test`: 회원가입 중복 이메일(EMAIL_ALREADY_EXISTS)
 *   - `offline@retronia.test`: 네트워크 오류(NETWORK_ERROR)
 */
export class FakeAuthService implements AuthService {
  readonly mode = 'mock' as const;
  private delayMs: number;
  private currentSession: AuthSession | null = null;

  constructor(delayMs = 450) {
    this.delayMs = delayMs;
    this.currentSession = this.readStoredSession();
  }

  private wait(): Promise<void> {
    if (this.delayMs <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      globalThis.setTimeout(resolve, this.delayMs);
    });
  }

  private readStoredSession(): AuthSession | null {
    try {
      if (typeof sessionStorage === 'undefined') return null;
      const raw = sessionStorage.getItem(MOCK_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  private persistSession(session: AuthSession | null): void {
    this.currentSession = session;
    try {
      if (typeof sessionStorage === 'undefined') return;
      if (session) {
        sessionStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(session));
      } else {
        sessionStorage.removeItem(MOCK_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota or privacy mode errors
    }
  }

  private createMockSession(email: string): AuthSession {
    const now = Date.now();
    return {
      user: {
        id: `mock_user_${email.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        email: email.trim().toLowerCase(),
        createdAt: new Date(now).toISOString(),
      },
      accessToken: `mock_token_${now}`,
      expiresAtMs: now + 3600_000,
    };
  }

  async signIn(email: string, password: string): Promise<AuthResult<AuthSession>> {
    const emailError = validateEmail(email);
    if (emailError) {
      return { ok: false, error: { code: 'INVALID_EMAIL', message: emailError } };
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      return { ok: false, error: { code: 'WEAK_PASSWORD', message: passwordError } };
    }

    await this.wait();

    const normalized = email.trim().toLowerCase();
    if (normalized === 'offline@retronia.test') {
      return {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          message: '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
        },
      };
    }
    if (normalized === 'fail@retronia.test') {
      return {
        ok: false,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: '이메일 또는 비밀번호가 맞지 않아요.',
        },
      };
    }

    const session = this.createMockSession(normalized);
    this.persistSession(session);
    return { ok: true, data: session };
  }

  async signUp(email: string, password: string): Promise<AuthResult<AuthSession>> {
    const emailError = validateEmail(email);
    if (emailError) {
      return { ok: false, error: { code: 'INVALID_EMAIL', message: emailError } };
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      return { ok: false, error: { code: 'WEAK_PASSWORD', message: passwordError } };
    }

    await this.wait();

    const normalized = email.trim().toLowerCase();
    if (normalized === 'taken@retronia.test') {
      return {
        ok: false,
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: '이미 가입된 이메일이에요. 로그인을 시도해 주세요.',
        },
      };
    }

    const session = this.createMockSession(normalized);
    this.persistSession(session);
    return { ok: true, data: session };
  }

  async requestPasswordReset(email: string): Promise<AuthResult<{ message: string }>> {
    const emailError = validateEmail(email);
    if (emailError) {
      return { ok: false, error: { code: 'INVALID_EMAIL', message: emailError } };
    }

    await this.wait();

    return {
      ok: true,
      data: {
        message: `${email.trim()} 주소로 재설정 안내를 준비했어요. (현재 모의 인증 모드)`,
      },
    };
  }

  async signOut(): Promise<AuthResult<void>> {
    this.persistSession(null);
    return { ok: true, data: undefined };
  }

  async getSession(): Promise<AuthSession | null> {
    return this.currentSession;
  }
}

export const authService: AuthService = new FakeAuthService();
