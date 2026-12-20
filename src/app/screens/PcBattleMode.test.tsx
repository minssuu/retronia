import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  HudSnapshot,
  InputCommand,
} from '@/shared/game-interface';
import { createDefaultSaveData } from '@/services';
import { getPcBattlePreference, PC_BATTLE_PREF_KEY, setPcBattlePreference } from '@/app/pcBattleMode';
import { BattleScreen } from './BattleScreen';

function mockViewport({
  width,
  finePointer,
  hover,
}: {
  width: number;
  finePointer: boolean;
  hover: boolean;
}) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches:
        query === '(pointer: fine)'
          ? finePointer
          : query === '(hover: hover)'
            ? hover
            : false,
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

function createFakeGame() {
  const listeners = new Map<GameEventName, Set<(ev: unknown) => void>>();
  const emit = <K extends GameEventName>(name: K, payload: GameEventMap[K]) => {
    for (const fn of listeners.get(name) ?? []) fn(payload);
  };
  const input = vi.fn<(cmd: InputCommand) => void>();
  const useItem = vi.fn<(item: 'healPack') => void>();
  const pause = vi.fn((reason) => emit('paused', { reason }));
  const resume = vi.fn(() => emit('resumed', {}));

  const createGameMock: CreateGame = (container) => {
    const canvas = document.createElement('canvas');
    container.appendChild(canvas);
    const instance: GameInstance = {
      start: vi.fn(),
      pause,
      resume,
      resize: vi.fn(),
      input,
      dialogueDone: vi.fn(),
      useItem,
      destroy: vi.fn(() => {
        canvas.remove();
        listeners.clear();
      }),
      on(name, handler) {
        const set = listeners.get(name) ?? new Set();
        set.add(handler as (ev: unknown) => void);
        listeners.set(name, set);
        return () => set.delete(handler as (ev: unknown) => void);
      },
    };
    return instance;
  };

  return { createGameMock, emit, input, useItem, pause, resume };
}

function makeHud(overrides?: Partial<HudSnapshot>): HudSnapshot {
  return {
    lucid: { hp: 104, hpMax: 152 },
    companions: [{ id: 'log', hp: 100, hpMax: 100, onField: true }],
    cooldowns: {
      jump: { remainingMs: 0, totalMs: 0 },
      dash: { remainingMs: 0, totalMs: 1200 },
      attack: { remainingMs: 0, totalMs: 0 },
      skill1: { remainingMs: 0, totalMs: 6000 },
      skill2: { remainingMs: 2400, totalMs: 4000 },
      skill3: { remainingMs: 0, totalMs: 15000 },
      buff: { remainingMs: 0, totalMs: 20000 },
    },
    disabledButtons: [],
    lockedButtons: [],
    buff: { remainingMs: 5000, totalMs: 8000 },
    sp: { value: 100, max: 100, ultimateReady: true },
    statusEffects: [],
    currencyGained: 90,
    activeCompanion: 'tilt',
    stageProgress: 0.54,
    ...overrides,
  };
}

