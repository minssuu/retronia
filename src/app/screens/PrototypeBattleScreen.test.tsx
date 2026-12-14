import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PrototypeBattleScreen } from './PrototypeBattleScreen';

it('프로토타입 전투: 처치·별을 세고 완주 후 나가면 클리어 결과를 보내고 스토리로 돌아간다', () => {
  const onStageResult = vi.fn();
  const onNavigate = vi.fn();
  render(<PrototypeBattleScreen stageId="stage_1_2" onStageResult={onStageResult} onNavigate={onNavigate} />);
  const frame = screen.getByTitle(/1-2 전투/) as HTMLIFrameElement;
  expect(frame.getAttribute('src')).toMatch(/adventure\/index\.html$/);
  const send = (data: object) =>
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'retronia-adventure', ...data }, source: frame.contentWindow }));
  send({ kind: 'kill' });
  send({ kind: 'kill' });
  send({ kind: 'star' });
  window.dispatchEvent(new MessageEvent('message', { data: { source: 'retronia-adventure', kind: 'kill' } })); // 다른 출처 무시
  send({ kind: 'exit', completed: true });
  expect(onStageResult).toHaveBeenCalledTimes(1);
  const [result, base] = onStageResult.mock.calls[0]!;
  expect(result).toMatchObject({ stageId: 'stage_1_2', outcome: 'clear' });
  expect(result.rewards.currency).toBe(base.currency + 2 * 5 + 2);
  expect(onNavigate).toHaveBeenCalledWith('/story');
});

it('완주 전에 나가면 결과 없이 돌아간다', () => {
  const onStageResult = vi.fn();
  const onNavigate = vi.fn();
  render(<PrototypeBattleScreen onStageResult={onStageResult} onNavigate={onNavigate} />);
  const frame = screen.getByTitle(/1-1 전투/) as HTMLIFrameElement;
  window.dispatchEvent(new MessageEvent('message', { data: { source: 'retronia-adventure', kind: 'exit' }, source: frame.contentWindow }));
  expect(onStageResult).not.toHaveBeenCalled();
  expect(onNavigate).toHaveBeenCalledWith('/story');
});
