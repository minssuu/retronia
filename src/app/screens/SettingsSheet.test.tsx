import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveData, type SaveData } from '@/services';
import { ToastProvider } from '@/ui/components';
import { SelectAppearanceContext } from '@/app/lucidAppearance';
import { PC_BATTLE_PREF_KEY, setPcBattlePreference } from '@/app/pcBattleMode';
import { HomeScreen } from './PlaceholderScreens';
import { PrologueScreen } from './PrologueScreen';

function mockPcViewport(isPc: boolean) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: isPc ? 1440 : 390,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches:
        isPc && (query === '(pointer: fine)' || query === '(hover: hover)'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function mockFullscreenSupport(supported: boolean) {
  Object.defineProperty(document.documentElement, 'requestFullscreen', {
    configurable: true,
    writable: true,
    value: supported ? vi.fn(async () => {}) : undefined,
  });
}

function makeSave(realName = '홍길동'): SaveData {
  return {
    ...createDefaultSaveData(),
    profile: { realName, prologueSeen: true },
  };
}

function RenderHomeWithSettings({
  initialSave,
  onSelectAppearanceSpy,
}: {
  initialSave: SaveData;
  onSelectAppearanceSpy?: (id: string) => void;
}) {
  const [save, setSave] = useState<SaveData>(initialSave);
  const handleSelectAppearance = (id: string) => {
    onSelectAppearanceSpy?.(id);
    setSave((prev) => ({ ...prev, wardrobe: { ...prev.wardrobe, appearanceId: id } }));
  };

  return (
    <ToastProvider>
      <SelectAppearanceContext.Provider value={handleSelectAppearance}>
        <HomeScreen
          session={null}
          saveData={save}
          onNavigate={vi.fn()}
          onSelectStage={vi.fn()}
          onSelectFeaturedCompanion={vi.fn()}
          onUpdateRealName={vi.fn()}
          onToggleFullscreen={vi.fn()}
          onToggleSound={vi.fn()}
          onSignOut={vi.fn()}
        />
      </SelectAppearanceContext.Provider>
    </ToastProvider>
  );
}

describe('SettingsSheet 문구·루시드 외형 UI', () => {
  const originalMatchMedia = window.matchMedia;
  const originalInnerWidth = window.innerWidth;
  const originalRequestFullscreen = document.documentElement.requestFullscreen;

  beforeEach(() => {
    window.localStorage?.removeItem?.(PC_BATTLE_PREF_KEY);
    setPcBattlePreference(true);
    mockPcViewport(true);
    mockFullscreenSupport(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      writable: true,
      value: originalRequestFullscreen,
    });
    window.localStorage?.removeItem?.(PC_BATTLE_PREF_KEY);
    setPcBattlePreference(true);
  });

  it('설정 창 새 문구 4곳을 확정된 텍스트대로 표시하고 본명이 입력칸에 채워져 있다', () => {
    const save = makeSave('홍길동');
    render(<RenderHomeWithSettings initialSave={save} />);

    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }));
    const dialog = screen.getByRole('dialog', { name: '설정' });

    // 1. 이름 칸: "완성형", "현재: ○○" 제거, 기존 본명 유지
    const nameInput = within(dialog).getByLabelText('본명 변경 (한글 1~6자)');
    expect(nameInput).toHaveValue('홍길동');
    expect(dialog.textContent).not.toContain('완성형');
    expect(dialog.textContent).not.toContain('현재:');

    // 2. 외형 칸 제목
    const appearanceSection = within(dialog).getByTestId('settings-appearance');
    expect(within(appearanceSection).getByText('루시드 외형')).toBeInTheDocument();

    // 3. 전체화면 칸 (지원 기기)
    const fullscreenRow = within(dialog).getByTestId('settings-fullscreen-row');
    expect(within(fullscreenRow).getByText('전체화면 (안드로이드)')).toBeInTheDocument();
    expect(
      within(fullscreenRow).getByText('다음 로그인 때도 자동으로 전체화면으로 설정됩니다.'),
    ).toBeInTheDocument();

    // 4. PC 전투 칸: 켜짐·꺼짐 모두 같은 한 문장 유지
    const pcRow = within(dialog).getByTestId('settings-pc-battle-row');
    expect(within(pcRow).getByText('PC 전용 전투 화면')).toBeInTheDocument();
    expect(within(pcRow).getByText('전투 화면을 창 전체 크기로 넓힙니다.')).toBeInTheDocument();

    const pcToggle = within(pcRow).getByTestId('settings-pc-battle-toggle');
    expect(pcToggle).toHaveTextContent('켜짐');
    fireEvent.click(pcToggle);
    expect(pcToggle).toHaveTextContent('꺼짐');
    expect(within(pcRow).getByText('전투 화면을 창 전체 크기로 넓힙니다.')).toBeInTheDocument();

    // 사운드, 프롤로그 다시 보기, 로그아웃 문구 유지
    expect(within(dialog).getByText('사운드')).toBeInTheDocument();
    expect(within(dialog).getByTestId('settings-prologue-btn')).toHaveTextContent('프롤로그 다시 보기');
    expect(within(dialog).getByTestId('settings-logout-btn')).toHaveTextContent('로그아웃');
  });

  it('전체화면을 지원하지 않는 기기에서는 미지원 안내 문구를 보여 주고 버튼을 비활성화한다', () => {
    mockFullscreenSupport(false);
    const save = makeSave('홍길동');
    render(<RenderHomeWithSettings initialSave={save} />);

    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }));
    const fullscreenRow = screen.getByTestId('settings-fullscreen-row');
    expect(within(fullscreenRow).getByText('전체화면 (안드로이드)')).toBeInTheDocument();
    expect(
      within(fullscreenRow).getByText('이 기기에서는 전체화면을 지원하지 않습니다.'),
    ).toBeInTheDocument();
    expect(within(fullscreenRow).getByRole('button')).toBeDisabled();
  });

  it('설정 창 외형 고르기는 이름 글자 없이 aria-label만 제공하고 그림을 누르면 외형이 바뀐다', () => {
    const spy = vi.fn();
    const save = makeSave('홍길동');
    render(<RenderHomeWithSettings initialSave={save} onSelectAppearanceSpy={spy} />);

    fireEvent.click(screen.getByRole('button', { name: '설정 열기' }));
    const appearanceSection = screen.getByTestId('settings-appearance');

    // 화면에 "여자 루시드" / "남자 루시드" 글자가 보이지 않음
    expect(within(appearanceSection).queryByText('여자 루시드')).not.toBeInTheDocument();
    expect(within(appearanceSection).queryByText('남자 루시드')).not.toBeInTheDocument();
    expect(appearanceSection.textContent).not.toContain('여자 루시드');
    expect(appearanceSection.textContent).not.toContain('남자 루시드');

    // aria-label, aria-pressed, data-testid 유지
    const femaleBtn = within(appearanceSection).getByTestId('lucid-pick-f');
    const maleBtn = within(appearanceSection).getByTestId('lucid-pick-m');
    expect(femaleBtn).toHaveAttribute('aria-label', '여자 루시드');
    expect(maleBtn).toHaveAttribute('aria-label', '남자 루시드');
    expect(femaleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(maleBtn).toHaveAttribute('aria-pressed', 'false');

    // 남자 그림을 누르면 외형이 바로 바뀜 + 토스트 표시
    fireEvent.click(maleBtn);
    expect(spy).toHaveBeenCalledExactlyOnceWith('lucid_m1');
    expect(maleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(femaleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('루시드 외형을 바꿨어요.')).toBeInTheDocument();

    // 다시 여자 그림을 누르면 여자로 바뀜
    fireEvent.click(femaleBtn);
    expect(spy).toHaveBeenCalledWith('lucid_01');
    expect(femaleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(maleBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('프롤로그 외형 고르기 화면에는 여자 루시드·남자 루시드 글자가 그대로 남아 있다', () => {
    render(
      <PrologueScreen
        saveData={createDefaultSaveData()}
        onSaveRealName={vi.fn()}
        onSaveAppearance={vi.fn()}
        onComplete={vi.fn()}
      />,
    );

    // 본명 입력 줄까지 진행
    for (let i = 0; i < 20; i++) {
      if (screen.queryByTestId('realname-prompt')) break;
      const dialogBtn = document.querySelector('.rt-dialog') as HTMLElement;
      fireEvent.click(dialogBtn);
      fireEvent.click(dialogBtn);
    }

    fireEvent.change(screen.getByLabelText(/본명 입력/), { target: { value: '홍길동' } });
    fireEvent.click(screen.getByRole('button', { name: '확인' }));

    expect(screen.getByTestId('appearance-prompt')).toBeInTheDocument();
    expect(screen.getByText('여자 루시드')).toBeInTheDocument();
    expect(screen.getByText('남자 루시드')).toBeInTheDocument();
    expect(screen.getByTestId('lucid-pick-f')).toHaveTextContent('여자 루시드');
    expect(screen.getByTestId('lucid-pick-m')).toHaveTextContent('남자 루시드');
  });
});
