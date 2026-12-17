/** 코드로 그리는 녹색 십자 캡슐 픽셀 아이콘 (상점·전투 회복팩 버튼 공용) */
export function HealPackIcon({
  size = 28,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
    >
      {/* 캡슐 외곽 테두리 */}
      <rect x="3" y="1" width="6" height="1" fill="#45E0C0" />
      <rect x="2" y="2" width="1" height="8" fill="#45E0C0" />
      <rect x="9" y="2" width="1" height="8" fill="#45E0C0" />
      <rect x="3" y="10" width="6" height="1" fill="#45E0C0" />
      {/* 캡슐 본체 (윗부분 밝은 에메랄드, 아랫부분 깊은 민트) */}
      <rect x="3" y="2" width="6" height="4" fill="#18B874" />
      <rect x="3" y="6" width="6" height="4" fill="#0F7C54" />
      {/* 하이라이트 반사광 */}
      <rect x="3" y="2" width="1" height="3" fill="#7BFFBE" />
      {/* 중앙 녹색-화이트 십자 */}
      <rect x="5" y="3" width="2" height="6" fill="#E8FFF5" />
      <rect x="4" y="5" width="4" height="2" fill="#E8FFF5" />
    </svg>
  );
}
