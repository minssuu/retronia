import {
  validateEmail,
  validatePassword,
  type AuthError,
  type AuthResult,
  type AuthService,
  type AuthSession,
} from './auth';

export interface SupabaseAuthConfig {
  url: string;
  anonKey: string;
  fetchFn?: typeof fetch;
  storageKey?: string;
}

interface GoTrueUserPayload {
  id: string;
  email?: string;
  created_at?: string;
}

interface GoTrueSessionPayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: GoTrueUserPayload;
  error?: string;
  error_description?: string;
  msg?: string;
  message?: string;
}

const DEFAULT_STORAGE_KEY = 'retronia_supabase_session_v1';
const REFRESH_BUFFER_MS = 60_000;

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function getRedirectUrl(): string {
  if (typeof window === 'undefined') return 'https://retronia.octopuslady.com/';
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.startsWith('/') ? base : `/${base}`;
  const withTrailing = normalizedBase.endsWith('/') ? normalizedBase : `${normalizedBase}/`;
  return `${window.location.origin}${withTrailing}`;
}

function mapSupabaseAuthError(status: number, body: GoTrueSessionPayload | null): AuthError {
  const rawMsg = (body?.msg || body?.error_description || body?.message || '').toLowerCase();

  if (status === 429 || rawMsg.includes('rate limit') || rawMsg.includes('too many')) {
    return {
      code: 'RATE_LIMITED',
      status,
      message: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
    };
  }
  if (rawMsg.includes('already registered') || rawMsg.includes('already exists')) {
    return {
      code: 'EMAIL_ALREADY_EXISTS',
      status,
      message: '이미 가입된 이메일이에요. 로그인을 시도해 주세요.',
    };
  }
  if (
    status === 400 &&
    (rawMsg.includes('invalid login') || rawMsg.includes('invalid credentials'))
  ) {
    return {
      code: 'INVALID_CREDENTIALS',
      status,
      message: '이메일 또는 비밀번호가 맞지 않아요.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      code: 'UNAUTHORIZED',
      status,
      message: '인증이 만료되었거나 권한이 없어요. 다시 로그인해 주세요.',
    };
  }
  return {
    code: 'UNKNOWN',
    status,
    message: `인증 요청에 실패했어요(HTTP ${status}). 잠시 후 다시 시도해 주세요.`,
  };
}

function toAuthSession(payload: GoTrueSessionPayload): AuthSession | null {
  if (!payload.access_token || !payload.user?.id) return null;
  const expiresAtMs = payload.expires_at
    ? payload.expires_at * 1000
    : Date.now() + (payload.expires_in ?? 3600) * 1000;

  return {
    user: {
      id: payload.user.id,
      email: payload.user.email ?? '',
      createdAt: payload.user.created_at ?? new Date().toISOString(),
    },
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAtMs,
  };
}

/**
 * Supabase GoTrue REST(`/auth/v1/*`) 직접 호출 인증 클라이언트.
 * `@supabase/supabase-js` 없이 표준 `fetch`로 동작해 번들을 가볍게 유지합니다.
 */
export class SupabaseAuthService implements AuthService {
  readonly mode = 'supabase' as const;
  private baseUrl: string;
  private anonKey: string;
  private fetchFn: typeof fetch;
  private storageKey: string;
  private cachedSession: AuthSession | null = null;

  constructor(config: SupabaseAuthConfig) {
    this.baseUrl = trimTrailingSlash(config.url);
    this.anonKey = config.anonKey;
    this.fetchFn = config.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.storageKey = config.storageKey ?? DEFAULT_STORAGE_KEY;
    this.cachedSession = this.readStoredSession();
  }

  private readStoredSession(): AuthSession | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  private persistSession(session: AuthSession | null): void {
    this.cachedSession = session;
    try {
      if (typeof localStorage === 'undefined') return;
      if (session) {
        localStorage.setItem(this.storageKey, JSON.stringify(session));
      } else {
        localStorage.removeItem(this.storageKey);
      }
    } catch {
      // Ignore storage errors
    }
  }

  private async request<T>(
    path: string,
    init: {
      method: 'POST' | 'PUT' | 'GET';
      body?: Record<string, unknown>;
      bearerToken?: string;
    },
  ): Promise<{ ok: true; data: T; status: number } | { ok: false; error: AuthError }> {
    try {
      const headers: Record<string, string> = {
        apikey: this.anonKey,
        'Content-Type': 'application/json',
      };
      if (init.bearerToken) {
        headers.Authorization = `Bearer ${init.bearerToken}`;
      }

      const response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: init.method,
        headers,
        body: init.body ? JSON.stringify(init.body) : undefined,
      });

