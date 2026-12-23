import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WINDOW_EXIT_MS, WindowPresence } from './WindowPresence';

describe('WindowPresence', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('닫힐 때 마지막 내용을 붙잡고 있다가 모션이 끝나면 지우고, 도중에 다시 열면 살아난다', () => {
    vi.useFakeTimers();
    const ui = (open: boolean, text: string) => (
      <WindowPresence open={open}>
        <p>{text}</p>
      </WindowPresence>
    );
    const { rerender, container } = render(ui(false, '가'));
    expect(container).toBeEmptyDOMElement();

    rerender(ui(true, '가'));
    expect(container.firstElementChild).toHaveAttribute('data-win', 'open');

    rerender(ui(false, '나'));
    expect(screen.getByText('가')).toBeInTheDocument();
    expect(screen.queryByText('나')).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-win', 'closing');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');

    act(() => void vi.advanceTimersByTime(WINDOW_EXIT_MS / 2));
    rerender(ui(true, '다'));
    act(() => void vi.advanceTimersByTime(WINDOW_EXIT_MS * 2));
    expect(screen.getByText('다')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('data-win', 'open');

    rerender(ui(false, '다'));
    act(() => void vi.advanceTimersByTime(WINDOW_EXIT_MS));
    expect(container).toBeEmptyDOMElement();
  });
});
