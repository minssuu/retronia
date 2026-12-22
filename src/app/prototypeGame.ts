import { BUILD_QS } from "./buildId";
import { releaseIframe } from "./releaseIframe";
import type {
  CooldownButtonId,
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  HudSnapshot,
} from '@/shared/game-interface';

/**
 * 임시 전투 (인선 결정 2026-12-14): 전투 화면 틀·패드·HUD 는 v2 그대로, 게임 화면(4번 영역)만
 * 이전 프로토타입 모험 게임(public/adventure, ?embed=1)을 띄운다.
 * 패드 입력은 postMessage 로 넘기고, 게임은 0.1초마다 상태를 돌려준다.
 */
export const PROTOTYPE_REWARD = { kill: 5 };
const SP_PER_KILL = 20;
const SP_MAX = 100;
const ADVENTURE_KEY: Record<string, CooldownButtonId> = { KeyA: 'skill1', KeyS: 'skill2', KeyD: 'skill3' };
const BUFF_MS = 8000;

interface StateMessage {
  level: number;
  levels: number;
  px: number;
  cam: number;
  W: number;
  world: number;
  cool: Record<string, [number, number]>;
  buff: number;
  bugs: number[];
}

type Handler = (event: never) => void;

export const createPrototypeGame: CreateGame = (container, options) => {
  const handlers = new Map<GameEventName, Set<Handler>>();
  const emit = <K extends GameEventName>(name: K, event: GameEventMap[K]) => {
    for (const h of handlers.get(name) ?? []) (h as (e: GameEventMap[K]) => void)(event);
  };
  const iframe = document.createElement('iframe');
  iframe.title = '전투 화면';
  iframe.src = `${import.meta.env.BASE_URL}adventure/index.html?embed=1${BUILD_QS}`;
  iframe.tabIndex = -1;
  iframe.setAttribute('allow', 'autoplay; fullscreen');
  Object.assign(iframe.style, { width: '100%', height: '100%', border: '0', display: 'block', pointerEvents: 'none' });
  container.appendChild(iframe);

  const startedAt = Date.now();
  let kills = 0;
  let sp = 0;
  let state: 'loading' | 'ready' | 'running' | 'paused' | 'finished' | 'destroyed' = 'loading';
  let lastHud = '';

  const post = (data: object) => {
    try {
      iframe.contentWindow?.postMessage({ source: 'retronia-host', ...data }, '*');
    } catch {
      /* 정리 중이면 무시 */
    }
  };

  const stageRewards = (options.data.stage as { rewards?: GameEventMap['result']['rewards'] } | undefined)?.rewards;
  const joined = ((options.data.stage as { joinedCompanions?: GameEventMap['result']['joinedCompanions'] } | undefined)
    ?.joinedCompanions ?? []);

  const hud = (s: StateMessage) => {
    const cooldowns = {
      jump: { remainingMs: 0, totalMs: 0 },
      dash: { remainingMs: 0, totalMs: 0 },
      attack: { remainingMs: 0, totalMs: 0 },
      skill1: { remainingMs: 0, totalMs: 0 },
      skill2: { remainingMs: 0, totalMs: 0 },
      skill3: { remainingMs: 0, totalMs: 0 },
      buff: { remainingMs: Math.round(s.buff * 1000), totalMs: BUFF_MS },
    } as HudSnapshot['cooldowns'];
    for (const [key, [wait, total]] of Object.entries(s.cool)) {
      const id = ADVENTURE_KEY[key];
      if (id) cooldowns[id] = { remainingMs: Math.round(wait * 1000), totalMs: Math.round(total * 1000) };
    }
    const snapshot: HudSnapshot = {
      lucid: { hp: 100, hpMax: 100 },
      companions: [],
      cooldowns,
      disabledButtons: [],
      lockedButtons: [],
      buff: null,
      sp: { value: sp, max: SP_MAX, ultimateReady: sp >= SP_MAX },
      statusEffects: [],
      minimap: {
        length: Math.round(s.world),
        lucidX: Math.round(s.px),
        view: { left: Math.round(s.cam), right: Math.round(s.cam + s.W) },
        companionX: null,
        enemies: s.bugs.map(Math.round),
        markers: [{ x: Math.round(s.world) - 1, kind: 'goal', cleared: false }],
      },
      currencyGained: kills * PROTOTYPE_REWARD.kill,
      activeCompanion: options.companions[0] ?? 'log',
      stageProgress: Math.min(1, (s.level + s.px / Math.max(1, s.world)) / Math.max(1, s.levels)),
    };
    const key = JSON.stringify(snapshot);
    if (key !== lastHud) {
      lastHud = key;
      emit('hud', snapshot);
    }
  };

  const onMessage = (e: MessageEvent) => {
    if (e.source !== iframe.contentWindow || state === 'destroyed') return;
    const d = e.data as ({ source?: string; kind?: string; completed?: boolean } & Partial<StateMessage>) | null;
    if (!d || d.source !== 'retronia-adventure') return;
    if (d.kind === 'ready' && state === 'loading') {
      state = 'ready';
      emit('ready', { stageId: options.stageId });
    } else if (d.kind === 'state') {
      hud(d as StateMessage);
    } else if (d.kind === 'kill') {
      kills += 1;
      sp = Math.min(SP_MAX, sp + SP_PER_KILL);
    } else if (d.kind === 'exit' && d.completed && state !== 'finished') {
      state = 'finished';
      post({ kind: 'pause' });
      const base = stageRewards ?? { currency: 0, ap: 0, affection: {}, itemIds: [] };
      emit('result', {
        resultId: `proto_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        stageId: options.stageId,
        outcome: 'clear',
        elapsedMs: Date.now() - startedAt,
        rewards: {
          currency: base.currency + kills * PROTOTYPE_REWARD.kill,
          ap: base.ap,
          affection: base.affection ?? {},
          itemIds: base.itemIds ?? [],
        },
        seenEventIds: [],
        joinedCompanions: joined,
      });
    }
  };
  window.addEventListener('message', onMessage);

  const game: GameInstance = {
    start() {
      if (state !== 'ready') return;
      state = 'running';
      post({ kind: 'start' });
    },
    pause(reason) {
      if (state !== 'running') return;
      state = 'paused';
      post({ kind: 'pause' });
      emit('paused', { reason });
    },
    resume() {
      if (state !== 'paused') return;
      state = 'running';
      post({ kind: 'resume' });
      emit('resumed', {});
    },
    resize() {
      /* iframe 이 영역을 꽉 채우고, 내부 게임이 스스로 비율을 맞춘다 */
    },
    input(command) {
      if (state !== 'running') return;
      if (command.kind === 'axis') {
        post({ kind: 'axis', x: command.x, y: command.y });
        return;
      }
      if (command.button === 'ultimate') {
        if (command.phase !== 'press' || sp < SP_MAX) return;
        sp = 0;
      }
      post({ kind: 'button', button: command.button, phase: command.phase });
    },
    dialogueDone() {
      /* 프로토타입에는 대화가 없다 */
    },
    destroy() {
      state = 'destroyed';
      window.removeEventListener('message', onMessage);
      handlers.clear();
      releaseIframe(iframe);
    },
    on(name, handler) {
      const set = handlers.get(name) ?? new Set<Handler>();
      set.add(handler as Handler);
      handlers.set(name, set);
      return () => set.delete(handler as Handler);
    },
  };
  return game;
};
