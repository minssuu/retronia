import type { HudSnapshot } from '@/shared/game-interface';

/**
 * 5구역 본편이 웹에서는 그리지 않는 화면 위 표시.
 * - 기억 회수: 본편이 3초 멈추는 동안 「기억 회수」 카드를 띄운다(기억 조각 그림이 오기 전 임시 카드).
 * - 5-1 터미널 명령: 눌러야 할 버튼 순서와 현재 위치, 오답 잠금 시간을 띄운다.
 */
const CMD_LABEL: Record<string, { name: string; key: string }> = {
  attack: { name: '공격', key: 'CTRL' },
  skill1: { name: '광역', key: 'A' },
  skill2: { name: '원거리', key: 'S' },
  buff: { name: '버프', key: 'Q' },
};

export function Zone5Overlay({ hud }: { hud: HudSnapshot | null }) {
  const memory = hud?.zone5Memory ?? null;
  const cmd = hud?.zone5Command ?? null;
  if (!memory && !cmd) return null;
  return (
    <div className="rt-zone5-overlay" aria-live="polite" data-testid="zone5-overlay">
      {memory ? (
        <div className="rt-zone5-memory" data-testid="zone5-memory">
          <div className="rt-zone5-memory__card" />
          <div className="rt-zone5-memory__label">기억 회수</div>
        </div>
      ) : null}
      {cmd ? (
        <div className="rt-zone5-cmd" data-testid="zone5-command">
          {cmd.lockedMs > 0 ? (
            <div className="rt-zone5-cmd__lock">오류 · {Math.ceil(cmd.lockedMs / 1000)}초 잠김</div>
          ) : (
            <div className="rt-zone5-cmd__row">
              {cmd.seq.map((b, i) => {
                const l = CMD_LABEL[b] ?? { name: b, key: '' };
                const state = i < cmd.idx ? 'done' : i === cmd.idx ? 'now' : 'next';
                return (
                  <div key={i} className={`rt-zone5-cmd__chip rt-zone5-cmd__chip--${state}`}>
                    <span className="rt-zone5-cmd__key">{l.key}</span>
                    <span className="rt-zone5-cmd__name">{l.name}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
