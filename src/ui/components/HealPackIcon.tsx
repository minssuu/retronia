import { getShopIconUrl } from '@/services';

/** 상점·전투(모바일·PC HUD) 공용 도트 회복팩 아이콘 (assets/ui/shop/healPack.png) */
export function HealPackIcon({
  size = 28,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={getShopIconUrl('healPack.png')}
      alt=""
      width={size}
      height={size}
      className={`rt-shop-pixel-icon ${className}`.trim()}
      draggable={false}
      aria-hidden="true"
      data-testid="healpack-pixel-icon"
    />
  );
}
