import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData, HEAL_PACK_PRICE, SHOP_GIFTS, type SaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { ShopScreen } from './ShopScreen';

function makeSave(currency: number, inventory: Record<string, number> = {}): SaveData {
  const base = createDefaultSaveData('2026-12-20T00:00:00.000Z');
  return {
    ...base,
    profile: { realName: '홍길동', prologueSeen: true },
    wallet: { currency },
    inventory: { ...base.inventory, ...inventory },
  };
}

describe('ShopScreen (GLITCH MART · 전투 보급 3종 + 선물 코너 14종)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('보유 코인이 60 이상이면 회복팩 구매 버튼이 활성화되고 구매 시 콜백을 호출하며 토스트를 띄운다', async () => {
    const onBuyHealPack = vi.fn().mockResolvedValue(true);
    render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(120, { healPack: 2 })}
          onBuyHealPack={onBuyHealPack}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('shop-currency')).toHaveTextContent('◆ 120');
    expect(screen.getByTestId('shop-healpack-owned')).toHaveTextContent('보유 2개');
    expect(screen.getByTestId('shop-healpack-price')).toHaveTextContent(`◆ ${HEAL_PACK_PRICE}`);
    expect(screen.getByText('체력 30% 회복 · 전투당 3개까지')).toBeInTheDocument();

    const buyBtn = screen.getByTestId('shop-buy-healpack');
    expect(buyBtn).not.toBeDisabled();
    expect(buyBtn).toHaveTextContent('구매');

    fireEvent.click(buyBtn);
    await waitFor(() => {
      expect(onBuyHealPack).toHaveBeenCalledTimes(1);
      expect(screen.getByText('회복팩을 1개 구매했어요.')).toBeInTheDocument();
    });
  });

  it('보유 코인이 60 미만이면 구매 버튼이 비활성화되고 "코인 부족"을 표시한다', () => {
    const onBuyHealPack = vi.fn();
    render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(59, { healPack: 0 })}
          onBuyHealPack={onBuyHealPack}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    const buyBtn = screen.getByTestId('shop-buy-healpack');
    expect(buyBtn).toBeDisabled();
    expect(buyBtn).toHaveTextContent('코인 부족');
    fireEvent.click(buyBtn);
    expect(onBuyHealPack).not.toHaveBeenCalled();
  });

  it('전투 보급 3종(회복팩·방어 칩·오버클럭 앰플)과 선물 코너 16종(도시락·반지 포함)을 진열하고 수량 선택 구매를 지원한다', async () => {
    const onBuyItem = vi.fn().mockResolvedValue(true);
    render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(500, { healPack: 1, shieldChip: 2, g_coffee: 3 })}
          onBuyItem={onBuyItem}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    // 전투 보급 3칸 (회복팩도 새 PNG 사용)
    const pedestals = screen.getByTestId('shop-pedestals');
    expect(pedestals.querySelectorAll('button')).toHaveLength(3);
    expect(screen.getByTestId('shop-pedestal-healPack')).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByTestId('shop-pedestal-healPack').querySelector('img'),
    ).toHaveAttribute('src', expect.stringContaining('healPack.png'));
    expect(screen.getByTestId('shop-pedestal-shieldChip')).toBeInTheDocument();
    expect(screen.getByTestId('shop-pedestal-overclockAmpule')).toBeInTheDocument();
    expect(screen.getByTestId('shop-holobot')).toBeInTheDocument();
    expect(screen.getByTestId('shop-bot-bubble')).toHaveTextContent('SHOPBOT_BYTE.exe');

    // 방어 칩 선택 및 구매
    fireEvent.click(screen.getByTestId('shop-pedestal-shieldChip'));
    expect(screen.getByTestId('shop-item-shieldChip')).toBeInTheDocument();
    expect(screen.getByTestId('shop-item-owned')).toHaveTextContent('보유 2개');
    expect(screen.getByTestId('shop-item-price')).toHaveTextContent('◆ 80');
    fireEvent.click(screen.getByTestId('shop-buy-btn'));
    await waitFor(() => {
      expect(onBuyItem).toHaveBeenCalledWith('shieldChip', 1);
    });

    // 선물 코너 4x4 16칸 (도시락·반지 포함, 빈칸 0)
    const giftGrid = screen.getByTestId('shop-gift-grid');
    expect(giftGrid.querySelectorAll('button')).toHaveLength(SHOP_GIFTS.length);
    expect(screen.getByTestId('shop-gift-cell-g_lunchbox')).toBeInTheDocument();
    expect(screen.getByTestId('shop-gift-cell-g_ring')).toHaveAttribute('data-locked', 'true');
    expect(screen.getByTestId('shop-ring-lock-badge')).toHaveTextContent('♥ MAX 필요');

    // 선물 선택 -> GIFT 배지, 수량 1~9 조절, 합계 가격, 구매
    fireEvent.click(screen.getByTestId('shop-gift-cell-g_coffee'));
    expect(screen.getByTestId('shop-gift-description')).toHaveTextContent('쓴맛만 남긴 캔커피.');
    expect(screen.getByTestId('shop-qty-value')).toHaveTextContent('1');
    fireEvent.click(screen.getByTestId('shop-qty-plus'));
    fireEvent.click(screen.getByTestId('shop-qty-plus'));
    expect(screen.getByTestId('shop-qty-value')).toHaveTextContent('3');
    expect(screen.getByTestId('shop-item-price')).toHaveTextContent('◆ 60');

    fireEvent.click(screen.getByTestId('shop-buy-btn'));
    await waitFor(() => {
      expect(onBuyItem).toHaveBeenCalledWith('g_coffee', 3);
      expect(screen.getByTestId('shop-gift-drop-anim')).toBeInTheDocument();
    });
  });

  it('결혼반지(g_ring)는 합류 동료 호감도 100 미만이면 자물쇠+♥ MAX 필요로 구매 비활성, 100이면 구매 가능하다', async () => {
    const onBuyItem = vi.fn().mockResolvedValue(true);
    const lockedSave: SaveData = {
      ...makeSave(3000),
      party: { joined: ['log'], featuredCompanion: 'log' },
      affection: { log: 99 },
    };
    const { rerender } = render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={lockedSave}
          onBuyItem={onBuyItem}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByTestId('shop-gift-cell-g_ring'));
    expect(screen.getByTestId('shop-buy-btn')).toBeDisabled();
    expect(screen.getByTestId('shop-buy-btn')).toHaveTextContent('♥ MAX 필요');
    fireEvent.click(screen.getByTestId('shop-buy-btn'));
    expect(onBuyItem).not.toHaveBeenCalled();

    const unlockedSave: SaveData = {
      ...lockedSave,
      affection: { log: 100 },
    };
    rerender(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={unlockedSave}
          onBuyItem={onBuyItem}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('shop-gift-cell-g_ring')).not.toHaveAttribute('data-locked');
    expect(screen.getByTestId('shop-buy-btn')).not.toBeDisabled();
    expect(screen.getByTestId('shop-item-price')).toHaveTextContent('◆ 2,000');
    fireEvent.click(screen.getByTestId('shop-buy-btn'));
    await waitFor(() => {
      expect(onBuyItem).toHaveBeenCalledWith('g_ring', 1);
    });
  });

  it('상점 화면 어디에도 동료별 선호·반응 힌트(아주 좋아함/싫어함/호감도 수치)를 노출하지 않는다', () => {
    const { container } = render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(500)}
          onBuyItem={vi.fn()}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    const stage = container.querySelector('.rt-shop3__stage') as HTMLElement;
    expect(stage).not.toBeNull();

    for (const gift of SHOP_GIFTS) {
      fireEvent.click(screen.getByTestId(`shop-gift-cell-${gift.id}`));
      const text = stage.textContent ?? '';
      expect(text).not.toMatch(/아주 좋아함|싫어함|\+10|\+5|\+2|-5|−5/);
      expect(text).not.toMatch(/로그|크랙|캐시|틸트/);
    }
  });

  it('하단 탭에 옷장 대신 상점이 활성 상태로 표시된다', () => {
    render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(60, { healPack: 1 })}
          onBuyHealPack={vi.fn()}
          onNavigate={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onSignOut={vi.fn()}
        />
      </ToastProvider>,
    );

    const nav = screen.getByRole('navigation', { name: '하단 내비게이션' });
    expect(nav).toHaveTextContent('상점');
    expect(nav).not.toHaveTextContent('옷장');
    expect(screen.getByRole('button', { name: '상점' })).toHaveAttribute('aria-current', 'page');
  });
});
