import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPrologueScript, LocalProfileStore } from '@/services';
import { PrologueScreen } from './PrologueScreen';

function advanceDialog() {
  const dialogBtn = screen.getByRole('button');
  // First click completes typewriter, second click advances to next line
  fireEvent.click(dialogBtn);
  fireEvent.click(dialogBtn);
}

describe('PrologueScreen', () => {
  afterEach(() => {
    cleanup();
  });

  it('plays prologue.json, censors {realName}, validates realName input, and marks prologueSeen on finish', () => {
    const store = new LocalProfileStore();
    store.resetProfile('user_test');
    const onComplete = vi.fn();
    const script = getPrologueScript();

    render(
      <PrologueScreen
        session={{
          user: { id: 'user_test', email: 'test@retronia.app', createdAt: '2026-12-14T00:00:00Z' },
          accessToken: 'tok',
          expiresAtMs: Date.now() + 10000,
        }}
        store={store}
        onComplete={onComplete}
      />,
    );

    // No skip button anywhere
    expect(screen.queryByRole('button', { name: /건너뛰기|스킵|skip/i })).not.toBeInTheDocument();

    // Line 0: narration (no name tag)
    expect(document.querySelector('.rt-dialog__tag')).toBeNull();
    advanceDialog();

    // Line 1: system (no name tag, glitch effect)
    expect(document.querySelector('.rt-dialog__tag')).toBeNull();
    expect(screen.getByLabelText('프롤로그 화면')).toHaveAttribute('data-effect', 'glitch');
    advanceDialog();

    // Line 2: null_boss with {realName} -> ■■■ and glitch tone
    expect(document.querySelector('.rt-dialog__tag')).toHaveTextContent('NULL');
    fireEvent.click(screen.getByRole('button')); // complete typewriter
    expect(screen.getByText('…찾았다, ■■■.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button')); // advance to line 3

    // Line 3: narration flash -> advance to line 4
    advanceDialog();

    // Line 4: log ("깨어났나, 루시드.") -> advance to line 5 (realName input!)
    expect(document.querySelector('.rt-dialog__tag')).toHaveTextContent('로그');
    advanceDialog();

    // Line 5: realName input form
    const input = screen.getByLabelText(/본명 입력/);
    const confirmBtn = screen.getByRole('button', { name: '확인' });

    // Rejects English / jamo / too long
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(confirmBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('완성형 한글');

    // Accepts valid Hangul 1~6 chars
    fireEvent.change(input, { target: { value: '인선' } });
    fireEvent.click(confirmBtn);

    // Saves to profile store and shows filled Lucid line
    expect(store.getProfile('user_test').realName).toBe('인선');
    expect(document.querySelector('.rt-dialog__tag')).toHaveTextContent('루시드');
    fireEvent.click(screen.getByRole('button')); // finish typing
    expect(screen.getByText('내 이름은 인선인데..?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button')); // advance to line 6

    // Advance remaining lines (6 .. script.lines.length - 1)
    for (let i = 6; i < script.lines.length; i++) {
      advanceDialog();
    }

    expect(store.getProfile('user_test').prologueSeen).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
