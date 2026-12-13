import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData, getPrologueScript } from '@/services';
import { PrologueScreen } from './PrologueScreen';

function advanceDialog() {
  const dialogBtn = screen.getByRole('button');
  fireEvent.click(dialogBtn);
  fireEvent.click(dialogBtn);
}

describe('PrologueScreen', () => {
  afterEach(() => {
    cleanup();
  });

  it('plays prologue.json, censors {realName}, validates realName input, and calls callbacks', () => {
    const onSaveRealName = vi.fn();
    const onComplete = vi.fn();
    const script = getPrologueScript();

    render(
      <PrologueScreen
        saveData={createDefaultSaveData()}
        onSaveRealName={onSaveRealName}
        onComplete={onComplete}
      />,
    );

    expect(screen.queryByRole('button', { name: /건너뛰기|스킵|skip/i })).not.toBeInTheDocument();

    // Line 0: narration (no name tag)
    expect(document.querySelector('.rt-dialog__tag')).toBeNull();
    advanceDialog();

    // Line 1: system (no name tag, glitch effect)
    expect(document.querySelector('.rt-dialog__tag')).toBeNull();
    expect(screen.getByLabelText('프롤로그 화면')).toHaveAttribute('data-effect', 'glitch');
    advanceDialog();

    // Line 2: null_boss with {realName} -> ■■■
    expect(document.querySelector('.rt-dialog__tag')).toHaveTextContent('NULL');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('…찾았다, ■■■.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));

    // Line 3: flash, Line 4: log
    advanceDialog();
    expect(document.querySelector('.rt-dialog__tag')).toHaveTextContent('로그');
    advanceDialog();

    // Line 5: realName input form
    const input = screen.getByLabelText(/본명 입력/);
    const confirmBtn = screen.getByRole('button', { name: '확인' });

    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(confirmBtn);
    expect(screen.getByRole('alert')).toHaveTextContent('완성형 한글');

    fireEvent.change(input, { target: { value: '인선' } });
    fireEvent.click(confirmBtn);

    expect(onSaveRealName).toHaveBeenCalledWith('인선');
    expect(document.querySelector('.rt-dialog__tag')).toHaveTextContent('루시드');
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('내 이름은 인선인데..?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));

    for (let i = 6; i < script.lines.length; i++) {
      advanceDialog();
    }

    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
