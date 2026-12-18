import { useMemo, useState, type CSSProperties } from 'react';
import {
  HEAL_PACK_COOLDOWN_MS,
  HEAL_PACK_MAX_PER_BATTLE,
  HEAL_PACK_PRICE,
  HEAL_PACK_RATIO,
  normalizeInventoryCount,
  type AuthSession,
  type SaveData,
} from '@/services';
import { useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';
import { AppBottomNavigation } from './PlaceholderScreens';

export interface ShopCatalogChip {
  label: string;
  color: string;
}

export interface ShopCatalogItem {
  id: 'healPack';
  name: string;
  price: number;
  hot?: boolean;
  chips: readonly ShopCatalogChip[];
  summaryText: string;
}

export type ShopPedestalSlot =
  | { kind: 'item'; slotIndex: number; item: ShopCatalogItem }
  | { kind: 'soon'; slotIndex: number; glitchDelaySec: number };

const PEDESTAL_SLOT_COUNT = 6;
const SOON_GLITCH_DELAYS = [0, 0.8, 1.3, 0.4, 1.9, 1.1] as const;

export const SHOP_CATALOG: readonly ShopCatalogItem[] = [
  {
    id: 'healPack',
    name: '회복팩',
    price: HEAL_PACK_PRICE,
    hot: true,
    chips: [
      { label: `체력 ${Math.round(HEAL_PACK_RATIO * 100)}% 회복`, color: '#7dffb5' },
      { label: `쿨 ${HEAL_PACK_COOLDOWN_MS / 1000}초`, color: '#2ee6ff' },
      { label: `전투당 ${HEAL_PACK_MAX_PER_BATTLE}개`, color: '#ff8fd2' },
    ],
    summaryText: `체력 ${Math.round(HEAL_PACK_RATIO * 100)}% 회복 · 전투당 ${HEAL_PACK_MAX_PER_BATTLE}개까지`,
  },
];

export function buildShopPedestals(
  catalog: readonly ShopCatalogItem[],
  totalSlots: number = PEDESTAL_SLOT_COUNT,
): ShopPedestalSlot[] {
  const slots: ShopPedestalSlot[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const item = catalog[i];
    if (item) {
      slots.push({ kind: 'item', slotIndex: i, item });
    } else {
      slots.push({
        kind: 'soon',
        slotIndex: i,
        glitchDelaySec: SOON_GLITCH_DELAYS[i % SOON_GLITCH_DELAYS.length] ?? 0.6,
      });
    }
  }
  return slots;
}

function ShopHealPackSprite() {
  return (
    <svg
      width="40"
      height="52"
      viewBox="0 0 14 18"
      shapeRendering="crispEdges"
      className="rt-shop-ped__sprite"
      aria-hidden="true"
    >
      <rect x="4" y="0" width="6" height="2" fill="#ff3fb4" />
      <rect x="4" y="2" width="6" height="2" fill="#cfe9e0" />
      <rect x="2" y="4" width="10" height="13" fill="#bff5df" />
      <rect x="3" y="6" width="8" height="10" fill="#2fe08f" />
      <rect x="3" y="6" width="2" height="10" fill="#9dffd0" />
      <rect x="6" y="8" width="2" height="6" fill="#ffffff" />
      <rect x="4" y="10" width="6" height="2" fill="#ffffff" />
    </svg>
  );
}

function ShopBotByteSprite() {
  return (
    <svg
      viewBox="0 0 28 30"
      shapeRendering="crispEdges"
      width="96"
      height="104"
      aria-hidden="true"
    >
      <rect x="13" y="0" width="2" height="4" fill="#7ff4ff" />
      <rect x="12" y="0" width="4" height="2" fill="#ff3fb4">
        <animate attributeName="opacity" values="1;.2;1" dur="1.2s" repeatCount="indefinite" />
      </rect>
      <rect x="3" y="4" width="22" height="16" fill="#2ee6ff" fillOpacity="0.55" />
      <rect x="3" y="4" width="22" height="1" fill="#bff9ff" />
      <rect x="5" y="6" width="18" height="11" fill="#04131a" fillOpacity="0.85" />
      <rect x="8" y="10" width="1" height="1" fill="#ff8fd2" />
      <rect x="9" y="9" width="1" height="1" fill="#ff8fd2" />
      <rect x="10" y="10" width="1" height="1" fill="#ff8fd2" />
      <rect x="17" y="10" width="1" height="1" fill="#ff8fd2" />
      <rect x="18" y="9" width="1" height="1" fill="#ff8fd2" />
      <rect x="19" y="10" width="1" height="1" fill="#ff8fd2" />
      <rect x="12" y="13" width="4" height="1" fill="#ffe14d" />
      <rect x="1" y="9" width="2" height="5" fill="#2ee6ff" fillOpacity="0.7" />
      <rect x="25" y="9" width="2" height="5" fill="#2ee6ff" fillOpacity="0.7" />
      <rect x="7" y="21" width="14" height="8" fill="#2ee6ff" fillOpacity="0.4" />
      <rect x="12" y="23" width="4" height="3" fill="#ffe14d" />
    </svg>
  );
}

export interface ShopScreenProps {
  session: AuthSession | null;
  isGuest?: boolean;
  saveData: SaveData | null;
  onBuyHealPack: () => boolean | Promise<boolean>;
  onNavigate: (route: RoutePath) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
  /** 테스트·확장용 상품 목록 주입 */
  catalog?: readonly ShopCatalogItem[];
}

export function ShopScreen({
  isGuest = false,
  saveData,
  onBuyHealPack,
  onNavigate,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  isDev = import.meta.env.DEV,
  catalog = SHOP_CATALOG,
}: ShopScreenProps) {
  const { showToast } = useToast();
  const currency = Math.max(0, Math.floor(saveData?.wallet.currency ?? 0));
  const healPackCount = normalizeInventoryCount(saveData?.inventory?.healPack);

  const pedestals = useMemo(
    () => buildShopPedestals(catalog, Math.max(PEDESTAL_SLOT_COUNT, catalog.length)),
    [catalog],
  );
  const [selectedItemId, setSelectedItemId] = useState<string>(catalog[0]?.id ?? 'healPack');
  const [botLine, setBotLine] = useState<string | null>(null);

  const selectedItem =
    catalog.find((entry) => entry.id === selectedItemId) ?? catalog[0] ?? SHOP_CATALOG[0]!;
  const canAfford = currency >= selectedItem.price;

  const activeBotLine =
    botLine ??
    (canAfford
      ? '어서 와~ 오늘 회복팩 막 들어왔어!'
      : '코인이 조금 모자라네~ 전투하고 다시 와!');

  const handleSelectSlot = (slot: ShopPedestalSlot) => {
    if (slot.kind === 'soon') {
      playUiSfx('deny');
      setBotLine('그 칸은 아직 입고 준비 중이야!');
      showToast('준비 중인 상품이에요');
      return;
    }
    playUiSfx('tap');
    setSelectedItemId(slot.item.id);
    setBotLine(null);
  };

  const handleBuy = async () => {
    if (!canAfford) {
      playUiSfx('deny');
      return;
    }
    const ok = await onBuyHealPack();
    if (ok) {
      playUiSfx('reward');
      setBotLine('고마워! 회복팩 1개 챙겼어~ ♥');
      showToast('회복팩을 1개 구매했어요.', 'success');
    } else {
      playUiSfx('deny');
    }
  };

  return (
    <main className="rt-screen rt-shop3" aria-label="상점 화면" data-testid="shop-screen">
      {/* 비 + 주사선 레이어 */}
      <div className="rt-shop3__rain" aria-hidden="true" />
      <div className="rt-shop3__scan" aria-hidden="true" />

      <div className="rt-shop3__stage">
        {/* 상단 태그 + 지갑 */}
        <header className="rt-shop3__top">
          <div className="rt-shop3__tag">RETRONiA // GLITCH MART</div>
          <div className="rt-shop3__wallet" data-testid="shop-currency-box">
            <span className="rt-shop3__wallet-val" data-testid="shop-currency">
              <i className="rt-shop3__dia" aria-hidden="true" />
              <span className="rt-sr-only">◆ </span>
              {currency.toLocaleString('en-US')}
            </span>
          </div>
        </header>

        {/* 네온 간판 + 체인 */}
        <div className="rt-shop3__chain rt-shop3__chain--l" aria-hidden="true" />
        <div className="rt-shop3__chain rt-shop3__chain--r" aria-hidden="true" />
        <div className="rt-shop3__neon" aria-label="GLITCH MART">
          <div className="rt-shop3__neon-t">
            GLITCH M<i>A</i>RT
          </div>
          <div className="rt-shop3__neon-s">♥ 24H CYBER STORE ♥</div>
        </div>

        {/* 세로 간판 + 스티커들 */}
        <div className="rt-shop3__vsign" aria-hidden="true">
          글<br />리<br />치<br />상<br />점
        </div>
        <div className="rt-shop3__h24" aria-hidden="true">
          OPEN
        </div>
        <div className="rt-shop3__stk rt-shop3__stk--1up" aria-hidden="true">
          ♥ 1UP
        </div>
        <div className="rt-shop3__stk rt-shop3__stk--lucky" aria-hidden="true">
          ★LUCKY
        </div>

        {/* 홀로그램 상점 봇 '바이트' + 영사기 + 말풍선 */}
        <div className="rt-shop3__cone" aria-hidden="true" />
        <div className="rt-shop3__holobot" aria-hidden="true" data-testid="shop-holobot">
          <ShopBotByteSprite />
        </div>
        <div className="rt-shop3__proj" aria-hidden="true" />

        <div className="rt-shop3__bub" role="status" data-testid="shop-bot-bubble">
          <small>&gt; SHOPBOT_BYTE.exe</small>
          <span>{activeBotLine} </span>
          <span className="rt-shop3__cur" aria-hidden="true" />
        </div>

        {/* 카운터 + 흐르는 노란 전광판 */}
        <div className="rt-shop3__counter" aria-hidden="true">
          <div className="rt-shop3__ticker">
            <div>★ 회복팩 입고 완료 ★ WELCOME TO GLITCH MART ★ 오늘도 버그 조심! ★</div>
          </div>
        </div>

        {/* 홀로그램 받침대 6칸 (데이터 기반 생성) */}
        <section className="rt-shop3__peds" aria-label="상품 진열대" data-testid="shop-pedestals">
          {pedestals.map((slot) => {
            if (slot.kind === 'item') {
              const isSelected = slot.item.id === selectedItem.id;
              return (
                <button
                  key={slot.item.id}
                  type="button"
                  data-testid={`shop-pedestal-${slot.item.id}`}
                  data-sfx="none"
                  aria-pressed={isSelected}
                  className={`rt-shop3__ped ${isSelected ? 'is-sel' : ''}`.trim()}
                  onClick={() => handleSelectSlot(slot)}
                >
                  <span className="rt-shop3__ped-beam" aria-hidden="true" />
                  <span className="rt-shop3__ped-base" aria-hidden="true" />
                  <span className="rt-shop3__ped-it">
                    <ShopHealPackSprite />
                  </span>
                  <span className="rt-shop3__ped-led">◆{slot.item.price}</span>
                </button>
              );
            }
            return (
              <button
                key={`soon-${slot.slotIndex}`}
                type="button"
                data-testid={`shop-pedestal-soon-${slot.slotIndex}`}
                data-sfx="none"
                className="rt-shop3__ped rt-shop3__ped--soon"
                aria-label="입고 예정 상품"
                onClick={() => handleSelectSlot(slot)}
              >
                <span className="rt-shop3__ped-beam" aria-hidden="true" />
                <span className="rt-shop3__ped-base" aria-hidden="true" />
                <span className="rt-shop3__ped-it">
                  <span
                    className="rt-shop3__q"
                    style={{ animationDelay: `${slot.glitchDelaySec}s` }}
                    aria-hidden="true"
                  >
                    ?
                  </span>
                </span>
                <span className="rt-shop3__ped-led rt-shop3__ped-led--off">SOON</span>
              </button>
            );
          })}
        </section>

        {/* 하단 유리 상품 카드 */}
        <article
          className="rt-shop3__card"
          data-testid={`shop-item-${selectedItem.id}`}
          aria-label={selectedItem.name}
        >
          <div className="rt-shop3__card-in">
            <div className="rt-shop3__card-nm">{selectedItem.name}</div>
            {selectedItem.hot && (
              <div className="rt-shop3__hot" aria-hidden="true">
                HOT!
              </div>
            )}
            <div className="rt-shop3__own" data-testid="shop-healpack-owned">
              보유 {healPackCount}개
            </div>

            <div className="rt-shop3__chips">
              {selectedItem.chips.map((chip) => (
                <span key={chip.label} style={{ '--c': chip.color } as CSSProperties}>
                  {chip.label}
                </span>
              ))}
            </div>
            <p className="rt-sr-only">{selectedItem.summaryText}</p>

            <div className="rt-shop3__card-bt">
              <div className="rt-shop3__price" data-testid="shop-healpack-price">
                <i className="rt-shop3__dia rt-shop3__dia--lg" aria-hidden="true" />
                <span className="rt-sr-only">◆ </span>
                {selectedItem.price}
              </div>

              <button
                type="button"
                disabled={!canAfford}
                data-testid="shop-buy-healpack"
                data-sfx="none"
                className={`rt-shop3__buy ${canAfford ? '' : 'is-disabled'}`.trim()}
                onClick={() => void handleBuy()}
              >
                {canAfford ? '구매 ♥' : '코인 부족'}
              </button>
            </div>
          </div>
        </article>
      </div>

      <AppBottomNavigation
        activeId="shop"
        isGuest={isGuest}
        saveData={saveData}
        onNavigate={onNavigate}
        onUpdateRealName={onUpdateRealName}
        onToggleFullscreen={onToggleFullscreen}
        onToggleSound={onToggleSound}
        onPreviewBgmVolume={onPreviewBgmVolume}
        onCommitBgmVolume={onCommitBgmVolume}
        onPreviewSfxVolume={onPreviewSfxVolume}
        onCommitSfxVolume={onCommitSfxVolume}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
