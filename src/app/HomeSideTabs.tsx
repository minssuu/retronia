import type { CSSProperties, ReactNode } from 'react';
import { GIFT_DAILY_LIMIT } from '@/services';
import { COMPANION_COLORS, type CompanionId } from '@/ui/tokens';

/** 16×16 도트 그림. 글자 하나가 한 칸이고 '.'은 빈 칸 (docs/03_ui/mockups/home_side) */
const GIFT_ROWS: readonly string[] = [
  '................',
  '..ooo......ooo..',
  '.oPppo.oo.opppo.',
  '.opoppoppoppopo.',
  '.oppopppPppoppo.',
  '..oooopPpqoooo..',
  'oooooopPpqoooooo',
  'oGGGGopPpqoGGGdo',
  'oggggopPpqogggdo',
  'oooooopPpqoooooo',
  '.oGgggpPpqgggdo.',
  '.oGgggpPpqgggdo.',
  '.oGgggpPpqgggdo.',
  '.oGgggpPpqgggdo.',
  '.odddddppqddddo.',
  '.oooooooooooooo.',
];
const HEART_ROWS: readonly string[] = [
  '................',
  '..oooo....oooo..',
  '.oHHhho..ohhhho.',
  'oHWWhhhoohhhhhDo',
  'oHWhhhhhhhhhhhDo',
  'oHhhhhhhhhhhhhDo',
  'ohhhhhhhhhhhhhDo',
  'ohhhhhhhhhhhhDDo',
  '.ohhhhhhhhhhDDo.',
  '..ohhhhhhhhDDo..',
  '...ohhhhhhDDo...',
  '....ohhhhDDo....',
  '.....ohhDDo.....',
  '......oDDo......',
  '.......oo.......',
  '................',
];

const PIXEL_COLORS: Record<string, string> = {
  o: '#1a0f2e',
  g: '#ffc84a',
  G: '#ffe79a',
  d: '#d98a1f',
  p: '#ff3da8',
  P: '#ff9ad3',
  q: '#b81e78',
  W: '#ffffff',
  h: '#ff4f9f',
  H: '#ffa3cf',
  D: '#c2246f',
};
/** 하트에서 아직 차지 않은 칸 */
const EMPTY_COLORS: Record<string, string> = {
  H: '#5b3b66',
  W: '#7a5585',
  h: '#3d2850',
  D: '#2f1d42',
};

/** 하트 안쪽 12줄 중 비어 있는 윗부분의 끝 줄 */
export function getHeartEmptyUntilRow(affection: number): number {
  const ratio = Math.min(1, Math.max(0, affection / 100));
  return 14 - Math.round(12 * ratio);
}

function PixelIcon({ rows, emptyUntilRow = 0 }: { rows: readonly string[]; emptyUntilRow?: number }) {
  return (
    <svg width="28" height="28" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) =>
        Array.from(row, (key, x) => {
          if (key === '.') return null;
          const fill = (y < emptyUntilRow && EMPTY_COLORS[key]) || PIXEL_COLORS[key];
          return <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={fill} />;
        }),
      )}
    </svg>
  );
}

function SideTab({
  label,
  value,
  color,
  icon,
  testId,
  onClick,
}: {
  label: string;
  value: string;
  color: string;
  icon: ReactNode;
  testId: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rt-home-tab"
      style={{ '--tab': color } as CSSProperties}
      aria-label={label}
      data-testid={testId}
      onClick={onClick}
    >
      <span className="rt-home-tab__plate" aria-hidden="true">
        <span className="rt-home-tab__icon">{icon}</span>
        <span className="rt-home-tab__text">
          <span className="rt-home-tab__label">{label}</span>
          <span className="rt-arcade rt-home-tab__value" data-testid={`${testId}-value`}>
            {value}
          </span>
        </span>
      </span>
    </button>
  );
}

/** 홈 오른쪽 끝에 꽂힌 사이드 탭: 선물 · 호감도 · 동행 (인선 B안 2026-12-24) */
export function HomeSideTabs({
  companion,
  affection,
  giftsRemaining,
  assetBaseUrl,
  onOpenGift,
  onOpenAffection,
  onOpenCompanion,
}: {
  companion: CompanionId;
  affection: number;
  giftsRemaining: number;
  assetBaseUrl: string;
  onOpenGift: () => void;
  onOpenAffection: () => void;
  onOpenCompanion: () => void;
}) {
  return (
    <aside className="rt-home__side-actions" aria-label="동료 상호작용">
      <SideTab
        label="선물"
        value={`${giftsRemaining}/${GIFT_DAILY_LIMIT}`}
        color="#ffc84a"
        icon={<PixelIcon rows={GIFT_ROWS} />}
        testId="home-gift-btn"
        onClick={onOpenGift}
      />
      <SideTab
        label="호감도"
        value={String(affection)}
        color="#ff5fae"
        icon={<PixelIcon rows={HEART_ROWS} emptyUntilRow={getHeartEmptyUntilRow(affection)} />}
        testId="home-affection-btn"
        onClick={onOpenAffection}
      />
      <SideTab
        label="동행"
        value={companion.toUpperCase()}
        color={COMPANION_COLORS[companion]}
        icon={
          <img
            src={`${assetBaseUrl}assets/ui/home/face_${companion}.png`}
            alt=""
            className="rt-home-tab__face"
            draggable={false}
          />
        }
        testId="home-companion-btn"
        onClick={onOpenCompanion}
      />
    </aside>
  );
}
