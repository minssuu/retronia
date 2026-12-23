import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CENSORED_REAL_NAME,
  createDefaultSaveData,
  getPrologueScript,
  getSpeakerMeta,
} from '@/services';
import { PrologueScreen } from './PrologueScreen';

function completeAndAdvanceDialog() {
  const dialogBtn = document.querySelector('.rt-dialog') as HTMLElement;
  fireEvent.click(dialogBtn);
  fireEvent.click(dialogBtn);
}

describe('PrologueScreen', () => {
  afterEach(() => {
    cleanup();
  });

  it('plays prologue.json by structure, censors {realName}, validates realName input, and advances directly to next line', () => {
    const onSaveRealName = vi.fn();
    const onSaveAppearance = vi.fn();
    const onComplete = vi.fn();
    const script = getPrologueScript();

    render(
      <PrologueScreen
        saveData={createDefaultSaveData()}
        onSaveRealName={onSaveRealName}
        onSaveAppearance={onSaveAppearance}
        onComplete={onComplete}
      />,
    );

    expect(screen.getByRole('button', { name: '건너뛰기' })).toBeInTheDocument();

    let sawCensoredLine = false;
    let sawRealNameInput = false;

    for (let i = 0; i < script.lines.length; i++) {
      const line = script.lines[i]!;
      const meta = getSpeakerMeta(line.speaker);
      const root = screen.getByLabelText('프롤로그 화면');

      expect(root).toHaveAttribute('data-line-index', String(i));
      if (line.effect) {
        expect(root).toHaveAttribute('data-effect', line.effect);
      }

      if (line.input === 'realName') {
        sawRealNameInput = true;
        const prompt = screen.getByTestId('realname-prompt');
        const hasBlank = line.text.includes('___');

        // system 화자 본명 입력창에는 "루시드" 이름표와 따옴표 미리보기가 없어야 함
        if (!meta.name) {
          expect(document.querySelector('.rt-dialog__tag')).toBeNull();
        }
        if (!hasBlank) {
          expect(prompt).toHaveTextContent(line.text);
          expect(prompt.textContent).not.toMatch(/[“”]/);
        }

        const input = screen.getByLabelText(/본명 입력/);
        const confirmBtn = screen.getByRole('button', { name: '확인' });

        // Rejects non-Hangul
        fireEvent.change(input, { target: { value: 'abc' } });
        fireEvent.click(confirmBtn);
        expect(screen.getByRole('alert')).toHaveTextContent('완성형 한글');

        // Accepts valid Hangul 1..6 chars
        fireEvent.change(input, { target: { value: '인선' } });
        fireEvent.click(confirmBtn);

        expect(onSaveRealName).toHaveBeenCalledWith('인선');

        // 이름 다음에 루시드 외형을 고른다. 처음에는 여자 루시드가 선택돼 있다
        expect(screen.getByTestId('appearance-prompt')).toBeInTheDocument();
        expect(root).toHaveAttribute('data-line-index', String(i));
        expect(screen.getByRole('button', { name: '여자 루시드' })).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(screen.getByRole('button', { name: '남자 루시드' }));
        expect(screen.getByRole('button', { name: '남자 루시드' })).toHaveAttribute('aria-pressed', 'true');
        expect(onSaveAppearance).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '이 모습으로 시작' }));
        expect(onSaveAppearance).toHaveBeenCalledExactlyOnceWith('lucid_m1');

        if (hasBlank) {
          completeAndAdvanceDialog();
        } else {
          // v0.2: 입력값을 루시드 대사로 되묻지 않고 바로 다음 줄로 이동
          expect(screen.queryByText(/내 이름은 인선/)).not.toBeInTheDocument();
        }
        continue;
      }

      // Standard DialogBox line
      const tag = document.querySelector('.rt-dialog__tag');
      if (meta.name) {
        expect(tag).toHaveTextContent(meta.name);
      } else {
        expect(tag).toBeNull();
      }

      // First click finishes typewriter so full text can be checked
      const dialogBtn = document.querySelector('.rt-dialog') as HTMLElement;
      fireEvent.click(dialogBtn);

      const renderedText = document.querySelector('.rt-dialog__text')?.textContent ?? '';
      if (line.text.includes('{realName}')) {
        sawCensoredLine = true;
        expect(renderedText).toContain(CENSORED_REAL_NAME);
        expect(renderedText).not.toContain('{realName}');
      } else {
        expect(renderedText).toBe(line.text);
      }

      // Second click advances to next line
      fireEvent.click(dialogBtn);
    }

    expect(sawCensoredLine).toBe(true);
    expect(sawRealNameInput).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('SKIP: 처음이면 이름·외형만 정하고 끝나고, 이름이 있으면 바로 끝난다', () => {
    const calls: string[] = [];
    const renderPrologue = (saveData: ReturnType<typeof createDefaultSaveData>) =>
      render(
        <PrologueScreen
          saveData={saveData}
          onSaveRealName={(name) => void calls.push(`name:${name}`)}
          onSaveAppearance={(id) => void calls.push(`look:${id}`)}
          onComplete={() => void calls.push('complete')}
        />,
      );

    renderPrologue(createDefaultSaveData());
    fireEvent.click(screen.getByTestId('prologue-skip'));
    expect(calls).toEqual([]);
    // 이름·외형을 정하는 동안에는 SKIP이 없다
    expect(screen.queryByTestId('prologue-skip')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/본명 입력/), { target: { value: '홍길동' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    expect(screen.queryByTestId('prologue-skip')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '남자 루시드' }));
    fireEvent.click(screen.getByRole('button', { name: '이 모습으로 시작' }));
    expect(calls).toEqual(['name:홍길동', 'look:lucid_m1', 'complete']);
    cleanup();

    calls.length = 0;
    const named = createDefaultSaveData();
    renderPrologue({ ...named, profile: { ...named.profile, realName: '홍길동' } });
    fireEvent.click(screen.getByTestId('prologue-skip'));
    expect(calls).toEqual(['complete']);
  });
});
