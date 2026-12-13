export interface AuthUser {
  id: string;
  email: string;
  createdAt: string;
}

export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  refreshToken?: string;
  expiresAtMs: number;
}

export interface RecoveryTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs?: number;
}

export type AuthErrorCode =
  | 'INVALID_EMAIL'
  | 'WEAK_PASSWORD'
  | 'PASSWORD_MISMATCH'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_ALREADY_EXISTS'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export interface AuthError {
  code: AuthErrorCode;
  message: string;
  status?: number;
}

export type AuthResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AuthError };

export interface AuthService {
  readonly mode: 'mock' | 'supabase';
  signIn(email: string, password: string): Promise<AuthResult<AuthSession>>;
  signUp(email: string, password: string): Promise<AuthResult<AuthSession>>;
  requestPasswordReset(email: string): Promise<AuthResult<{ message: string }>>;
  updatePassword(newPassword: string, recoveryToken?: string): Promise<AuthResult<void>>;
  refreshSession(): Promise<AuthResult<AuthSession>>;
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

/**
 * Supabase 비밀번호 재설정 메일 리디렉트 해시(`#access_token=...&type=recovery`)를 파싱합니다.
 */
export function parseRecoveryFromHash(rawHash: string): RecoveryTokens | null {
  const cleaned = rawHash.replace(/^#/, '');
  if (!cleaned || cleaned.startsWith('/')) return null;
  const params = new URLSearchParams(cleaned);
  if (params.get('type') !== 'recovery') return null;
  const accessToken = params.get('access_token')?.trim();
  if (!accessToken) return null;
  const refreshToken = params.get('refresh_token')?.trim() || undefined;
  const expiresInSec = Number(params.get('expires_in') || 0);
  return {
    accessToken,
    refreshToken,
    expiresAtMs: expiresInSec > 0 ? Date.now() + expiresInSec * 1000 : undefined,
  };
}

const MOCK_STORAGE_KEY = 'retronia_mock_session_v1';

/**
 * 환경변수 미설정(로컬 개발·테스트) 시 사용되는 모의 인증 구현체.
 * - 새로고침 후 세션 유지를 위해 localStorage(폴백 sessionStorage)에 저장.
 * - 테스트 전용 오류 트리거:
 *   - `fail@retronia.test`: INVALID_CREDENTIALS
 *   - `taken@retronia.test`: EMAIL_ALREADY_EXISTS
 *   - `offline@retronia.test`: NETWORK_ERROR
 *   - `limit@retronia.test`: RATE_LIMITED (429)
 */
export class FakeAuthService implements AuthService {
  readonly mode = 'mock' as const;
  private delayMs: number;
  private currentSession: AuthSession | null = null;

  constructor(delayMs = 350) {
    this.delayMs = delayMs;
    this.currentSession = this.readStoredSession();
  }

  private wait(): Promise<void> {
    if (this.delayMs <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      globalThis.setTimeout(resolve, this.delayMs);
    });
  }

  private getStorage(): Storage | null {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch {
      // ignore
    }
    try {
      if (typeof sessionStorage !== 'undefined') return sessionStorage;
    } catch {
      // ignore
    }
    return null;
  }

  private readStoredSession(): AuthSession | null {
    try {
      const storage = this.getStorage();
      const raw = storage?.getItem(MOCK_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  private persistSession(session: AuthSession | null): void {
    this.currentSession = session;
    try {
      const storage = this.getStorage();
      if (!storage) return;
      if (session) {
        storage.setItem(MOCK_STORAGE_KEY, JSON.stringify(session));
      } else {
        storage.removeItem(MOCK_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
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
      refreshToken: `mock_refresh_${now}`,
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

    if (email.trim().toLowerCase() === 'limit@retronia.test') {
      return {
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          status: 429,
          message: '재설정 메일 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
        },
      };
    }

    return {
      ok: true,
      data: {
        message: `${email.trim()} 주소로 재설정 안내를 준비했어요. (현재 모의 인증 모드)`,
      },
    };
  }

  async updatePassword(newPassword: string): Promise<AuthResult<void>> {
    const err = validatePassword(newPassword);
    if (err) {
      return { ok: false, error: { code: 'WEAK_PASSWORD', message: err } };
    }
    await this.wait();
    return { ok: true, data: undefined };
  }

  async refreshSession(): Promise<AuthResult<AuthSession>> {
    if (!this.currentSession) {
      return {
        ok: false,
        error: { code: 'UNAUTHORIZED', message: '로그인 세션이 없어요.' },
      };
    }
    const refreshed: AuthSession = {
      ...this.currentSession,
      expiresAtMs: Date.now() + 3600_000,
    };
    this.persistSession(refreshed);
    return { ok: true, data: refreshed };
  }

  async signOut(): Promise<AuthResult<void>> {
    this.persistSession(null);
    return { ok: true, data: undefined };
  }

  async getSession(): Promise<AuthSession | null> {
    if (!this.currentSession) {
      this.currentSession = this.readStoredSession();
    }
    return this.currentSession;
  }
}