describe('PC 전투 큰 화면 + PC 전용 HUD (C안)', () => {
  const originalMatchMedia = window.matchMedia;
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    window.localStorage?.removeItem?.(PC_BATTLE_PREF_KEY);
    setPcBattlePreference(true);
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
    window.localStorage?.removeItem?.(PC_BATTLE_PREF_KEY);
    setPcBattlePreference(true);
  });

  it('PC 판정(pointer:fine + hover:hover + width>=1024)이면 PC HUD가 보이고 BattlePad는 숨긴다', () => {
    mockViewport({ width: 1920, finePointer: true, hover: true });
    const fake = createFakeGame();
    const save = createDefaultSaveData('홍길동');
    save.inventory.healPack = 3;

    render(
      <BattleScreen
        stageId="stage_4_5"
        saveData={save}
        onNavigate={vi.fn()}
        createGameFn={fake.createGameMock}
      />,
    );

    act(() => {
      fake.emit('ready', { stageId: 'stage_4_5' });
      fake.emit(
        'hud',
        makeHud({
          boss: {
            name: '게임 오버',
            hp: 5210,
            hpMax: 11379,
            phase: 2,
            phaseCount: 3,
            phaseAt: [0.66, 0.33],
            groggy: false,
          },
          room: 'room2',
          rooms: [
            { id: 'room1', col: 0, row: 0, done: true, remaining: 0 },
            { id: 'room2', col: 1, row: 0, done: false, remaining: 1 },
            { id: 'room3', col: 2, row: 0, done: false, remaining: 0, goal: true },
          ],
          portals: { near: 'room3' },
          quest: { kind: 'boss', cur: 2, goal: 3 },
          tilt: { joined: true, buff: 'attack', buffLeft: 5000, cd: 15000 },
        }),
      );
    });

    // PC HUD 표시, 모바일 패드/상단바/게이지 띠 없음
    expect(screen.getByTestId('pc-battle-hud')).toBeInTheDocument();
    expect(screen.queryByLabelText('전투 게임패드')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('전투 상단 상태바')).not.toBeInTheDocument();
    expect(screen.queryByTestId('battle-minimap')).not.toBeInTheDocument();

    // C안 보스바(24칸 + 페이즈 칸 3개), 버프, 퀘스트, 코인, 4구역 미니맵 확인
    expect(screen.getByTestId('boss-hp-bar')).toHaveAttribute('data-pc-boss', 'true');
    expect(screen.getByTestId('pc-boss-phase').querySelectorAll('.rt-pc-boss__phase-dot')).toHaveLength(3);
    expect(screen.getAllByTestId('pc-buff-item')).toHaveLength(1);
    expect(screen.getByTestId('pc-quest-chip')).toHaveTextContent('GAME OVER 처치');
    expect(screen.getByTestId('pc-quest-chip')).toHaveTextContent('2 / 3');
    expect(screen.getByTestId('pc-coin-chip')).toHaveTextContent('000090');
    expect(screen.getByTestId('pc-minimap-rooms')).toBeInTheDocument();
    expect(screen.getByTestId('pc-minimap-room-count')).toHaveTextContent('ROOM 2/3');
    expect(screen.getByTestId('pc-minimap-portal-near')).toBeInTheDocument();

    // 스킬 칸: A/S/D/Q/F 있고 기본공격(attack) 칸은 없으며 동료 이름 없음
    expect(screen.getByTestId('pc-slot-skill1')).toHaveTextContent('광역');
    expect(screen.getByTestId('pc-slot-skill2')).toHaveTextContent('원거리');
    expect(screen.getByTestId('pc-slot-skill3')).toHaveTextContent('합동');
    expect(screen.getByTestId('pc-slot-buff')).toHaveTextContent('버프');
    expect(screen.getByTestId('pc-slot-ultimate')).toHaveTextContent('필살기');
    expect(screen.queryByTestId('pc-slot-attack')).not.toBeInTheDocument();
    expect(screen.getByTestId('pc-skill-bar')).not.toHaveTextContent('CRACK');
    expect(screen.getByTestId('pc-skill-bar')).not.toHaveTextContent('TILT');

    // 마우스 클릭으로 스킬 입력 가능
    fireEvent.pointerDown(screen.getByTestId('pc-slot-skill1'), { pointerId: 1 });
    fireEvent.pointerUp(screen.getByTestId('pc-slot-skill1'), { pointerId: 1 });
    expect(fake.input).toHaveBeenCalledWith({ kind: 'button', button: 'skill1', phase: 'press' });
    expect(fake.input).toHaveBeenCalledWith({ kind: 'button', button: 'skill1', phase: 'release' });
  });

  it('모바일(width<1024 또는 터치 기기)에서는 기존 모바일 배치를 유지하고 PC 설정을 숨긴다', () => {
    mockViewport({ width: 390, finePointer: false, hover: false });
    const fake = createFakeGame();
    const save = createDefaultSaveData('홍길동');

    render(
      <BattleScreen
        stageId="stage_1_1"
        saveData={save}
        onNavigate={vi.fn()}
        createGameFn={fake.createGameMock}
      />,
    );

    expect(screen.queryByTestId('pc-battle-hud')).not.toBeInTheDocument();
    expect(screen.getByLabelText('전투 게임패드')).toBeInTheDocument();

    // 일시정지 열어도 모바일에서는 PC 큰 화면 전투 항목 숨김
    act(() => {
      fake.pause('user');
    });
    expect(screen.queryByTestId('pause-pc-battle-row')).not.toBeInTheDocument();
  });

  it('PC에서 "PC 큰 화면 전투" 설정을 끄면 모바일 배치로 즉시 전환된다', () => {
    mockViewport({ width: 1920, finePointer: true, hover: true });
    const fake = createFakeGame();
    const save = createDefaultSaveData('홍길동');

    render(
      <BattleScreen
        stageId="stage_1_1"
        saveData={save}
        onNavigate={vi.fn()}
        createGameFn={fake.createGameMock}
      />,
    );

    expect(screen.getByTestId('pc-battle-hud')).toBeInTheDocument();
    expect(screen.queryByLabelText('전투 게임패드')).not.toBeInTheDocument();

    // ESC로 일시정지 메뉴 열기 -> "PC 큰 화면 전투" 끄기
    fireEvent.keyDown(window, { code: 'Escape' });
    expect(screen.getByRole('dialog', { name: '일시정지' })).toBeInTheDocument();
    expect(screen.getByTestId('pause-pc-battle-toggle')).toHaveTextContent('켜짐');

    fireEvent.click(screen.getByTestId('pause-pc-battle-toggle'));
    expect(getPcBattlePreference()).toBe(false);
    expect(screen.queryByTestId('pc-battle-hud')).not.toBeInTheDocument();
    expect(screen.getByLabelText('전투 게임패드')).toBeInTheDocument();
  });

  it('KeyE 키로 회복팩을 사용할 수 있다', () => {
    mockViewport({ width: 1920, finePointer: true, hover: true });
    const fake = createFakeGame();
    const save = createDefaultSaveData('홍길동');
    save.inventory.healPack = 3;

    render(
      <BattleScreen
        stageId="stage_4_5"
        saveData={save}
        onNavigate={vi.fn()}
        createGameFn={fake.createGameMock}
      />,
    );

    act(() => {
      fake.emit('ready', { stageId: 'stage_4_5' });
      fake.emit('hud', makeHud());
    });

    expect(screen.getByTestId('pc-heal-btn')).toBeInTheDocument();
    expect(screen.getByTestId('pc-heal-count')).toHaveTextContent('×3');

    fireEvent.keyDown(window, { code: 'KeyE' });
    expect(fake.useItem).toHaveBeenCalledTimes(1);
    expect(fake.useItem).toHaveBeenCalledWith('healPack');
  });

  it('1~3구역 스테이지에서는 선형 미니맵을 C안 판에 표시하고 퀘스트가 없으면 퀘스트 칸을 숨긴다', () => {
    mockViewport({ width: 1920, finePointer: true, hover: true });
    const fake = createFakeGame();
    const save = createDefaultSaveData('홍길동');

    render(
      <BattleScreen
        stageId="stage_1_1"
        saveData={save}
        onNavigate={vi.fn()}
        createGameFn={fake.createGameMock}
      />,
    );

    act(() => {
      fake.emit('ready', { stageId: 'stage_1_1' });
      fake.emit(
        'hud',
        makeHud({
          boss: null,
          rooms: undefined,
          quest: null,
          buff: null,
          tilt: null,
          minimap: {
            length: 2240,
            lucidX: 420,
            view: { left: 100, right: 900 },
            companionX: 360,
            enemies: [700, 1100],
            markers: [
              { x: 600, kind: 'wave', cleared: false },
              { x: 2100, kind: 'goal', cleared: false },
            ],
          },
        }),
      );
    });

    expect(screen.queryByTestId('boss-hp-bar')).not.toBeInTheDocument();
    expect(screen.getByTestId('pc-quest-chip')).toHaveTextContent('균열 정화');
    expect(screen.queryByTestId('pc-buff-bar')).not.toBeInTheDocument();
    expect(screen.getByTestId('pc-minimap-linear')).toBeInTheDocument();
    expect(screen.queryByTestId('pc-minimap-rooms')).not.toBeInTheDocument();
  });
});
