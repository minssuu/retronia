import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  getShopIconUrl,
  normalizeInventoryCount,
  SHOP_GIFT_BOT_LINES,
  SHOP_GIFT_GRID_SLOTS,
  SHOP_GIFT_MAX_BUY_QTY,
  SHOP_GIFTS,
  SHOP_SUPPLIES,
  type AuthSession,
  type SaveData,
  type ShopCatalogItem,
  type ShopGiftItem,
  type ShopSupplyItem,
} from '@/services';
import { useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';
import { AppBottomNavigation } from './PlaceholderScreens';

export const SHOP_CATALOG: readonly ShopSupplyItem[] = SHOP_SUPPLIES;

function ShopHealPackSprite({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      width={compact ? '36' : '42'}
      height={compact ? '46' : '54'}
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
      width="56"
      height="60"
      aria-hidden="true"
    >
      <rect x="13" y="0" width="2" height="4" fill="#7ff4ff" />
      <rect x="12" y="0" width="4" height="2" fill="#ff3fb4">
        <animate attributeName="opacity" values="1;.2;1" dur="1.2s" repeatCount="indefinite" />
      </rect>
      <rect x="3" y="4" width="22" height="16" fill="#2ee6ff" fillOpacity="0.55" />
      <rect x="3" y="4" width="22" height="1" fill="#bff9ff" />
      <rect x="5" y="6" width="18" height="11" fill="#04131a" fillOpacity="0.88" />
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

function formatPurchaseToast(name: string, qty: number): string {
  const lastChar = name.charCodeAt(name.length - 1);
  const hasBatchim = lastChar >= 0xac00 && lastChar <= 0xd7a3 && (lastChar - 0xac00) % 28 !== 0;
  const particle = hasBatchim ? '을' : '를';
  return `${name}${particle} ${qty}개 구매했어요.`;
}

export interface ShopScreenProps {
  session: AuthSession | null;
  isGuest?: boolean;
  saveData: SaveData | null;
  onBuyHealPack?: () => boolean | Promise<boolean>;
  onBuyItem?: (itemId: string, quantity: number) => boolean | Promise<boolean>;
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
  /** 테스트·확장용 보급 목록 주입 */
  supplies?: readonly ShopSupplyItem[];
  /** 테스트·확장용 선물 목록 주입 */
  gifts?: readonly ShopGiftItem[];
}

export function ShopScreen({
  isGuest = false,
  saveData,
  onBuyHealPack,
  onBuyItem,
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
  supplies = SHOP_SUPPLIES,
  gifts = SHOP_GIFTS,
}: ShopScreenProps) {
  const { showToast } = useToast();
  const currency = Math.max(0, Math.floor(saveData?.wallet.currency ?? 0));

  const allItems: readonly ShopCatalogItem[] = useMemo(
    () => [...supplies, ...gifts],
    [supplies, gifts],
  );

  const [selectedItemId, setSelectedItemId] = useState<string>(supplies[0]?.id ?? 'healPack');
  const [giftQty, setGiftQty] = useState<number>(1);
  const [giftBotLineIdx, setGiftBotLineIdx] = useState<number>(0);
  const [botLine, setBotLine] = useState<string | null>(null);
  const [droppingGift, setDroppingGift] = useState<{ iconUrl: string; key: number } | null>(null);
  const dropTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (dropTimerRef.current) clearTimeout(dropTimerRef.current);
    };
  }, []);

  const selectedItem =
    allItems.find((entry) => entry.id === selectedItemId) ?? supplies[0] ?? SHOP_SUPPLIES[0]!;
  const isGiftSelected = selectedItem.kind === 'gift';
  const effectiveQty = isGiftSelected ? giftQty : 1;
  const totalPrice = selectedItem.price * effectiveQty;
  const ownedCount = normalizeInventoryCount(saveData?.inventory?.[selectedItem.id]);
  const canAfford = currency >= totalPrice;

  const activeBotLine =
    botLine ??
    (isGiftSelected
      ? (SHOP_GIFT_BOT_LINES[giftBotLineIdx % SHOP_GIFT_BOT_LINES.length] ??
        SHOP_GIFT_BOT_LINES[0]!)
      : canAfford
        ? '전투 보급 3종 풀입고 완료! 챙겨 가~'
        : '코인이 조금 모자라네~ 전투하고 다시 와!');

  const emptyGiftSlots = Math.max(0, SHOP_GIFT_GRID_SLOTS - gifts.length);

  const handleSelectItem = (item: ShopCatalogItem) => {
    playUiSfx('tap');
    setSelectedItemId(item.id);
    setGiftQty(1);
    setBotLine(null);
    if (item.kind === 'gift') {
      setGiftBotLineIdx((prev) => (prev + 1) % SHOP_GIFT_BOT_LINES.length);
    }
  };

  const handleAdjustQty = (delta: number) => {
    const next = Math.max(1, Math.min(SHOP_GIFT_MAX_BUY_QTY, giftQty + delta));
    if (next === giftQty) {
      playUiSfx('deny');
      return;
    }
    playUiSfx('tap');
    setGiftQty(next);
  };

  const handleBuy = async () => {
    if (!canAfford) {
      playUiSfx('deny');
      return;
    }
    let ok = false;
    if (onBuyItem) {
      ok = await onBuyItem(selectedItem.id, effectiveQty);
    } else if (selectedItem.id === 'healPack' && onBuyHealPack) {
      ok = await onBuyHealPack();
    }

    if (ok) {
      playUiSfx('reward');
      setBotLine(`고마워! ${selectedItem.name} ${effectiveQty}개 챙겼어~ ♥`);
      showToast(formatPurchaseToast(selectedItem.name, effectiveQty), 'success');
      if (selectedItem.kind === 'gift') {
        if (dropTimerRef.current) clearTimeout(dropTimerRef.current);
        setDroppingGift({ iconUrl: getShopIconUrl(selectedItem.iconFile), key: Date.now() });
        dropTimerRef.current = setTimeout(() => {
          setDroppingGift(null);
          dropTimerRef.current = null;
        }, 720);
      }
    } else {
      playUiSfx('deny');
    }
  };

  return (
    <main className="rt-screen rt-shop3" aria-label="상점 화면" data-testid="shop-screen">
      <div className="rt-shop3__rain" aria-hidden="true" />
      <div className="rt-shop3__scan" aria-hidden="true" />

      <div className="rt-shop3__stage rt-shop3__stage--flow">
        {/* 상단 태그 + 지갑 */}
        <header className="rt-shop3__top rt-shop3__top--flow">
          <div className="rt-shop3__tag">RETRONiA // GLITCH MART</div>
          <div className="rt-shop3__wallet" data-testid="shop-currency-box">
            <span className="rt-shop3__wallet-val" data-testid="shop-currency">
              <i className="rt-shop3__dia" aria-hidden="true" />
              <span className="rt-sr-only">◆ </span>
              {currency.toLocaleString('en-US')}
            </span>
          </div>
        </header>

        {/* 간판 + 상점봇 BYTE + 전광판 */}
        <section className="rt-step rt-shop-hero" aria-label="GLITCH MART 간판 및 안내">
          <div className="rt-step rt-shop-hero__sign" aria-label="GLITCH MART">
            <div className="rt-shop3__neon-t rt-shop-hero__title">
              GLITCH M<i>A</i>RT
            </div>
            <div className="rt-shop3__neon-s rt-shop-hero__sub">♥ 24H CYBER STORE ♥</div>
          </div>

          <div className="rt-shop-hero__bot-row">
            <div className="rt-shop-hero__holobot" aria-hidden="true" data-testid="shop-holobot">
              <ShopBotByteSprite />
            </div>
            <div className="rt-step rt-shop-hero__bub" role="status" data-testid="shop-bot-bubble">
              <small>&gt; SHOPBOT_BYTE.exe</small>
              <span>{activeBotLine} </span>
              <span className="rt-shop3__cur" aria-hidden="true" />
            </div>
          </div>

          <div className="rt-shop-hero__ticker" aria-hidden="true">
            <div className="rt-shop-hero__ticker-track">
              ★ 선물 코너 오픈 ★ WELCOME TO GLITCH MART ★ 전투 보급 입고 ★
            </div>
          </div>
        </section>

        {/* 1. 전투 보급 (SUPPLY · 3종 한 줄) */}
        <div className="rt-shop-sec-head">
          <span className="rt-shop-sec-badge rt-shop-sec-badge--cyan">■ SUPPLY</span>
          <span className="rt-shop-sec-note">전투 보급 3종</span>
        </div>

        <section
          className="rt-shop-supply-row"
          aria-label="전투 보급 진열대"
          data-testid="shop-pedestals"
        >
          {supplies.map((item) => {
            const isSelected = item.id === selectedItem.id;
            const itemOwned = normalizeInventoryCount(saveData?.inventory?.[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`shop-pedestal-${item.id}`}
                data-sfx="none"
                aria-pressed={isSelected}
                className={`rt-step rt-shop-supply-card ${isSelected ? 'is-sel' : ''}`.trim()}
                onClick={() => handleSelectItem(item)}
              >
                {itemOwned > 0 && <span className="rt-shop-qty-tag rt-shop-qty-tag--cyan">×{itemOwned}</span>}
                <span className="rt-shop-supply-card__art">
                  {item.useInlineSprite ? (
                    <ShopHealPackSprite compact />
                  ) : (
                    <img
                      src={getShopIconUrl(item.iconFile ?? item.id)}
                      alt=""
                      className="rt-shop-pixel-icon rt-shop-supply-card__img"
                    />
                  )}
                </span>
                <span className="rt-shop-supply-card__name">{item.name}</span>
                <span className="rt-shop-supply-card__led">◆{item.price}</span>
              </button>
            );
          })}
        </section>

        {/* 2. 선물 코너 (♥ GIFT CORNER · 자판기 4열 격자 14 + 빈칸 2) */}
        <div className="rt-shop-sec-head rt-shop-sec-head--gift">
          <span className="rt-step rt-shop-sec-badge rt-shop-sec-badge--pink">♥ GIFT CORNER</span>
          <span className="rt-shop-sec-note">선물 자판기 · {gifts.length}종</span>
        </div>

        <section
          className="rt-step rt-shop-vending"
          aria-label="선물 자판기"
          data-testid="shop-gift-corner"
        >
          <div className="rt-shop-vending__grid" data-testid="shop-gift-grid">
            {gifts.map((gift) => {
              const isSelected = gift.id === selectedItem.id;
              const giftOwned = normalizeInventoryCount(saveData?.inventory?.[gift.id]);
              return (
                <button
                  key={gift.id}
                  type="button"
                  data-testid={`shop-gift-cell-${gift.id}`}
                  data-sfx="none"
                  aria-pressed={isSelected}
                  aria-label={`${gift.name} ${gift.price}코인`}
                  className={`rt-step rt-shop-gcell ${isSelected ? 'is-sel' : ''}`.trim()}
                  onClick={() => handleSelectItem(gift)}
                >
                  {giftOwned > 0 && (
                    <span className="rt-shop-qty-tag rt-shop-qty-tag--pink">×{giftOwned}</span>
                  )}
                  <img
                    src={getShopIconUrl(gift.iconFile)}
                    alt=""
                    className="rt-shop-pixel-icon rt-shop-gcell__img"
                  />
                  <span className="rt-shop-gcell__price">◆{gift.price}</span>
                </button>
              );
            })}
            {Array.from({ length: emptyGiftSlots }, (_, idx) => (
              <div
                key={`empty-${idx}`}
                className="rt-step rt-shop-gcell rt-shop-gcell--empty"
                aria-hidden="true"
                data-testid={`shop-gift-empty-${idx}`}
              >
                EMPTY
              </div>
            ))}
          </div>

          <div className="rt-shop-vending__foot">
            <span>PUSH · GIFT DISPENSER</span>
            <span>NO HINTS · JUST HEART</span>
            {droppingGift && (
              <span
                key={droppingGift.key}
                className="rt-shop-vending__drop"
                aria-hidden="true"
                data-testid="shop-gift-drop-anim"
              >
                <img src={droppingGift.iconUrl} alt="" className="rt-shop-pixel-icon" />
              </span>
            )}
          </div>
        </section>

        {/* 3. 하단 상세·구매 패널 */}
        <article
          className={`rt-step rt-shop-detail ${isGiftSelected ? 'rt-shop-detail--gift' : ''}`.trim()}
          data-testid={`shop-item-${selectedItem.id}`}
          aria-label={selectedItem.name}
        >
          <div className="rt-step rt-shop-detail__in">
            <div className="rt-shop-detail__top">
              <div className="rt-step rt-shop-detail__thumb" aria-hidden="true">
                {selectedItem.kind === 'supply' && selectedItem.useInlineSprite ? (
                  <ShopHealPackSprite compact />
                ) : (
                  <img
                    src={getShopIconUrl(selectedItem.iconFile ?? selectedItem.id)}
                    alt=""
                    className="rt-shop-pixel-icon rt-shop-detail__img"
                  />
                )}
              </div>

              <div className="rt-shop-detail__meta">
                <div className="rt-shop-detail__name-row">
                  <strong className="rt-shop-detail__name">{selectedItem.name}</strong>
                  {selectedItem.kind === 'gift' && (
                    <span className="rt-shop-badge rt-shop-badge--gift">GIFT</span>
                  )}
                  {selectedItem.kind === 'supply' && selectedItem.hot && (
                    <span className="rt-shop-badge rt-shop-badge--hot" aria-hidden="true">
                      HOT!
                    </span>
                  )}
                  <span
                    className="rt-shop-detail__own"
                    data-testid={
                      selectedItem.id === 'healPack' ? 'shop-healpack-owned' : 'shop-item-owned'
                    }
                  >
                    보유 {ownedCount}개
                  </span>
                </div>

                {selectedItem.kind === 'supply' ? (
                  <>
                    <div className="rt-shop-detail__chips">
                      {selectedItem.chips.map((chip) => (
                        <span key={chip.label} style={{ '--c': chip.color } as CSSProperties}>
                          {chip.label}
                        </span>
                      ))}
                    </div>
                    <p className="rt-sr-only">{selectedItem.description}</p>
                  </>
                ) : (
                  <p className="rt-shop-detail__desc" data-testid="shop-gift-description">
                    {selectedItem.description}
                  </p>
                )}
              </div>
            </div>

            <div className="rt-shop-detail__bottom">
              {isGiftSelected && (
                <div className="rt-step rt-shop-stepper" aria-label="구매 수량 조절">
                  <button
                    type="button"
                    data-testid="shop-qty-minus"
                    data-sfx="none"
                    aria-label="수량 1 감소"
                    disabled={giftQty <= 1}
                    onClick={() => handleAdjustQty(-1)}
                  >
                    −
                  </button>
                  <span data-testid="shop-qty-value">{giftQty}</span>
                  <button
                    type="button"
                    data-testid="shop-qty-plus"
                    data-sfx="none"
                    aria-label="수량 1 증가"
                    disabled={giftQty >= SHOP_GIFT_MAX_BUY_QTY}
                    onClick={() => handleAdjustQty(1)}
                  >
                    +
                  </button>
                </div>
              )}

              <div
                className="rt-shop-detail__price"
                data-testid={
                  selectedItem.id === 'healPack' ? 'shop-healpack-price' : 'shop-item-price'
                }
              >
                <i className="rt-shop3__dia" aria-hidden="true" />
                <span className="rt-sr-only">◆ </span>
                {totalPrice.toLocaleString('en-US')}
              </div>

              <button
                type="button"
                disabled={!canAfford}
                data-testid={
                  selectedItem.id === 'healPack' ? 'shop-buy-healpack' : 'shop-buy-btn'
                }
                data-sfx="none"
                className={`rt-shop3__buy rt-shop-detail__buy ${canAfford ? '' : 'is-disabled'}`.trim()}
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
