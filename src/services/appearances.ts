import appearancesJson from '@data/appearances.json';

export interface AppearanceDefinition {
  id: string;
  order: number;
  name: string;
  description: string;
}

interface RawAppearancesCatalog {
  default: string;
  appearances: AppearanceDefinition[];
}

const catalog = appearancesJson as RawAppearancesCatalog;

const ALL_APPEARANCES: readonly AppearanceDefinition[] = [...catalog.appearances]
  .map((item) => ({
    id: item.id,
    order: item.order,
    name: item.name,
    description: item.description ?? '',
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
  appearanceId: string,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/appearance/${encodeURIComponent(appearanceId)}_standing.png`;
}

export function getAppearanceFaceUrl(
  appearanceId: string,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/appearance/${encodeURIComponent(appearanceId)}_face.png`;
}
