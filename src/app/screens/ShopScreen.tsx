import {
  HEAL_PACK_COOLDOWN_MS,
  HEAL_PACK_MAX_PER_BATTLE,
  HEAL_PACK_PRICE,
  normalizeInventoryCount,
  type AuthSession,
  type SaveData,
} from '@/services';
import { Button, CyberBackground, HealPackIcon, useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';
import { AppBottomNavigation } from './PlaceholderScreens';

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
}: ShopScreenProps) {
  const { showToast } = useToast();
  const currency = Math.max(0, Math.floor(saveData?.wallet.currency ?? 0));
  const healPackCount = normalizeInventoryCount(saveData?.inventory?.healPack);
  const canAfford = currency >= HEAL_PACK_PRICE;

  const handleBuy = async () => {
    if (!canAfford) {
      playUiSfx('deny');
      return;
    }
    const ok = await onBuyHealPack();
    if (ok) {
      playUiSfx('reward');
      showToast('회복팩을 1개 구매했어요.', 'success');
    } else {
      playUiSfx('deny');
    }
  };

  return (
    <main className="rt-screen rt-shop" aria-label="상점 화면">
      <CyberBackground />

      <header className="rt-shop__top">
        <div className="rt-shop__title">
          <small className="rt-arcade">RETRONiA // SUPPLY SHOP</small>
          <h1>상점</h1>
        </div>
        <div className="rt-step rt-holo rt-shop__coin-wrap" data-testid="shop-currency-box">
          <div className="rt-step rt-glass rt-shop__coin-inner">
            <span className="rt-arcade rt-shop__coin-label">COIN</span>
            <strong className="rt-arcade rt-shop__coin-val" data-testid="shop-currency">
              ◆ {currency.toLocaleString('en-US')}
            </strong>
          </div>
        </div>
      </header>

      <div className="rt-shop__scroll">
        <div className="rt-shop__banner" role="status">
          <span className="rt-shop__banner-dot" aria-hidden="true" />
          <span>전투 보급품 · 구매한 회복팩은 전투 중 바로 사용할 수 있어요</span>
        </div>

        <article
          className="rt-step rt-holo rt-shop-card-wrap"
          data-testid="shop-item-healPack"
        >
          <div className="rt-step rt-glass rt-shop-card">
            <div className="rt-shop-card__head">
              <div className="rt-step rt-shop-card__icon-box" aria-hidden="true">
                <HealPackIcon size={40} className="rt-shop-card__icon" />
              </div>

              <div className="rt-shop-card__info">
                <div className="rt-shop-card__name-row">
                  <h2 className="rt-shop-card__name">회복팩</h2>
                  <span
                    className="rt-step rt-arcade rt-shop-card__owned"
                    data-testid="shop-healpack-owned"
                  >
                    보유 {healPackCount}개
                  </span>
                </div>
                <p className="rt-shop-card__desc">
                  체력 30% 회복 · 전투당 {HEAL_PACK_MAX_PER_BATTLE}개까지
                </p>
                <div className="rt-shop-card__meta">
                  <span className="rt-arcade">COOL {HEAL_PACK_COOLDOWN_MS / 1000}S</span>
                  <span>보유 한도 없음</span>
                </div>
              </div>
            </div>

            <div className="rt-shop-card__footer">
              <div className="rt-shop-card__price" data-testid="shop-healpack-price">
                <span className="rt-shop-card__price-label">가격</span>
                <strong className="rt-arcade rt-shop-card__price-val">◆ {HEAL_PACK_PRICE}</strong>
              </div>

              <Button
                variant="primary"
                accent="pink"
                size="lg"
                sfx="none"
                disabled={!canAfford}
                data-testid="shop-buy-healpack"
                className="rt-shop-card__buy-btn"
                onClick={() => void handleBuy()}
              >
                {canAfford ? '구매' : '코인 부족'}
              </Button>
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
