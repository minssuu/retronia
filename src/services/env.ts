export interface PublicSupabaseEnv {
  url: string;
  anonKey: string;
  isConfigured: boolean;
}

/**
 * 클라이언트 공개 환경변수만 읽습니다.
 * 실제 값은 로컬 `.env.local`에 설정하며, `service_role` 키는 절대 클라이언트에 넣지 않습니다.
 */
export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return {
    url,
    anonKey,
    isConfigured: url.length > 0 && anonKey.length > 0,
  };
}
