export interface CyberBackgroundProps {
  className?: string;
}

/**
 * DESIGN_TONE.md 공통 사이버네틱 배경:
 * - 남색·보라 방사형 바탕 + 숨쉬는 20px 격자(.g1) + 떠다니는 밝은 격자(.g2) + 원근 바닥(.floor)
 * - prefers-reduced-motion 시 애니메이션 정지(정지 상태로 표시)
 */
export function CyberBackground({ className = '' }: CyberBackgroundProps) {
  return (
    <div className={`rt-cyber ${className}`.trim()} aria-hidden="true">
      <div className="rt-cyber__g1" />
      <div className="rt-cyber__g2" />
      <div className="rt-cyber__floor" />
    </div>
  );
}
