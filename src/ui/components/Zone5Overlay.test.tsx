import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { extendZone5Hud } from '@/app/stage51Game';
import type { HudSnapshot } from '@/shared/game-interface';
import { Zone5Overlay } from './Zone5Overlay';

const base = { lucid: { hp: 1, hpMax: 1 }, companions: [], cooldowns: {} } as unknown as HudSnapshot;

describe('Zone5Overlay', () => {
  it('기억 회수 중이면 카드를, 명령 입력 중이면 버튼 순서를 띄운다', () => {
    const hud = extendZone5Hud('51', base, {
      memory: 'm01',
      command: { active: true, seq: ['attack', 'skill1', 'buff'], idx: 1, locked: 0 },
    } as never);
    expect(hud.zone5Memory).toBe('m01');
    render(<Zone5Overlay hud={hud} />);
    expect(screen.getByTestId('zone5-memory')).toHaveTextContent('기억 회수');
    expect(screen.getByTestId('zone5-command')).toHaveTextContent('공격');
    expect(screen.getByTestId('zone5-command')).toHaveTextContent('버프');
  });
  it('아무 일도 없으면 그리지 않는다', () => {
    const hud = extendZone5Hud('52', base, { memory: null, command: null } as never);
    const { container } = render(<Zone5Overlay hud={hud} />);
    expect(container).toBeEmptyDOMElement();
  });
});
