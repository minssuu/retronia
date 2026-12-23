import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HomeSideTabs, getHeartEmptyUntilRow } from './HomeSideTabs';

describe('HomeSideTabs', () => {
  afterEach(cleanup);

  it('남은 선물·호감도·지금 동료를 보여 주고 각각의 창을 연다', () => {
    const open = { gift: vi.fn(), affection: vi.fn(), companion: vi.fn() };
    render(
      <HomeSideTabs
        companion="crack"
        affection={64}
        giftsRemaining={2}
        assetBaseUrl="/"
        onOpenGift={open.gift}
        onOpenAffection={open.affection}
        onOpenCompanion={open.companion}
      />,
    );
    expect(screen.getByTestId('home-gift-btn-value')).toHaveTextContent('2/3');
    expect(screen.getByTestId('home-affection-btn-value')).toHaveTextContent('64');
    expect(screen.getByTestId('home-companion-btn-value')).toHaveTextContent('CRACK');
    expect(document.querySelector('.rt-home-tab__face')).toHaveAttribute('src', '/assets/ui/home/face_crack.png');

    fireEvent.click(screen.getByRole('button', { name: '선물' }));
    fireEvent.click(screen.getByRole('button', { name: '호감도' }));
    fireEvent.click(screen.getByRole('button', { name: '동행' }));
    for (const fn of Object.values(open)) expect(fn).toHaveBeenCalledTimes(1);
  });

  it('하트는 호감도만큼 아래에서부터 차오른다', () => {
    expect(getHeartEmptyUntilRow(0)).toBe(14);
    expect(getHeartEmptyUntilRow(50)).toBe(8);
    expect(getHeartEmptyUntilRow(100)).toBe(2);
    expect(getHeartEmptyUntilRow(140)).toBe(2);
  });
});
