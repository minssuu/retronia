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
}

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
