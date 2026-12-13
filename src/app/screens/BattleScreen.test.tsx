import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  GameStartOptions,
  HudSnapshot,
  InputCommand,
  StageResult,
} from '@/shared/game-interface';
import { BattleScreen, DEFAULT_AVATAR_LOADOUT } from './BattleScreen';

interface MockGameController {
  options: GameStartOptions;
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  instance: GameInstance;
  start: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  input: ReturnType<typeof vi.fn>;
  dialogueDone: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  emit: <K extends GameEventName>(name: K, payload: GameEventMap[K]) => void;
}

function createMockGameFactory() {
  const controllers: MockGameController[] = [];

  const createGameMock: CreateGame = (container, options) => {
    const listeners = new Map<GameEventName, Set<(event: unknown) => void>>();
    const canvas = document.createElement('canvas');
    container.appendChild(canvas);

    const emit = <K extends GameEventName>(name: K, payload: GameEventMap[K]) => {
      const set = listeners.get(name);
      if (!set) return;
      for (const fn of set) fn(payload);
    };

    const start = vi.fn();
    const pause = vi.fn((reason) => emit('paused', { reason }));
    const resume = vi.fn(() => emit('resumed', {}));
    const resize = vi.fn();
    const input = vi.fn<(cmd: InputCommand) => void>();
    const dialogueDone = vi.fn<(requestId: string) => void>();
    const destroy = vi.fn(() => {
      canvas.remove();
      listeners.clear();
    });

    const instance: GameInstance = {
      start,
      pause,
      resume,
      resize,
      input,
      dialogueDone,
      destroy,
      on(name, handler) {
        const set = listeners.get(name) ?? new Set();
        set.add(handler as (event: unknown) => void);
        listeners.set(name, set);
        return () => set.delete(handler as (event: unknown) => void);
      },
    };

    controllers.push({
      options,
      container,
      canvas,
      instance,
      start,
      pause,
      resume,
      resize,
      input,
      dialogueDone,
      destroy,
      emit,
    });

    return instance;
  };

  return { createGameMock, controllers };
}

