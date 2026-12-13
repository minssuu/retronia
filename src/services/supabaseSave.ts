import type { AuthService } from './auth';
import {
  GAME_SAVE_SLOT,
  migrateSaveData,
  SaveBackendError,
  type SaveBackend,
  type SaveData,
} from './save';

export interface SupabaseSaveConfig {
  url: string;
  anonKey: string;
  auth: AuthService;
  fetchFn?: typeof fetch;
}

interface GameSaveRow {
  user_id?: string;
  slot_num?: number;
  save_data?: unknown;
  updated_at?: string;
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function formatPostgrestError(status: number): string {
  if (status === 401) {
    return '저장 인증이 만료되었어요(HTTP 401). 다시 로그인해 주세요.';
  }
  if (status === 403 || status === 404) {
    return `저장 권한 또는 API 설정 오류가 발생했어요(HTTP ${status}). Supabase game_saves 권한을 확인해 주세요.`;
  }
  if (status === 429) {
    return '저장 요청이 많아요(HTTP 429). 잠시 후 자동으로 다시 시도해요.';
  }
  return `서버 저장 중 오류가 발생했어요(HTTP ${status}). 잠시 후 자동으로 다시 시도해요.`;
}

/**
 * Supabase PostgREST(`/rest/v1/game_saves`) 직접 호출 백엔드.
 * 슬롯 번호는 항상 1(`GAME_SAVE_SLOT = 1`)로 고정합니다.
 */
export class SupabaseSaveBackend implements SaveBackend {
  readonly mode = 'supabase' as const;
  private baseUrl: string;
  private anonKey: string;
  private auth: AuthService;
  private fetchFn: typeof fetch;

  constructor(config: SupabaseSaveConfig) {
    this.baseUrl = trimTrailingSlash(config.url);
    this.anonKey = config.anonKey;
    this.auth = config.auth;
    this.fetchFn = config.fetchFn ?? ((...args) => globalThis.fetch(...args));
  }

  private async getAccessToken(): Promise<string> {
    const session = await this.auth.getSession();
    if (!session?.accessToken) {
      throw new SaveBackendError(formatPostgrestError(401), { status: 401, retryable: false });
    }
    return session.accessToken;
  }

  async fetchSave(userId: string): Promise<SaveData | null> {
    const token = await this.getAccessToken();
    const query = `user_id=eq.${encodeURIComponent(userId)}&slot_num=eq.${GAME_SAVE_SLOT}&select=save_data,updated_at`;

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/rest/v1/game_saves?${query}`, {
        method: 'GET',
        headers: {
          apikey: this.anonKey,
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
    } catch {
      throw new SaveBackendError('네트워크 연결이 불안정해요. 연결되면 자동으로 저장해요.');
    }

    if (!response.ok) {
      throw new SaveBackendError(formatPostgrestError(response.status), {
        status: response.status,
      });
    }

    const rows = (await response.json()) as GameSaveRow[];
    const row = rows[0];
    if (!row?.save_data) return null;

    const normalized = migrateSaveData(row.save_data);
    if (row.updated_at && Date.parse(row.updated_at) > Date.parse(normalized.updatedAt)) {
      normalized.updatedAt = row.updated_at;
    }
    return normalized;
  }

  async upsertSave(userId: string, data: SaveData): Promise<SaveData> {
    const token = await this.getAccessToken();
    const payload = {
      user_id: userId,
      slot_num: GAME_SAVE_SLOT,
      save_data: data,
      updated_at: data.updatedAt,
    };

    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.baseUrl}/rest/v1/game_saves?on_conflict=user_id,slot_num`,
        {
          method: 'POST',
          headers: {
            apikey: this.anonKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=representation',
          },
          body: JSON.stringify(payload),
        },
      );
    } catch {
      throw new SaveBackendError('네트워크 연결이 끊겨 저장 대기 중이에요. 복귀 시 바로 저장해요.');
    }

    if (!response.ok) {
      throw new SaveBackendError(formatPostgrestError(response.status), {
        status: response.status,
      });
    }

    const text = await response.text();
    if (!text) return data;
    try {
      const rows = JSON.parse(text) as GameSaveRow[];
      const saved = rows[0]?.save_data;
      return saved ? migrateSaveData(saved) : data;
    } catch {
      return data;
    }
  }
}
