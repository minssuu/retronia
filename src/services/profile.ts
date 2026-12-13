export interface UserProfile {
  realName: string | null;
  prologueSeen: boolean;
  updatedAt: string;
}

export interface ProfileStore {
  getProfile(userId: string): UserProfile;
  setRealName(userId: string, realName: string): UserProfile;
  markPrologueSeen(userId: string): UserProfile;
  resetProfile(userId: string): void;
}

export const REAL_NAME_MIN_LEN = 1;
export const REAL_NAME_MAX_LEN = 6;
const HANGUL_SYLLABLE_PATTERN = /^[가-힣]+$/;

/**
 * 본명 검증 규칙 (STORY_SPEC v0.1):
 * - 완성형 한글(가-힣)만 허용 (자모·공백·영문·숫자·특수문자 불가)
 * - 길이 1~6자, 비속어 필터 없음
 */
export function validateRealName(value: string): string | null {
  if (!value || value.length === 0) {
    return '이름을 입력해 주세요.';
  }
  if (!HANGUL_SYLLABLE_PATTERN.test(value)) {
    return '완성형 한글(가~힣)만 입력할 수 있어요.';
  }
  if (value.length < REAL_NAME_MIN_LEN || value.length > REAL_NAME_MAX_LEN) {
    return `이름은 ${REAL_NAME_MIN_LEN}~${REAL_NAME_MAX_LEN}자로 입력해 주세요.`;
  }
  return null;
}

export const CENSORED_REAL_NAME = '■■■';

/**
 * `{realName}` 토큰 치환 규칙 (STORY_SPEC v0.1):
 * - 진엔딩 해제 전까지는 항상 "■■■"로 표시합니다.
 * - 추후 진엔딩 플래그가 열리면 `trueEndingUnlocked: true`로 실제 본명을 노출합니다.
 */
export function replaceRealNameToken(
  text: string,
  realName: string | null = null,
  trueEndingUnlocked = false,
): string {
  const replacement = trueEndingUnlocked && realName ? realName : CENSORED_REAL_NAME;
  return text.replaceAll('{realName}', replacement);
}

/**
 * 본명 입력 줄(`input: "realName"`)에서 확정된 이름을 `___` 자리에 채우고
 * `{realName}` 토큰도 함께 치환합니다.
 */
export function formatStoryLineText(
  text: string,
  options?: {
    realName?: string | null;
    trueEndingUnlocked?: boolean;
    fillBlankWith?: string | null;
  },
): string {
  let formatted = replaceRealNameToken(
    text,
    options?.realName ?? null,
    options?.trueEndingUnlocked ?? false,
  );
  if (options?.fillBlankWith) {
    formatted = formatted.replace('___', options.fillBlankWith);
  }
  return formatted;
}

const STORAGE_PREFIX = 'retronia_mock_profile_v1:';

function createDefaultProfile(): UserProfile {
  return {
    realName: null,
    prologueSeen: false,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Supabase 연동 전 단계용 로컬 프로필 모의 저장소 (메모리 + localStorage 폴백).
 */
export class LocalProfileStore implements ProfileStore {
  private memory = new Map<string, UserProfile>();

  private readFromStorage(userId: string): UserProfile | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      return {
        realName: typeof parsed.realName === 'string' ? parsed.realName : null,
        prologueSeen: Boolean(parsed.prologueSeen),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  private writeToStorage(userId: string, profile: UserProfile): void {
    this.memory.set(userId, profile);
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(profile));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  getProfile(userId: string): UserProfile {
    const cached = this.memory.get(userId);
    if (cached) return { ...cached };
    const stored = this.readFromStorage(userId);
    if (stored) {
      this.memory.set(userId, stored);
      return { ...stored };
    }
    return createDefaultProfile();
  }

  setRealName(userId: string, realName: string): UserProfile {
    const current = this.getProfile(userId);
    const next: UserProfile = {
      ...current,
      realName,
      updatedAt: new Date().toISOString(),
    };
    this.writeToStorage(userId, next);
    return { ...next };
  }

  markPrologueSeen(userId: string): UserProfile {
    const current = this.getProfile(userId);
    const next: UserProfile = {
      ...current,
      prologueSeen: true,
      updatedAt: new Date().toISOString(),
    };
    this.writeToStorage(userId, next);
    return { ...next };
  }

  resetProfile(userId: string): void {
    this.memory.delete(userId);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`${STORAGE_PREFIX}${userId}`);
      }
    } catch {
      // ignore
    }
  }
}

export const profileStore: ProfileStore = new LocalProfileStore();
