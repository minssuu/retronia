import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData, HEAL_PACK_PRICE, type SaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { ShopScreen } from './ShopScreen';

function makeSave(currency: number, healPack = 0): SaveData {
  const base = createDefaultSaveData('2026-12-18T00:00:00.000Z');
  return {
    ...base,
    wallet: { currency },
    inventory: { ...base.inventory, healPack },
  };
}

describe('ShopScreen (상점 · 회복팩 구매)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('보유 코인이 60 이상이면 구매 버튼이 활성화되고 구매 시 콜백을 호출하며 토스트를 띄운다', async () => {
    const onBuyHealPack = vi.fn().mockResolvedValue(true);
    render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(120, 2)}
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
          saveData={makeSave(59, 0)}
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

  it('하단 탭에 옷장 대신 상점이 활성 상태로 표시된다', () => {
    render(
      <ToastProvider>
        <ShopScreen
          session={null}
          saveData={makeSave(60, 1)}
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
