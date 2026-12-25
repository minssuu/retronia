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
import { createDefaultSaveData, getStoryScript } from '@/services';
import { mapBossHud } from '@/app/bossHud';
import { extendZone5Hud } from '@/app/stage51Game';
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

function makeBaseHud(overrides?: Partial<HudSnapshot>): HudSnapshot {
  return {
    lucid: { hp: 100, hpMax: 100 },
    companions: [{ id: 'log', hp: 100, hpMax: 100, onField: true }],
    cooldowns: {
      jump: { remainingMs: 0, totalMs: 0 },
      dash: { remainingMs: 0, totalMs: 1200 },
      attack: { remainingMs: 0, totalMs: 0 },
      skill1: { remainingMs: 0, totalMs: 6000 },
      skill2: { remainingMs: 0, totalMs: 4000 },
      skill3: { remainingMs: 0, totalMs: 15000 },
      buff: { remainingMs: 0, totalMs: 20000 },
    },
    disabledButtons: [],
    lockedButtons: [],
    buff: null,
    sp: { value: 0, max: 100, ultimateReady: false },
    statusEffects: [],
    currencyGained: 0,
    activeCompanion: 'log',
    stageProgress: 0,
    ...overrides,
  };
}

describe('BattleScreen v0.6 HUD & game module integration', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('mounts createGame, removes dev text & back button, and calls drawAvatarPortrait when available', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const drawPortrait = vi.fn();

    const { unmount } = render(
      <BattleScreen
        onNavigate={vi.fn()}
        createGameFn={createGameMock}
        drawAvatarPortraitFn={drawPortrait}
      />,
    );

    expect(controllers).toHaveLength(1);
    const ctrl = controllers[0]!;
    expect(ctrl.options.stageId).toBe('stage_1_1');
    expect(ctrl.options.companions).toEqual(['log']);
    expect(ctrl.options.avatar).toEqual(DEFAULT_AVATAR_LOADOUT);
    expect(ctrl.options.data.stage).toBeDefined();

    // No back button, no dev label
    expect(screen.queryByRole('button', { name: '전투 나가기' })).not.toBeInTheDocument();
    expect(screen.queryByText(/7-BTN COMMAND PAD/i)).not.toBeInTheDocument();

    // BattleTopBar v0.2: 루시드 얼굴·이름·스테이지 번호 삭제, 스테이지 목표 칸 표시
    expect(screen.queryByTestId('lucid-portrait')).not.toBeInTheDocument();
    expect(screen.getByTestId('battle-objective-card')).toBeInTheDocument();

    act(() => {
      ctrl.emit('ready', { stageId: 'stage_1_1' });
    });
    expect(ctrl.start).toHaveBeenCalledTimes(1);

    unmount();
    expect(ctrl.destroy).toHaveBeenCalledTimes(1);
  });

  it('renders silhouette portrait when drawAvatarPortrait is absent and renders status effect icons with fallback', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(
      <BattleScreen
        onNavigate={vi.fn()}
        createGameFn={createGameMock}
        drawAvatarPortraitFn={null}
      />,
    );
    const ctrl = controllers[0]!;

    expect(screen.queryByTestId('lucid-portrait')).not.toBeInTheDocument();
    expect(screen.getByTestId('battle-objective-card')).toBeInTheDocument();

    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          statusEffects: [
            { id: 'buff_power', kind: 'buff', remainingMs: 5000, totalMs: 8000 },
            { id: 'debuff_slow', kind: 'debuff', remainingMs: 2000, totalMs: 4000 },
          ],
        }),
      );
    });

    const buffIcon = screen.getByTestId('status-effect-buff_power');
    const debuffIcon = screen.getByTestId('status-effect-debuff_slow');
    expect(buffIcon).toHaveAttribute('data-status-kind', 'buff');
    expect(debuffIcon).toHaveAttribute('data-status-kind', 'debuff');

    const img = buffIcon.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toMatch(/assets\/game\/ui\/status\/buff_power\.png$/);

    // On image error -> falls back to colored dot cleanly
    fireEvent.error(img);
    expect(screen.getByTestId('status-fallback-buff_power')).toBeInTheDocument();
  });

  it('shows disabled F · 0% Ultimate button below SP 100, activates at SP 100, sends ultimate InputCommand, and supports ultimate hint', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    // Initially visible with F · 0% and disabled when SP < 100
    const initialUlt = document.querySelector('[data-action="ultimate"]') as HTMLButtonElement;
    expect(initialUlt).not.toBeNull();
    expect(initialUlt).toBeDisabled();
    expect(initialUlt).toHaveAttribute('data-ready', 'false');
    expect(initialUlt).toHaveTextContent('F · 0%');

    // Emit SP 100 ultimateReady + ultimate hint
    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          sp: { value: 100, max: 100, ultimateReady: true },
        }),
      );
      ctrl.emit('hint', {
        hintId: 'h_ult',
        target: 'ultimate',
        text: '필살기 발동!',
        show: true,
      });
    });

    const ultBtn = document.querySelector('[data-action="ultimate"]') as HTMLButtonElement;
    expect(ultBtn).not.toBeNull();
    expect(ultBtn).not.toBeDisabled();
    expect(ultBtn).toHaveAttribute('data-ready', 'true');
    expect(ultBtn).toHaveTextContent('F · 100%');
    expect(ultBtn).toHaveAttribute('data-hinted', 'true');
    expect(screen.getByTestId('battle-hint-bubble')).toHaveTextContent('필살기 발동!');
    expect(screen.getByTestId('hud-sp-value')).toHaveTextContent('100');

    // Press & release ultimate -> sends button:'ultimate'
    fireEvent.pointerDown(ultBtn, { pointerId: 10 });
    fireEvent.pointerUp(ultBtn, { pointerId: 10 });
    expect(ctrl.input).toHaveBeenNthCalledWith(1, {
      kind: 'button',
      button: 'ultimate',
      phase: 'press',
    });
    expect(ctrl.input).toHaveBeenNthCalledWith(2, {
      kind: 'button',
      button: 'ultimate',
      phase: 'release',
    });

    // When SP resets -> ultimate button returns to disabled F · 0%
    act(() => {
      ctrl.emit('hud', makeBaseHud({ sp: { value: 0, max: 100, ultimateReady: false } }));
    });
    const resetUlt = document.querySelector('[data-action="ultimate"]') as HTMLButtonElement;
    expect(resetUlt).toBeDisabled();
    expect(resetUlt).toHaveAttribute('data-ready', 'false');
  });

  it('hides minimap when length is 0 and renders markers/dots when length > 0', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    // length = 0 -> hidden
    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          minimap: {
            length: 0,
            lucidX: 0,
            view: { left: 0, right: 0 },
            companionX: null,
            enemies: [],
            markers: [],
          },
        }),
      );
    });
    expect(screen.queryByTestId('battle-minimap')).not.toBeInTheDocument();

    // length = 2600 -> rendered with markers, enemies, companion, lucid
    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          minimap: {
            length: 2600,
            lucidX: 820,
            view: { left: 650, right: 1040 },
            companionX: 780,
            enemies: [950, 990],
            markers: [
              { x: 800, kind: 'wave', cleared: true },
              { x: 1000, kind: 'gate', cleared: false },
              { x: 1200, kind: 'wave', cleared: false },
              { x: 1560, kind: 'gate', cleared: true },
              { x: 2550, kind: 'goal', cleared: false },
            ],
          },
        }),
      );
    });

    expect(screen.getByTestId('battle-minimap')).toBeInTheDocument();
    expect(screen.getByTestId('minimap-lucid')).toBeInTheDocument();
    expect(screen.getByTestId('minimap-companion')).toBeInTheDocument();
    expect(screen.getAllByTestId('minimap-enemy')).toHaveLength(2);
    expect(screen.getAllByTestId('minimap-wave')).toHaveLength(2);
    // Only uncleared gate is shown (cleared gate disappears)
    expect(screen.getAllByTestId('minimap-gate')).toHaveLength(1);
    expect(screen.getByTestId('minimap-goal')).toBeInTheDocument();
  });

  it('handles pause button, blur/hidden pause without auto-resume, and manual resume or exit', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const onNavigate = vi.fn();
    render(<BattleScreen onNavigate={onNavigate} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(ctrl.pause).toHaveBeenCalledWith('user');
    expect(screen.getByRole('dialog', { name: '일시정지' })).toBeInTheDocument();

    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    fireEvent(document, new Event('visibilitychange'));
    expect(ctrl.resume).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(ctrl.resume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: '일시정지' })).not.toBeInTheDocument();

    // Pause -> 나가기 navigates to /field
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    fireEvent.click(screen.getByRole('button', { name: '나가기' }));
    expect(onNavigate).toHaveBeenCalledWith('/field');
  });

  it('plays battle dialogue from stage_1_1.json, blocks pad input, and calls dialogueDone', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    act(() => {
      ctrl.emit('dialogue', { requestId: 'req_first_bug', scriptId: 's11_first_bug' });
    });

    expect(screen.getByTestId('battle-dialogue-layer')).toBeInTheDocument();

    // 점프 버튼은 없어졌으므로(스틱 위로 점프) 대시 버튼으로 입력 차단 확인
    const dashBtn = document.querySelector('[data-action="dash"]') as HTMLElement;
    fireEvent.pointerDown(dashBtn, { pointerId: 1 });
    expect(ctrl.input).not.toHaveBeenCalled();

    const script = getStoryScript('s11_first_bug');
    expect(script).not.toBeNull();
    for (const line of script!.lines) {
      const dialogBtn = screen
        .getByTestId('battle-dialogue-layer')
        .querySelector('button') as HTMLElement;
      fireEvent.click(dialogBtn);
      expect(screen.getByText(line.text)).toBeInTheDocument();
      fireEvent.click(dialogBtn);
    }

    expect(ctrl.dialogueDone).toHaveBeenCalledWith('req_first_bug');
    expect(screen.queryByTestId('battle-dialogue-layer')).not.toBeInTheDocument();
  });

  it('reflects lockedButtons, buff timer, currencyGained, cooldowns, and companion chip', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(<BattleScreen onNavigate={vi.fn()} createGameFn={createGameMock} />);
    const ctrl = controllers[0]!;

    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          lucid: { hp: 25, hpMax: 100 },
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
        }),
      );
    });

    expect(screen.getByTestId('hud-hp-value')).toHaveTextContent('025');
    expect(screen.getByText('3.2')).toBeInTheDocument();
    expect(screen.getByTestId('battle-objective-card')).toHaveTextContent('균열 정화');
    expect(screen.getByTestId('battle-currency-gained')).toHaveTextContent('18');
    // 1~3장에는 버프 버튼이 없다(틸트 합류 전). 버프 남은 시간 배지는 BattlePad 단위 테스트에서 확인
    expect(document.querySelector('[data-action="buff"]')).toBeNull();
    expect(screen.queryByTestId('buff-remaining-badge')).toBeNull();

    const dashBtn = document.querySelector('[data-action="dash"]') as HTMLElement;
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
    expect(screen.getByTestId('stage-result')).toHaveTextContent('CLEAR!');
    expect(screen.getByText('+120')).toBeInTheDocument();

    act(() => {
      first.emit('result', {
        ...clearResult,
        outcome: 'fail',
        rewards: { currency: 999, ap: 99, affection: {}, itemIds: [] },
      });
    });
    expect(screen.getByTestId('stage-result')).toHaveTextContent('CLEAR!');
    expect(screen.queryByText('+999')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '재도전' }));
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(controllers).toHaveLength(2);
    expect(screen.getByTestId('battle-canvas-host').querySelectorAll('canvas')).toHaveLength(1);
  });

  it('forwards selected stageId, stage JSON, save companions, and stage rewards to createGame and onStageResult', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const onStageResult = vi.fn();
    const onSelectStage = vi.fn();
    const save = {
      ...createDefaultSaveData(),
      story: {
        ...createDefaultSaveData().story,
        clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4'],
      },
      party: { joined: ['log' as const], featuredCompanion: 'log' as const },
    };

    render(
      <BattleScreen
        stageId="stage_1_5"
        saveData={save}
        onStageResult={onStageResult}
        onNavigate={vi.fn()}
        onSelectStage={onSelectStage}
        createGameFn={createGameMock}
      />,
    );

    const ctrl = controllers[0]!;
    expect(ctrl.options.stageId).toBe('stage_1_5');
    expect(ctrl.options.companions).toEqual(['log']);
    expect((ctrl.options.data.stage as { background?: string }).background).toBe('log_ice_cave');

    act(() => {
      ctrl.emit('result', {
        resultId: 'res_1_5_clear',
        stageId: 'stage_1_5',
        outcome: 'clear',
        elapsedMs: 32_000,
        rewards: { currency: 80, ap: 1, affection: { log: 3 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      });
    });

    expect(onStageResult).toHaveBeenCalledWith(
      expect.objectContaining({ stageId: 'stage_1_5', outcome: 'clear' }),
      expect.objectContaining({ currency: 55, ap: 1 }),
    );
    // 1-4 동굴(stage_1_5) 클리어 후 다음 스테이지(1-5 잠든 기사의 성) 버튼이 노출됨
    expect(screen.getByRole('button', { name: /다음 ▶ 1-5/ })).toBeInTheDocument();
  });

  it('displays WAVE n / 5 in BattleTopBar for stage_2_1 and hides next-stage button after clearing 2-1', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const onStageResult = vi.fn();
    const save = {
      ...createDefaultSaveData(),
      story: {
        ...createDefaultSaveData().story,
        clearedStages: ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6'],
      },
      party: { joined: ['log' as const], featuredCompanion: 'log' as const },
    };

    render(
      <BattleScreen
        stageId="stage_2_1"
        saveData={save}
        onStageResult={onStageResult}
        onNavigate={vi.fn()}
        onSelectStage={vi.fn()}
        createGameFn={createGameMock}
      />,
    );

    const ctrl = controllers[0]!;
    expect(ctrl.options.stageId).toBe('stage_2_1');

    act(() => {
      ctrl.emit('hud', makeBaseHud({ stageProgress: 3 / 5, activeCompanion: 'crack' }));
    });
    expect(screen.getByTestId('battle-objective-card')).toHaveTextContent('웨이브 돌파');
    expect(screen.getByTestId('objective-value')).toHaveTextContent('3 / 5');

    act(() => {
      ctrl.emit('result', {
        resultId: 'res_2_1_clear',
        stageId: 'stage_2_1',
        outcome: 'clear',
        elapsedMs: 40_000,
        rewards: { currency: 138, ap: 1, affection: { crack: 5 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: ['crack'],
      });
    });

    expect(onStageResult).toHaveBeenCalledWith(
      expect.objectContaining({ stageId: 'stage_2_1', outcome: 'clear', joinedCompanions: ['crack'] }),
      expect.objectContaining({ currency: 30, ap: 1 }),
    );
    expect(screen.getByRole('button', { name: /다음 ▶ 2-2/ })).toBeInTheDocument();
  });

  it('shows "다음 스테이지" button after clearing stage 1-2 and transitions to stage 1-3', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const onSelectStage = vi.fn();
    const save = {
      ...createDefaultSaveData(),
      story: {
        ...createDefaultSaveData().story,
        clearedStages: ['stage_1_1'],
      },
      party: { joined: ['log' as const], featuredCompanion: 'log' as const },
    };

    const { rerender } = render(
      <BattleScreen
        stageId="stage_1_2"
        saveData={save}
        onNavigate={vi.fn()}
        onSelectStage={onSelectStage}
        createGameFn={createGameMock}
      />,
    );

    const ctrl12 = controllers[0]!;
    expect(ctrl12.options.stageId).toBe('stage_1_2');

    act(() => {
      ctrl12.emit('result', {
        resultId: 'res_1_2_clear',
        stageId: 'stage_1_2',
        outcome: 'clear',
        elapsedMs: 15_000,
        rewards: { currency: 45, ap: 1, affection: { log: 3 }, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      });
    });

    const nextBtn = screen.getByRole('button', { name: '다음 ▶ 1-2' });
    expect(nextBtn).toBeInTheDocument();
    fireEvent.click(nextBtn);
    expect(onSelectStage).toHaveBeenCalledWith('stage_1_3');

    // Rerendering with stage_1_3 destroys previous game instance and mounts stage_1_3 cleanly
    rerender(
      <BattleScreen
        stageId="stage_1_3"
        saveData={{
          ...save,
          story: { ...save.story, clearedStages: ['stage_1_1', 'stage_1_2'] },
        }}
        onNavigate={vi.fn()}
        onSelectStage={onSelectStage}
        createGameFn={createGameMock}
      />,
    );

    expect(ctrl12.destroy).toHaveBeenCalledTimes(1);
    expect(controllers).toHaveLength(2);
    expect(controllers[1]!.options.stageId).toBe('stage_1_3');
    expect(screen.getByTestId('battle-canvas-host').querySelectorAll('canvas')).toHaveLength(1);
  });

  it('hides heal pack button when engine lacks useItem and manages heal uses, cooldown, and ok:true/false responses when supported', () => {
    vi.useFakeTimers();
    try {
      // 1) 프로토타입 엔진(useItem 없음)에서는 회복팩 버튼 숨김
      const { createGameMock: protoFactory } = createMockGameFactory();
      const first = render(
        <BattleScreen
          stageId="stage_1_3"
          saveData={{ ...createDefaultSaveData(), inventory: { healPack: 5 } }}
          onNavigate={vi.fn()}
          createGameFn={protoFactory}
        />,
      );
      expect(screen.queryByTestId('battle-heal-btn')).not.toBeInTheDocument();
      first.unmount();

      // 2) 본편 어댑터(useItem 지원): 보유 5개여도 이번 판 최대 3회 표시, ok:true일 때만 차감+10초 쿨타임
      const useItemSpy = vi.fn();
      let emitItemUsed: ((ev: { item: 'healPack'; ok: boolean }) => void) | null = null;
      const healAwareFactory: CreateGame = (host) => {
        const canvas = document.createElement('canvas');
        host.appendChild(canvas);
        const listeners = new Map<GameEventName, Set<(e: unknown) => void>>();
        emitItemUsed = (ev) => {
          for (const fn of listeners.get('itemUsed') ?? []) fn(ev);
        };
        return {
          start: () => {},
          pause: () => {},
          resume: () => {},
          resize: () => {},
          input: () => {},
          dialogueDone: () => {},
          useItem: useItemSpy,
          destroy: () => canvas.remove(),
          on(name, handler) {
            const set = listeners.get(name) ?? new Set();
            set.add(handler as (e: unknown) => void);
            listeners.set(name, set);
            return () => set.delete(handler as (e: unknown) => void);
          },
        };
      };

      const onConsumeHealPack = vi.fn();
      let owned = 5;
      const makeSave = () => ({ ...createDefaultSaveData(), inventory: { healPack: owned } });

      const { rerender } = render(
        <BattleScreen
          stageId="stage_1_1"
          saveData={makeSave()}
          onConsumeHealPack={() => {
            owned -= 1;
            onConsumeHealPack();
          }}
          onNavigate={vi.fn()}
          createGameFn={healAwareFactory}
        />,
      );

      const healBtn = screen.getByTestId('battle-heal-btn');
      expect(healBtn).not.toBeDisabled();
      expect(screen.getByTestId('battle-heal-count')).toHaveTextContent('3');

      // 실패 응답(ok: false) -> 개수·쿨타임 변동 없음
      fireEvent.pointerDown(healBtn, { pointerId: 1 });
      expect(useItemSpy).toHaveBeenCalledWith('healPack');
      act(() => {
        emitItemUsed?.({ item: 'healPack', ok: false });
      });
      expect(onConsumeHealPack).not.toHaveBeenCalled();
      expect(screen.getByTestId('battle-heal-count')).toHaveTextContent('3');
      expect(screen.queryByTestId('battle-heal-cooldown')).not.toBeInTheDocument();

      // 성공 응답(ok: true) -> 보유 차감 콜백 + 남은 사용 2 + 10초 쿨타임 시작
      fireEvent.pointerDown(healBtn, { pointerId: 2 });
      act(() => {
        emitItemUsed?.({ item: 'healPack', ok: true });
      });
      rerender(
        <BattleScreen
          stageId="stage_1_1"
          saveData={makeSave()}
          onConsumeHealPack={() => {
            owned -= 1;
            onConsumeHealPack();
          }}
          onNavigate={vi.fn()}
          createGameFn={healAwareFactory}
        />,
      );
      expect(onConsumeHealPack).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('battle-heal-count')).toHaveTextContent('2');
      expect(screen.getByTestId('battle-heal-cooldown')).toHaveTextContent('10');
      expect(screen.getByTestId('battle-heal-btn')).toBeDisabled();

      // 10초 경과 -> 쿨타임 종료, 다시 사용 가능
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.queryByTestId('battle-heal-cooldown')).not.toBeInTheDocument();
      expect(screen.getByTestId('battle-heal-btn')).not.toBeDisabled();

      // 2회 더 사용(총 3회 한도) -> 보유 2개 남아도 이번 판 0으로 비활성화
      for (let i = 0; i < 2; i++) {
        fireEvent.pointerDown(screen.getByTestId('battle-heal-btn'), { pointerId: 10 + i });
        act(() => {
          emitItemUsed?.({ item: 'healPack', ok: true });
        });
        act(() => {
          vi.advanceTimersByTime(10_000);
        });
      }
      rerender(
        <BattleScreen
          stageId="stage_1_1"
          saveData={makeSave()}
          onConsumeHealPack={onConsumeHealPack}
          onNavigate={vi.fn()}
          createGameFn={healAwareFactory}
        />,
      );
      expect(owned).toBe(2);
      expect(screen.getByTestId('battle-heal-count')).toHaveTextContent('0');
      expect(screen.getByTestId('battle-heal-btn')).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders optional boss overheat, gimmick, and telegraph sub-HUD below boss HP bar', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    render(
      <BattleScreen
        stageId="stage_2_5"
        onNavigate={vi.fn()}
        createGameFn={createGameMock}
      />,
    );
    const ctrl = controllers[0]!;

    // Optional fields absent -> sub-HUD not rendered
    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          boss: mapBossHud('25', { hp: 7000, hpMax: 7400, phase: 1 }),
        }),
      );
    });
    expect(screen.getByTestId('boss-hp-bar')).toBeInTheDocument();
    expect(screen.queryByTestId('boss-subhud')).not.toBeInTheDocument();

    // Optional fields present -> overheat, gimmick, telegraph banners render cleanly
    act(() => {
      ctrl.emit(
        'hud',
        makeBaseHud({
          boss: mapBossHud('25', {
            hp: 2600,
            hpMax: 7400,
            phase: 2,
            overheat: 0.82,
            gimmick: { label: '냉각 밸브 개방 1/2', progress: 0.5, urgent: true },
            telegraph: { label: '과열 충격파', hint: 'jump' },
          }),
        }),
      );
    });

    const overheat = screen.getByTestId('boss-overheat-bar');
    expect(overheat).toHaveAttribute('data-high', 'true');
    expect(overheat).toHaveTextContent('82%');

    const gimmick = screen.getByTestId('boss-gimmick-banner');
    expect(gimmick).toHaveAttribute('data-urgent', 'true');
    expect(gimmick).toHaveTextContent('냉각 밸브 개방 1/2');

    const telegraph = screen.getByTestId('boss-telegraph-banner');
    expect(telegraph).toHaveAttribute('data-hint', 'jump');
    expect(telegraph).toHaveTextContent('점프');
    expect(telegraph).toHaveTextContent('과열 충격파');
  });

  it('renders Stage 5-5 crack counter, compact minimap (lucid/normal/core dots), NULL say subtitle, and applies hits to stars', () => {
    const { createGameMock, controllers } = createMockGameFactory();
    const onStageResult = vi.fn();
    render(
      <BattleScreen
        stageId="stage_5_5"
        onStageResult={onStageResult}
        onNavigate={vi.fn()}
        createGameFn={createGameMock}
      />,
    );
    const ctrl = controllers[0]!;

    // Normal cracks (<10) + z5_null_move say event + core mark
    const hudLow = extendZone5Hud('55', makeBaseHud(), {
      hp: 175,
      sp: 0,
      buff: 0,
      dash: 0,
      cd: [0, 0, 0, 0],
      px: 960,
      cam: 320,
      W: 1280,
      world: 3840,
      enemies: [],
      wave: 0,
      kills: 0,
      boss: { hp: 14307, hpMax: 14307, phase: 1 },
      cracks: { count: 4, warn: 10, fail: 15 },
      marks: [
        { kind: 'crack', x: 400, y: 577, done: false },
        { kind: 'crack', x: 2400, y: 308, done: false, core: true },
        { kind: 'crack', x: 1200, y: 577, done: true },
      ],
      say: 'z5_null_move',
      hits: 6,
    });

    act(() => {
      ctrl.emit('hud', hudLow);
    });

    const counter = screen.getByTestId('stage55-cracks-counter');
    expect(counter).toHaveTextContent('균열 4 / 15');
    expect(counter).toHaveAttribute('data-warn', 'false');

    expect(screen.getByTestId('stage55-crack-minimap')).toBeInTheDocument();
    expect(screen.getByTestId('stage55-minimap-lucid')).toBeInTheDocument();
    const crackDots = screen.getAllByTestId('stage55-minimap-crack');
    expect(crackDots).toHaveLength(2);
    expect(crackDots[0]).toHaveAttribute('data-core', 'false');
    expect(crackDots[1]).toHaveAttribute('data-core', 'true');

    const sayEl = screen.getByTestId('stage55-null-say');
    expect(sayEl).toHaveTextContent('NULL');
    expect(sayEl).toHaveTextContent('…비켜.');

    // Warning threshold (>=10) + numeric cracks payload + direct Korean say string
    const hudWarn = extendZone5Hud('55', makeBaseHud(), {
      hp: 175,
      sp: 0,
      buff: 0,
      dash: 0,
      cd: [0, 0, 0, 0],
      px: 1920,
      cam: 1280,
      W: 1280,
      world: 3840,
      enemies: [],
      wave: 0,
      kills: 0,
      boss: { hp: 10500, hpMax: 14307, phase: 2 },
      cracks: 11,
      marks: [{ x: 3000, core: true }],
      say: '균열을 닫아도 끝은 같다.',
      hits: 6,
    });

    act(() => {
      ctrl.emit('hud', hudWarn);
    });

    expect(screen.getByTestId('stage55-cracks-counter')).toHaveTextContent('균열 11 / 15');
    expect(screen.getByTestId('stage55-cracks-counter')).toHaveAttribute('data-warn', 'true');
    expect(screen.getByTestId('stage55-null-say')).toHaveTextContent('균열을 닫아도 끝은 같다.');

    // Clear with cracksMax=9 and hits=6 -> 2 stars because hits > 5
    act(() => {
      ctrl.emit('result', {
        resultId: 'res_5_5_clear',
        stageId: 'stage_5_5',
        outcome: 'clear',
        elapsedMs: 180_000,
        cracksMax: 9,
        rewards: { currency: 100, ap: 3, affection: {}, itemIds: [] },
        seenEventIds: [],
        joinedCompanions: [],
      });
    });

    expect(onStageResult).toHaveBeenCalledWith(
      expect.objectContaining({ stageId: 'stage_5_5', outcome: 'clear', stars: 2 }),
      expect.anything(),
    );
  });
});
