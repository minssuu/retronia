import appearancesJson from '@data/appearances.json';

export interface AppearanceDefinition {
  id: string;
  order: number;
  name: string;
  description: string;
  /** 그림 종류. f: 여자 루시드, m: 남자 루시드 */
  body: LucidBody;
  /** 프롤로그·설정에서 고를 수 있는 외형인지 */
  selectable: boolean;
}

export type LucidBody = 'f' | 'm';

interface RawAppearancesCatalog {
  default: string;
  appearances: Array<
    Pick<AppearanceDefinition, 'id' | 'order' | 'name'> & {
      description?: string;
      body?: string;
      selectable?: boolean;
    }
  >;
}

const catalog = appearancesJson as RawAppearancesCatalog;

const ALL_APPEARANCES: readonly AppearanceDefinition[] = [...catalog.appearances]
  .map((item) => ({
    id: item.id,
    order: item.order,
    name: item.name,
    description: item.description ?? '',
    body: (item.body === 'm' ? 'm' : 'f') as LucidBody,
    selectable: item.selectable === true,
  }))
  .sort((a, b) => a.order - b.order);

const APPEARANCES_BY_ID = new Map<string, AppearanceDefinition>(
  ALL_APPEARANCES.map((item) => [item.id, item]),
);

export const DEFAULT_APPEARANCE_ID: string =
  APPEARANCES_BY_ID.has(catalog.default)
    ? catalog.default
    : (ALL_APPEARANCES[0]?.id ?? 'lucid_01');

export function getAllAppearances(): readonly AppearanceDefinition[] {
  return ALL_APPEARANCES;
}

/** 프롤로그·설정에서 고르는 외형 목록 */
export function getSelectableAppearances(): readonly AppearanceDefinition[] {
  return ALL_APPEARANCES.filter((item) => item.selectable);
}

export function getLucidBody(id: string | null | undefined): LucidBody {
  return getAppearanceById(id)?.body ?? 'f';
}

export function getAppearanceById(id: string | null | undefined): AppearanceDefinition | null {
  if (!id) return null;
  return APPEARANCES_BY_ID.get(id) ?? null;
}

export function isValidAppearanceId(id: unknown): id is string {
  return typeof id === 'string' && APPEARANCES_BY_ID.has(id);
}

export function normalizeAppearanceId(id: unknown): string {
  return isValidAppearanceId(id) ? id : DEFAULT_APPEARANCE_ID;
}

export function getAppearanceStandingUrl(
  appearanceId: string | null | undefined,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/appearance/lucid_${getLucidBody(appearanceId)}_standing.png`;
}

export function getAppearanceFaceUrl(
  appearanceId: string | null | undefined,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/appearance/lucid_${getLucidBody(appearanceId)}_face.png`;
}
