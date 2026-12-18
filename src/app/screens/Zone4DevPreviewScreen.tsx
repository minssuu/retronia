import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  HudSnapshot,
  TiltHudSnapshot,
} from '@/shared/game-interface';
import type { RoutePath } from '@/app/router';
import { BattleScreen } from './BattleScreen';

export type Zone4SceneId = '4-1' | '4-2' | '4-3' | '4-4' | '4-5';
export type Zone4BuffOverride = 'scene' | 'ready' | 'attack' | 'speed' | 'charge' | 'cooldown';

interface Zone4ScenePreset {
  id: Zone4SceneId;
  label: string;
  stageLabel: string;
  backgroundFile: string;
  previewLostFloat?: boolean;
  hud: HudSnapshot;
}

const BASE_COOLDOWNS: HudSnapshot['cooldowns'] = {
  jump: { remainingMs: 0, totalMs: 0 },
  dash: { remainingMs: 0, totalMs: 1200 },
  attack: { remainingMs: 0, totalMs: 0 },
  skill1: { remainingMs: 0, totalMs: 4000 },
  skill2: { remainingMs: 0, totalMs: 3000 },
  skill3: { remainingMs: 0, totalMs: 8000 },
  buff: { remainingMs: 0, totalMs: 20000 },
};

export const ZONE4_SCENE_PRESETS: Record<Zone4SceneId, Zone4ScenePreset> = {
  '4-1': {
    id: '4-1',
    label: '4-1 시작 (포탈 잠김)',
    stageLabel: '4-1',
    backgroundFile: 'tilt_arcade.jpg',
    hud: {
      lucid: { hp: 132, hpMax: 132 },
      companions: [],
      cooldowns: BASE_COOLDOWNS,
      disabledButtons: [],
      lockedButtons: [],
      buff: null,
      sp: { value: 30, max: 100, ultimateReady: false },
      statusEffects: [],
      currencyGained: 12,
      activeCompanion: 'log',
      stageProgress: 0,
      room: 'hall',
      rooms: [
        { id: 'racing', col: 0, row: 0, done: false, remaining: 8, locked: true },
        { id: 'hall', col: 1, row: 0, done: false, remaining: 6 },
        { id: 'claw', col: 2, row: 0, done: false, remaining: 5, locked: true },
      ],
      portals: { near: null },
      quest: { kind: 'clearRooms', cur: 0, goal: 3 },
      questLost: 0,
      tilt: { joined: false, buff: null, buffLeft: 0, cd: 0 },
    },
  },
  '4-2': {
    id: '4-2',
    label: '4-2 넘침 경고 + -1',
    stageLabel: '4-2',
    backgroundFile: 'tilt_coinland.jpg',
    previewLostFloat: true,
    hud: {
      lucid: { hp: 108, hpMax: 132 },
      companions: [],
      cooldowns: BASE_COOLDOWNS,
      disabledButtons: [],
      lockedButtons: [],
      buff: null,
      sp: { value: 58, max: 100, ultimateReady: false },
      statusEffects: [],
      currencyGained: 111,
      activeCompanion: 'crack',
      stageProgress: 0.37,
      room: 'coin_a',
      rooms: [
        { id: 'coin_a', col: 0, row: 0, done: false, remaining: 7 },
        { id: 'coin_b', col: 1, row: 0, done: false, remaining: 14, warn: true },
      ],
      portals: { near: 'coin_b' },
      quest: { kind: 'kills', cur: 37, goal: 100 },
      questLost: 1,
      tilt: { joined: true, buff: null, buffLeft: 0, cd: 0 },
    },
  },
  '4-3': {
    id: '4-3',
    label: '4-3 키 2/4',
    stageLabel: '4-3',
    backgroundFile: 'tilt_maze.jpg',
    hud: {
      lucid: { hp: 118, hpMax: 132 },
      companions: [],
      cooldowns: { ...BASE_COOLDOWNS, buff: { remainingMs: 17400, totalMs: 20000 } },
      disabledButtons: [],
      lockedButtons: [],
      buff: { remainingMs: 5400, totalMs: 8000 },
      sp: { value: 74, max: 100, ultimateReady: false },
      statusEffects: [],
      currencyGained: 66,
      activeCompanion: 'cache',
      stageProgress: 0.5,
      room: 'green',
      rooms: [
        { id: 'red', col: 0, row: 0, done: true, remaining: 0 },
        { id: 'blue', col: 1, row: 0, done: true, remaining: 0 },
        { id: 'green', col: 0, row: 1, done: false, remaining: 3 },
        { id: 'yellow', col: 1, row: 1, done: false, remaining: 5 },
      ],
      portals: { near: 'yellow' },
      quest: { kind: 'keys', cur: 2, goal: 4 },
      questLost: 0,
      tilt: { joined: true, buff: 'speed', buffLeft: 5400, cd: 17400 },
    },
  },
  '4-4': {
    id: '4-4',
    label: '4-4 2층 버티기',
    stageLabel: '4-4',
    backgroundFile: 'tilt_tower.jpg',
    hud: {
      lucid: { hp: 96, hpMax: 132 },
      companions: [],
      cooldowns: { ...BASE_COOLDOWNS, buff: { remainingMs: 11200, totalMs: 20000 } },
      disabledButtons: [],
      lockedButtons: [],
      buff: null,
      sp: { value: 82, max: 100, ultimateReady: false },
      statusEffects: [],
      currencyGained: 54,
      activeCompanion: 'tilt',
      stageProgress: 0.55,
      room: 'floor2',
      rooms: [
        { id: 'top', col: 0, row: 0, done: false, remaining: 2, locked: true },
        { id: 'floor2', col: 0, row: 1, done: false, remaining: 4 },
        { id: 'floor1', col: 0, row: 2, done: true, remaining: 0 },
      ],
      portals: { near: null },
      quest: { kind: 'floors', cur: 1, goal: 3, timer: 23000 },
      questLost: 0,
      tilt: { joined: true, buff: null, buffLeft: 0, cd: 11200 },
    },
  },
  '4-5': {
    id: '4-5',
    label: '4-5 보스',
    stageLabel: '4-5',
    backgroundFile: 'tilt_gameover.jpg',
    hud: {
      lucid: { hp: 104, hpMax: 132 },
      companions: [],
      cooldowns: { ...BASE_COOLDOWNS, buff: { remainingMs: 18200, totalMs: 20000 } },
      disabledButtons: [],
      lockedButtons: [],
      buff: { remainingMs: 6200, totalMs: 8000 },
      sp: { value: 100, max: 100, ultimateReady: true },
      statusEffects: [],
      currencyGained: 90,
      activeCompanion: 'tilt',
      stageProgress: 0.5,
      boss: {
        name: '게임 오버',
        hp: 5690,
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
      portals: { near: null },
      quest: { kind: 'boss', cur: 2, goal: 3 },
      questLost: 0,
      tilt: { joined: true, buff: 'attack', buffLeft: 6200, cd: 18200 },
    },
  },
};

function parsePreviewParams(): {
  scene: Zone4SceneId;
  buff: Zone4BuffOverride;
  clean: boolean;
} {
  if (typeof window === 'undefined') {
    return { scene: '4-1', buff: 'scene', clean: false };
  }
  const hash = window.location.hash;
  const qIdx = hash.indexOf('?');
  const params = new URLSearchParams(qIdx >= 0 ? hash.slice(qIdx + 1) : window.location.search);
  const rawScene = params.get('scene') as Zone4SceneId | null;
  const rawBuff = params.get('buff') as Zone4BuffOverride | null;
  const scene: Zone4SceneId = rawScene && rawScene in ZONE4_SCENE_PRESETS ? rawScene : '4-1';
  const validBuffs: Zone4BuffOverride[] = ['scene', 'ready', 'attack', 'speed', 'charge', 'cooldown'];
  const buff: Zone4BuffOverride = rawBuff && validBuffs.includes(rawBuff) ? rawBuff : 'scene';
  const clean = params.get('clean') === '1';
  return { scene, buff, clean };
}

function applyBuffOverride(base: HudSnapshot, override: Zone4BuffOverride): HudSnapshot {
  if (override === 'scene') return base;
  const map: Record<Exclude<Zone4BuffOverride, 'scene'>, { tilt: TiltHudSnapshot; cdMs: number; buffMs: number }> = {
    ready: { tilt: { joined: true, buff: null, buffLeft: 0, cd: 0 }, cdMs: 0, buffMs: 0 },
    attack: { tilt: { joined: true, buff: 'attack', buffLeft: 6400, cd: 18400 }, cdMs: 18400, buffMs: 6400 },
    speed: { tilt: { joined: true, buff: 'speed', buffLeft: 5100, cd: 17100 }, cdMs: 17100, buffMs: 5100 },
    charge: { tilt: { joined: true, buff: 'charge', buffLeft: 4300, cd: 16300 }, cdMs: 16300, buffMs: 4300 },
    cooldown: { tilt: { joined: true, buff: null, buffLeft: 0, cd: 11400 }, cdMs: 11400, buffMs: 0 },
  };
  const cfg = map[override];
  return {
    ...base,
    tilt: cfg.tilt,
    buff: cfg.buffMs > 0 ? { remainingMs: cfg.buffMs, totalMs: 8000 } : null,
    cooldowns: {
      ...base.cooldowns,
      buff: { remainingMs: cfg.cdMs, totalMs: 20000 },
    },
  };
}

export interface Zone4DevPreviewScreenProps {
  onNavigate: (route: RoutePath) => void;
}

export function Zone4DevPreviewScreen({ onNavigate }: Zone4DevPreviewScreenProps) {
  const initial = useMemo(() => parsePreviewParams(), []);
  const [sceneId, setSceneId] = useState<Zone4SceneId>(initial.scene);
  const [buffOverride, setBuffOverride] = useState<Zone4BuffOverride>(initial.buff);
  const [extraCur, setExtraCur] = useState(0);
  const [extraLost, setExtraLost] = useState(0);
  const [forceTiltJoin, setForceTiltJoin] = useState(false);

  const preset = ZONE4_SCENE_PRESETS[sceneId];

  const effectiveHud = useMemo(() => {
    const base = applyBuffOverride(preset.hud, buffOverride);
    const quest = base.quest
      ? { ...base.quest, cur: Math.min(base.quest.goal, base.quest.cur + extraCur) }
      : null;
    const tilt =
      forceTiltJoin && base.tilt
        ? { ...base.tilt, joined: true }
        : base.tilt;
    return {
      ...base,
      quest,
      questLost: (base.questLost ?? 0) + extraLost,
      tilt,
    };
  }, [preset, buffOverride, extraCur, extraLost, forceTiltJoin]);

  const hudPushRef = useRef<((snap: HudSnapshot) => void) | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const bgUrl = `${normBase}assets/game/backgrounds/${preset.backgroundFile}`;

  const createFakeZone4Game = useCallback<CreateGame>((container) => {
    type Handler = (ev: never) => void;
    const handlers = new Map<GameEventName, Set<Handler>>();
    const emit = <K extends GameEventName>(name: K, ev: GameEventMap[K]) => {
      for (const fn of handlers.get(name) ?? []) {
        (fn as (e: GameEventMap[K]) => void)(ev);
      }
    };

    const img = document.createElement('img');
    img.src = bgUrl;
    img.alt = '4구역 미리보기 배경';
    Object.assign(img.style, {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      display: 'block',
    });
    container.innerHTML = '';
    container.appendChild(img);
    bgImgRef.current = img;

    hudPushRef.current = (snap) => emit('hud', snap);

    let readyTimer: number | null = window.setTimeout(() => {
      readyTimer = null;
      emit('ready', { stageId: `stage_4_${sceneId.split('-')[1]}` });
      emit('hud', effectiveHud);
    }, 0);

    const instance: GameInstance = {
      start() {
        emit('hud', effectiveHud);
      },
      pause(reason) {
        emit('paused', { reason });
      },
      resume() {
        emit('resumed', {});
      },
      resize() {},
      input() {},
      dialogueDone() {},
      destroy() {
        if (readyTimer !== null) window.clearTimeout(readyTimer);
        if (bgImgRef.current === img) bgImgRef.current = null;
        hudPushRef.current = null;
        container.innerHTML = '';
      },
      on(name, handler) {
        let set = handlers.get(name);
        if (!set) {
          set = new Set();
          handlers.set(name, set);
        }
        set.add(handler as Handler);
        return () => {
          set?.delete(handler as Handler);
        };
      },
    };
    return instance;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (bgImgRef.current) {
      bgImgRef.current.src = bgUrl;
    }
    hudPushRef.current?.(effectiveHud);
  }, [bgUrl, effectiveHud]);

  const handleSelectScene = (next: Zone4SceneId) => {
    setSceneId(next);
    setBuffOverride('scene');
    setExtraCur(0);
    setExtraLost(0);
    setForceTiltJoin(false);
  };

  return (
    <div className="rt-dev-zone4-wrap" data-testid="dev-zone4-preview" data-scene={sceneId}>
      <BattleScreen
        stageId="stage_1_1"
        stageLabelOverride={preset.stageLabel}
        onNavigate={onNavigate}
        createGameFn={createFakeZone4Game}
        healEnabled={false}
        previewLostFloat={Boolean(preset.previewLostFloat && extraLost === 0)}
      />

      {!initial.clean && (
        <aside className="rt-dev-zone4-bar" aria-label="4구역 DEV 장면 전환">
          <div className="rt-dev-zone4-bar__row">
            {(['4-1', '4-2', '4-3', '4-4', '4-5'] as Zone4SceneId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`rt-dev-zone4-chip ${sceneId === id ? 'is-on' : ''}`.trim()}
                data-testid={`dev-zone4-scene-${id}`}
                onClick={() => handleSelectScene(id)}
              >
                {id}
              </button>
            ))}
            <button
              type="button"
              className="rt-dev-zone4-chip"
              data-testid="dev-zone4-cur-plus"
              onClick={() => setExtraCur((n) => n + 1)}
            >
              +1
            </button>
            <button
              type="button"
              className="rt-dev-zone4-chip"
              data-testid="dev-zone4-lost-plus"
              onClick={() => setExtraLost((n) => n + 1)}
            >
              -1
            </button>
            {sceneId === '4-1' && !forceTiltJoin && (
              <button
                type="button"
                className="rt-dev-zone4-chip"
                data-testid="dev-zone4-tilt-join"
                onClick={() => setForceTiltJoin(true)}
              >
                틸트합류
              </button>
            )}
          </div>
          <div className="rt-dev-zone4-bar__row">
            {(
              [
                ['scene', '기본'],
                ['ready', '대기'],
                ['attack', '공격버프'],
                ['speed', '이속버프'],
                ['charge', '충전버프'],
                ['cooldown', '쿨타임'],
              ] as Array<[Zone4BuffOverride, string]>
            ).map(([mode, text]) => (
              <button
                key={mode}
                type="button"
                className={`rt-dev-zone4-chip ${buffOverride === mode ? 'is-on' : ''}`.trim()}
                data-testid={`dev-zone4-buff-${mode}`}
                onClick={() => setBuffOverride(mode)}
              >
                {text}
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