      let payload: unknown = null;
      const text = await response.text();
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = null;
        }
      }

      if (!response.ok) {
        return {
          ok: false,
          error: mapSupabaseAuthError(response.status, payload as GoTrueSessionPayload | null),
        };
      }

      return { ok: true, data: payload as T, status: response.status };
    } catch {
      return {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          message: '네트워크 연결을 확인하고 잠시 후 다시 시도해 주세요.',
        },
      };
    }
  }

  async signIn(email: string, password: string): Promise<AuthResult<AuthSession>> {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: { code: 'INVALID_EMAIL', message: emailErr } };
    const passErr = validatePassword(password);
    if (passErr) return { ok: false, error: { code: 'WEAK_PASSWORD', message: passErr } };

    const res = await this.request<GoTrueSessionPayload>('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: email.trim(), password },
    });
    if (!res.ok) return res;

    const session = toAuthSession(res.data);
    if (!session) {
      return {
        ok: false,
        error: { code: 'UNKNOWN', message: '로그인 세션을 확인하지 못했어요.' },
      };
    }
    this.persistSession(session);
    return { ok: true, data: session };
  }

  async signUp(email: string, password: string): Promise<AuthResult<AuthSession>> {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: { code: 'INVALID_EMAIL', message: emailErr } };
    const passErr = validatePassword(password);
    if (passErr) return { ok: false, error: { code: 'WEAK_PASSWORD', message: passErr } };

    const res = await this.request<GoTrueSessionPayload>('/auth/v1/signup', {
      method: 'POST',
      body: { email: email.trim(), password },
    });
    if (!res.ok) return res;

    // Confirm email OFF 설정 기준 가입 즉시 세션 반환
    const session = toAuthSession(res.data);
    if (session) {
      this.persistSession(session);
      return { ok: true, data: session };
    }

    // 혹시 세션이 비어 있으면 바로 로그인 시도
    return this.signIn(email, password);
  }

  async requestPasswordReset(email: string): Promise<AuthResult<{ message: string }>> {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: { code: 'INVALID_EMAIL', message: emailErr } };

    const redirectTo = getRedirectUrl();
    const res = await this.request<Record<string, unknown>>(
      `/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`,
      {
        method: 'POST',
        body: { email: email.trim() },
      },
    );
    if (!res.ok) return res;

    return {
      ok: true,
      data: {
        message: '비밀번호 재설정 메일을 보냈어요. 메일함(스팸함 포함)을 확인해 주세요.',
      },
    };
  }

  async updatePassword(newPassword: string, recoveryToken?: string): Promise<AuthResult<void>> {
    const passErr = validatePassword(newPassword);
    if (passErr) return { ok: false, error: { code: 'WEAK_PASSWORD', message: passErr } };

    const token = recoveryToken || this.cachedSession?.accessToken;
    if (!token) {
      return {
        ok: false,
        error: {
          code: 'UNAUTHORIZED',
          message: '재설정 링크가 만료되었어요. 비밀번호 찾기를 다시 요청해 주세요.',
        },
      };
    }

    const res = await this.request<Record<string, unknown>>('/auth/v1/user', {
      method: 'PUT',
      bearerToken: token,
      body: { password: newPassword },
    });
    if (!res.ok) return res;

    return { ok: true, data: undefined };
  }

  async refreshSession(): Promise<AuthResult<AuthSession>> {
    const current = this.cachedSession ?? this.readStoredSession();
    if (!current?.refreshToken) {
      this.persistSession(null);
      return {
        ok: false,
        error: { code: 'UNAUTHORIZED', message: '로그인 세션이 만료되었어요.' },
      };
    }

    const res = await this.request<GoTrueSessionPayload>(
      '/auth/v1/token?grant_type=refresh_token',
      {
        method: 'POST',
        body: { refresh_token: current.refreshToken },
      },
    );
    if (!res.ok) {
      if (res.error.code === 'UNAUTHORIZED' || res.error.status === 400) {
        this.persistSession(null);
      }
      return res;
    }

    const refreshed = toAuthSession(res.data);
    if (!refreshed) {
      this.persistSession(null);
      return {
        ok: false,
        error: { code: 'UNAUTHORIZED', message: '세션을 갱신하지 못했어요.' },
      };
    }

    this.persistSession(refreshed);
    return { ok: true, data: refreshed };
  }

  async signOut(): Promise<AuthResult<void>> {
    const token = this.cachedSession?.accessToken;
    this.persistSession(null);
    if (token) {
      await this.request('/auth/v1/logout', { method: 'POST', bearerToken: token });
    }
    return { ok: true, data: undefined };
  }

  async getSession(): Promise<AuthSession | null> {
    const current = this.cachedSession ?? this.readStoredSession();
    if (!current) return null;

    if (current.expiresAtMs - Date.now() <= REFRESH_BUFFER_MS) {
      const refreshed = await this.refreshSession();
      return refreshed.ok ? refreshed.data : null;
    }

    return current;
  }
}