describe('BattleScreen game module integration', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('mounts createGame with stage_1_1 data (including data.stage), starts on ready, and cleans up on unmount', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const onNavigate = vi.fn();

    const { unmount } = render(
      <BattleScreen onNavigate={onNavigate} createGameFn={createGameMock} />,
    );

    expect(controllers).toHaveLength(1);
    const ctrl = controllers[0]!;
    expect(ctrl.options.stageId).toBe('stage_1_1');
    expect(ctrl.options.companions).toEqual(['log']);
    expect(ctrl.options.avatar).toEqual(DEFAULT_AVATAR_LOADOUT);
    expect(ctrl.options.data.testValues).toBeDefined();
    expect(ctrl.options.data.combat).toBeDefined();
    expect(ctrl.options.data.stage).toBeDefined();
    expect(ctrl.options.assetBaseUrl).toMatch(/assets\/game\/$/);

    expect(screen.getByTestId('battle-canvas-host').querySelectorAll('canvas')).toHaveLength(1);

    act(() => {
      ctrl.emit('ready', { stageId: 'stage_1_1' });
    });
    expect(ctrl.start).toHaveBeenCalledTimes(1);

    unmount();
    expect(ctrl.destroy).toHaveBeenCalledTimes(1);
    expect(ctrl.container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('handles pause button, blur/hidden pause without auto-resume, and manual resume', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(ctrl.pause).toHaveBeenCalledWith('user');
    expect(screen.getByRole('dialog', { name: '일시정지' })).toBeInTheDocument();

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    fireEvent(document, new Event('visibilitychange'));
    expect(ctrl.resume).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: '일시정지' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(ctrl.resume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: '일시정지' })).not.toBeInTheDocument();
  });

  it('plays battle dialogue from stage_1_1.json, blocks pad input, and calls dialogueDone', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    act(() => {
      ctrl.emit('dialogue', { requestId: 'req_first_bug', scriptId: 's11_first_bug' });
    });

    const layer = screen.getByTestId('battle-dialogue-layer');
    expect(layer).toBeInTheDocument();

    // Pad input is blocked while dialogue is open
    const jumpBtn = document.querySelector('[data-action="jump"]') as HTMLElement;
    fireEvent.pointerDown(jumpBtn, { pointerId: 1 });
    expect(ctrl.input).not.toHaveBeenCalled();

    // s11_first_bug has 2 lines
    const dialogBtn = layer.querySelector('button') as HTMLElement;
    // Line 1: complete + next
    fireEvent.click(dialogBtn);
    expect(screen.getByText('저기. 버그다.')).toBeInTheDocument();
    fireEvent.click(dialogBtn);

    // Line 2: complete + next -> triggers dialogueDone
    const dialogBtn2 = screen.getByTestId('battle-dialogue-layer').querySelector('button') as HTMLElement;
    fireEvent.click(dialogBtn2);
    expect(screen.getByText('지시해. 그럼 내가 나간다.')).toBeInTheDocument();
    fireEvent.click(dialogBtn2);

    expect(ctrl.dialogueDone).toHaveBeenCalledWith('req_first_bug');
    expect(screen.queryByTestId('battle-dialogue-layer')).not.toBeInTheDocument();
  });

  it('warns and immediately calls dialogueDone for unknown scriptId', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    act(() => {
      ctrl.emit('dialogue', { requestId: 'req_missing', scriptId: 'nonexistent_script' });
    });

    expect(warnSpy).toHaveBeenCalled();
    expect(ctrl.dialogueDone).toHaveBeenCalledWith('req_missing');
  });

  it('shows and hides hint highlight + bubble on hint events', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    act(() => {
      ctrl.emit('hint', {
        hintId: 'h_attack',
        target: 'attack',
        text: '공격 지시: 로그가 나가서 벤다',
        show: true,
      });
    });

    expect(screen.getByTestId('battle-hint-bubble')).toHaveTextContent('공격 지시: 로그가 나가서 벤다');
    expect(document.querySelector('[data-action="attack"]')).toHaveAttribute('data-hinted', 'true');

    act(() => {
      ctrl.emit('hint', {
        hintId: 'h_attack',
        target: 'attack',
        text: '',
        show: false,
      });
    });

    expect(screen.queryByTestId('battle-hint-bubble')).not.toBeInTheDocument();
    expect(document.querySelector('[data-action="attack"]')).not.toHaveAttribute('data-hinted');
  });

  it('reflects hud lockedButtons (padlock + blocks input), buff timer, currencyGained, cooldowns, and companion', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    const snapshot: HudSnapshot = {
      lucid: { hp: 72, hpMax: 100 },
      companions: [{ id: 'crack', hp: 100, hpMax: 100, onField: true }],
      cooldowns: {
        jump: { remainingMs: 0, totalMs: 0 },
        dash: { remainingMs: 0, totalMs: 1200 },
        attack: { remainingMs: 0, totalMs: 0 },
        skill1: { remainingMs: 3200, totalMs: 6000 },
        skill2: { remainingMs: 0, totalMs: 4000 },
        skill3: { remainingMs: 0, totalMs: 15000 },
        buff: { remainingMs: 0, totalMs: 20000 },
      },
      disabledButtons: ['skill3', 'dash'],
      lockedButtons: ['dash'],
      buff: { remainingMs: 5400, totalMs: 8000 },
      currencyGained: 18,
      activeCompanion: 'crack',
      stageProgress: 0.4,
    };

    act(() => {
      ctrl.emit('hud', snapshot);
    });

    expect(screen.getByText('72/100')).toBeInTheDocument();
    expect(screen.getByText('3.2')).toBeInTheDocument();
    expect(screen.getByText('동행: 크랙')).toBeInTheDocument();
    expect(screen.getByTestId('battle-currency-gained')).toHaveTextContent('18');
    expect(screen.getByTestId('buff-remaining-badge')).toHaveTextContent('5.4s');

    // skill3 is disabled (not locked), dash is locked (padlock + blocked input)
    const skill3Btn = document.querySelector('[data-action="skill3"]') as HTMLElement;
    const dashBtn = document.querySelector('[data-action="dash"]') as HTMLElement;
    expect(skill3Btn).toBeDisabled();
    expect(skill3Btn).not.toHaveAttribute('data-locked');
    expect(dashBtn).toBeDisabled();
    expect(dashBtn).toHaveAttribute('data-locked', 'true');

    fireEvent.pointerDown(dashBtn, { pointerId: 9 });
    expect(ctrl.input).not.toHaveBeenCalled();
  });

  it('deduplicates resultId and recreates a fresh game instance on retry', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const first = controllers[0]!;

    const clearResult: StageResult = {
      resultId: 'res_001',
      stageId: 'stage_1_1',
      outcome: 'clear',
      elapsedMs: 14500,
      rewards: { currency: 120, ap: 3, affection: { log: 5 }, itemIds: [] },
      seenEventIds: [],
      joinedCompanions: [],
    };

    act(() => {
      first.emit('result', clearResult);
    });
    expect(screen.getByText('STAGE CLEAR')).toBeInTheDocument();
    expect(screen.getByText('+120')).toBeInTheDocument();

    act(() => {
      first.emit('result', {
        ...clearResult,
        outcome: 'fail',
        rewards: { currency: 999, ap: 99, affection: {}, itemIds: [] },
      });
    });
    expect(screen.getByText('STAGE CLEAR')).toBeInTheDocument();
    expect(screen.queryByText('+999')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '재도전' }));
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(controllers).toHaveLength(2);
    expect(screen.getByTestId('battle-canvas-host').querySelectorAll('canvas')).toHaveLength(1);
  });
});
