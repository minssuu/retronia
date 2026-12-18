import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  HudSnapshot,
  InputCommand,
} from '@/shared/game-interface';
import { normalizeRoute } from '@/app/router';
import { BattleScreen } from '@/app/screens/BattleScreen';
import { BattlePad } from './BattlePad';
import { RoomMinimapQuest, formatQuestTimer } from './RoomMinimapQuest';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('RoomMinimapQuest', () => {
  it('hides completely when rooms is absent or empty (Zones 1~3 untouched)', () => {
    const { container, rerender } = render(<RoomMinimapQuest rooms={undefined} />);
    expect(container.firstChild).toBeNull();

    rerender(<RoomMinimapQuest rooms={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders room states (current, done, remaining, warn, goal, locked) and neighbor links', () => {
    render(
      <RoomMinimapQuest
        room="b"
        rooms={[
          { id: 'a', col: 0, row: 0, done: true, remaining: 0 },
          { id: 'b', col: 1, row: 0, done: false, remaining: 4 },
          { id: 'c', col: 2, row: 0, done: false, remaining: 0, locked: true },
          { id: 'd', col: 0, row: 1, done: false, remaining: 12, warn: true },
          { id: 'e', col: 1, row: 1, done: false, remaining: 0, goal: true },
        ]}
        quest={{ kind: 'clearRooms', cur: 1, goal: 3 }}
      />,
    );

    expect(screen.getByTestId('room-cell-a')).toHaveAttribute('data-done', 'true');
    expect(screen.getByTestId('room-cell-b')).toHaveAttribute('data-current', 'true');
    expect(screen.getByTestId('room-cell-b')).toHaveTextContent('4');
    expect(screen.getByTestId('room-cell-c')).toHaveAttribute('data-locked', 'true');
    expect(screen.getByTestId('room-cell-d')).toHaveAttribute('data-warn', 'true');
    expect(screen.getByTestId('room-cell-e')).toHaveAttribute('data-goal', 'true');

    // Orthogonal neighbor connectors (a-b, b-c, a-d, b-e, d-e = 5 links)
    expect(document.querySelectorAll('.rt-room-map__link')).toHaveLength(5);
    expect(screen.getByTestId('room-quest-counter')).toHaveTextContent('방 정리');
    expect(screen.getByTestId('quest-counter-value')).toHaveTextContent('1/3');
  });

  it('formats all quest kinds (kills, keys with coin slots, floors with timer, boss hides counter)', () => {
    const rooms = [{ id: 'r1', col: 0, row: 0, done: false, remaining: 3 }];
    const { rerender } = render(
      <RoomMinimapQuest room="r1" rooms={rooms} quest={{ kind: 'kills', cur: 37, goal: 100 }} />,
    );
    expect(screen.getByTestId('room-quest-counter')).toHaveTextContent('버그');
    expect(screen.getByTestId('quest-counter-value')).toHaveTextContent('37/100');

    rerender(
      <RoomMinimapQuest room="r1" rooms={rooms} quest={{ kind: 'keys', cur: 2, goal: 4 }} />,
    );
    expect(screen.getByTestId('room-quest-counter')).toHaveTextContent('코인 키');
    expect(screen.getByTestId('quest-counter-value')).toHaveTextContent('2/4');
    const coins = screen.getByTestId('quest-coin-slots').querySelectorAll('svg');
    expect(coins).toHaveLength(4);
    expect(screen.getByTestId('quest-coin-slots').querySelectorAll('.rt-room-quest__coin--on')).toHaveLength(2);

    rerender(
      <RoomMinimapQuest
        room="r1"
        rooms={rooms}
        quest={{ kind: 'floors', cur: 1, goal: 3, timer: 23000 }}
      />,
    );
    expect(screen.getByTestId('room-quest-counter')).toHaveTextContent('층');
    expect(screen.getByTestId('quest-counter-value')).toHaveTextContent('1/3');
    expect(screen.getByTestId('quest-timer-value')).toHaveTextContent('버티기');
    expect(screen.getByTestId('quest-timer-value')).toHaveTextContent('0:23');
    expect(formatQuestTimer(65000)).toBe('1:05');

    rerender(
      <RoomMinimapQuest
        room="r1"
        rooms={rooms}
        quest={{ kind: 'boss', cur: 2, goal: 3 }}
        hasBoss
      />,
    );
    expect(screen.queryByTestId('room-quest-counter')).toBeNull();
    expect(screen.getByTestId('room-minimap-hud')).toHaveAttribute('data-has-boss', 'true');
  });

  it('triggers number pop on cur increase and floating -1 on questLost increase', () => {
    vi.useFakeTimers();
    const rooms = [{ id: 'a', col: 0, row: 0, done: false, remaining: 5 }];
    const { rerender } = render(
      <RoomMinimapQuest
        room="a"
        rooms={rooms}
        quest={{ kind: 'kills', cur: 10, goal: 100 }}
        questLost={0}
      />,
    );
    expect(screen.queryByTestId('quest-lost-pop')).toBeNull();

    rerender(
      <RoomMinimapQuest
        room="a"
        rooms={rooms}
        quest={{ kind: 'kills', cur: 11, goal: 100 }}
        questLost={0}
      />,
    );
    expect(screen.getByTestId('quest-counter-value').className).toContain('rt-room-quest__num--pop');

    rerender(
      <RoomMinimapQuest
        room="a"
        rooms={rooms}
        quest={{ kind: 'kills', cur: 10, goal: 100 }}
        questLost={1}
      />,
    );
    expect(screen.getByTestId('quest-lost-pop')).toHaveTextContent('-1');

    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(screen.queryByTestId('quest-lost-pop')).toBeNull();
  });
});

describe('BattlePad Zone 4 Portal & Tilt Buff button', () => {
  it('switches attack button into portal "이동" state when portalNear is set without adding a new button', () => {
    const cmds: InputCommand[] = [];
    render(<BattlePad portalNear="coin_b" onInput={(c) => cmds.push(c)} />);

    const attackBtn = document.querySelector('[data-action="attack"]') as HTMLButtonElement;
    expect(attackBtn).not.toBeNull();
    expect(attackBtn).toHaveAttribute('data-portal-near', 'coin_b');
    expect(attackBtn).toHaveTextContent('이동');
    expect(document.querySelectorAll('[data-action]')).toHaveLength(7);

    fireEvent.pointerDown(attackBtn, { pointerId: 1 });
    fireEvent.pointerUp(attackBtn, { pointerId: 1 });
    expect(cmds).toEqual([
      { kind: 'button', button: 'attack', phase: 'press' },
      { kind: 'button', button: 'attack', phase: 'release' },
    ]);
  });

  it('renders Tilt buff idle (tilt.png), active (buff_speed.png + buffLeft), and cooldown (circular SVG gauge)', () => {
    const { rerender } = render(
      <BattlePad tiltBuff={{ joined: true, buff: null, buffLeft: 0, cd: 0 }} />,
    );
    let buffBtn = document.querySelector('[data-action="buff"]') as HTMLButtonElement;
    expect(buffBtn).toHaveAttribute('data-tilt-buff-state', 'ready');
    expect(buffBtn.querySelector('img')?.getAttribute('src')).toMatch(/assets\/ui\/dots\/tilt\.png$/);

    rerender(
      <BattlePad tiltBuff={{ joined: true, buff: 'speed', buffLeft: 5400, cd: 17400 }} />,
    );
    buffBtn = document.querySelector('[data-action="buff"]') as HTMLButtonElement;
    expect(buffBtn).toHaveAttribute('data-tilt-buff-state', 'active:speed');
    expect(buffBtn.querySelector('img')?.getAttribute('src')).toMatch(/buff_speed\.png$/);
    expect(screen.getByTestId('buff-remaining-badge')).toHaveTextContent('5.4s');

    rerender(
      <BattlePad
        tiltBuff={{ joined: true, buff: null, buffLeft: 0, cd: 11200 }}
        cooldowns={{ buff: { remainingMs: 11200, durationMs: 20000 } }}
      />,
    );
    buffBtn = document.querySelector('[data-action="buff"]') as HTMLButtonElement;
    expect(buffBtn).toHaveAttribute('data-tilt-buff-state', 'cooldown');
    expect(screen.getByTestId('buff-cd-ring')).toBeInTheDocument();
    expect(screen.getByTestId('buff-cd-ring')).toHaveTextContent('11');
  });
});

describe('BattleScreen Zone 4 integration & DEV route guard', () => {
  it('hides buff before tilt.joined, shows buff + Tilt quote bubble on join, and guards /dev/zone4 in prod', () => {
    expect(normalizeRoute('#/dev/zone4', false)).toBe('/login');
    expect(normalizeRoute('#/dev/zone4', true)).toBe('/dev/zone4');

    vi.useFakeTimers();
    let emitHud: ((s: HudSnapshot) => void) | null = null;
    const createMock: CreateGame = () => {
      const handlers = new Map<GameEventName, Set<(e: never) => void>>();
      const emit = <K extends GameEventName>(name: K, ev: GameEventMap[K]) => {
        for (const fn of handlers.get(name) ?? []) (fn as (e: GameEventMap[K]) => void)(ev);
      };
      emitHud = (s) => emit('hud', s);
      const inst: GameInstance = {
        start() {},
        pause() {},
        resume() {},
        resize() {},
        input() {},
        dialogueDone() {},
        destroy() {},
        on(name, h) {
          if (!handlers.has(name)) handlers.set(name, new Set());
          handlers.get(name)!.add(h as (e: never) => void);
          return () => handlers.get(name)?.delete(h as (e: never) => void);
        },
      };
      return inst;
    };

    render(<BattleScreen stageId="stage_1_1" onNavigate={vi.fn()} createGameFn={createMock} />);

    const baseHud: HudSnapshot = {
      lucid: { hp: 120, hpMax: 132 },
      companions: [],
      cooldowns: {
        jump: { remainingMs: 0, totalMs: 0 },
        dash: { remainingMs: 0, totalMs: 1200 },
        attack: { remainingMs: 0, totalMs: 0 },
        skill1: { remainingMs: 0, totalMs: 4000 },
        skill2: { remainingMs: 0, totalMs: 3000 },
        skill3: { remainingMs: 0, totalMs: 8000 },
        buff: { remainingMs: 0, totalMs: 20000 },
      },
      disabledButtons: [],
      lockedButtons: [],
      buff: null,
      sp: { value: 20, max: 100, ultimateReady: false },
      statusEffects: [],
      activeCompanion: 'log',
      stageProgress: 0,
      room: 'hall',
      rooms: [
        { id: 'racing', col: 0, row: 0, done: false, remaining: 5, locked: true },
        { id: 'hall', col: 1, row: 0, done: false, remaining: 4 },
      ],
      portals: { near: null },
      quest: { kind: 'clearRooms', cur: 0, goal: 3 },
      tilt: { joined: false, buff: null, buffLeft: 0, cd: 0 },
    };

    act(() => {
      emitHud?.(baseHud);
    });
    expect(screen.getByTestId('room-minimap-hud')).toBeInTheDocument();
    expect(document.querySelector('[data-action="buff"]')).toBeNull();

    act(() => {
      emitHud?.({
        ...baseHud,
        tilt: { joined: true, buff: null, buffLeft: 0, cd: 0 },
      });
    });
    expect(document.querySelector('[data-action="buff"]')).not.toBeNull();
    expect(screen.getByTestId('battle-hint-bubble')).toHaveTextContent('…단골 자리, 비워 뒀어.');

    act(() => {
      vi.advanceTimersByTime(3600);
    });
    expect(screen.queryByTestId('battle-hint-bubble')).toBeNull();
  });
});
