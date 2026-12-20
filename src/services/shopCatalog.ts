import catalogJson from '@data/shop/catalog.json';

export type ShopSupplyId = 'healPack' | 'shieldChip' | 'overclockAmpule';

export interface ShopCatalogChip {
  label: string;
  color: string;
}

export interface ShopSupplyItem {
  id: ShopSupplyId;
  kind: 'supply';
  name: string;
  price: number;
  hot?: boolean;
  description: string;
  chips: readonly ShopCatalogChip[];
  useInlineSprite?: boolean;
  iconFile?: string;
}

export interface ShopGiftItem {
  id: string;
  kind: 'gift';
  name: string;
  price: number;
  description: string;
  iconFile: string;
  special?: 'ring';
}

export const LUNCHBOX_ITEM_ID = 'g_lunchbox' as const;
export const RING_ITEM_ID = 'g_ring' as const;
export const RING_REQUIRED_AFFECTION = 100;

export type ShopCatalogItem = ShopSupplyItem | ShopGiftItem;

interface RawShopCatalogJson {
  version: string;
  supplies: ShopSupplyItem[];
  gifts: ShopGiftItem[];
}

const rawCatalog = catalogJson as RawShopCatalogJson;

export const SHOP_SUPPLIES: readonly ShopSupplyItem[] = rawCatalog.supplies;
export const SHOP_GIFTS: readonly ShopGiftItem[] = rawCatalog.gifts;
export const SHOP_ALL_ITEMS: readonly ShopCatalogItem[] = [...SHOP_SUPPLIES, ...SHOP_GIFTS];

export const SHOP_GIFT_MAX_BUY_QTY = 9;
export const SHOP_GIFT_GRID_SLOTS = 16;

/** 상점봇 BYTE의 선물 코너 전용 대사 (선호·취향 힌트 없음) */
export const SHOP_GIFT_BOT_LINES: readonly string[] = [
  '누구 줄 거야? 반응은 직접 봐야 재밌지~',
  '포장은 서비스야!',
  '환불은 안 돼. 진심만 받아~',
];

function getNormalizedBaseUrl(): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

/** `assets/ui/shop/<file>` 경로를 반환합니다. 임시 아이콘 교체 시 파일명 그대로 덮어쓰면 자동 반영됩니다. */
export function getShopIconUrl(fileOrId: string): string {
  const filename = fileOrId.endsWith('.png') ? fileOrId : `${fileOrId}.png`;
  return `${getNormalizedBaseUrl()}assets/ui/shop/${filename}`;
}

export function getShopSupplyById(id: string): ShopSupplyItem | undefined {
  return SHOP_SUPPLIES.find((item) => item.id === id);
}

export function getShopGiftById(id: string): ShopGiftItem | undefined {
  return SHOP_GIFTS.find((item) => item.id === id);
}

export function getShopItemById(id: string): ShopCatalogItem | undefined {
  return SHOP_ALL_ITEMS.find((item) => item.id === id);
}

/**
 * 결혼반지 구매 해금 조건: 합류한 동료 중 한 명이라도 호감도 100 이상.
 * (어느 동료가 조건을 충족했는지는 반환하지 않는다.)
 */
export function isRingPurchaseUnlocked(
  save: { party?: { joined?: readonly string[] }; affection?: Partial<Record<string, number>> } | null | undefined,
): boolean {
  const joined = save?.party?.joined;
  if (!Array.isArray(joined) || joined.length === 0) return false;
  const affection = save?.affection ?? {};
  return joined.some((id) => {
    const val = affection[id];
    return typeof val === 'number' && Number.isFinite(val) && Math.floor(val) >= RING_REQUIRED_AFFECTION;
  });
}
