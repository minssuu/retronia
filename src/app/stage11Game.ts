import { BATTLE_RUNTIME_ERROR } from './battleRuntimeError';
import { BUILD_QS } from "./buildId";
import { lucidQs } from "./lucidAppearance";
import { releaseIframe } from "./releaseIframe";
import { createSfxVolumeSync } from '@/app/stageSfxVolume';
import { createStageHealBridge, isBattleItem, type HealedMessage } from '@/app/stageHealBridge';
import { extractUpgradeTreeFromBundle } from '@/app/upgrade/skillTree';
import type {
  ButtonId,
  CreateGame,
  GameEventMap,
  GameEventName,
  GameInstance,
  GameStartOptions,
  HudSnapshot,
  StageObjectiveSnapshot,
  StageResult,
} from '@/shared/game-interface';

/**
 * 1-1 전투 (2026-12-16): 로그 v3 연출이 들어간 1-1 본편(public/stage11, Log-Sprites/web_export.py 로 내보냄)을
 * 게임 화면(4번 영역)에 띄운다. 패드·HUD·결과창은 웹사이트 것을 쓰고, 입력과 상태는 postMessage 로 주고받는다.
 * 본편 쪽 테스트 UI(모션 보기·일시정지·다시 시작·키 버튼·결과창)는 내보낼 때 숨긴다.
 */
export const STAGE11_KILL_CURRENCY = 3;
const COOL_TOTAL = { skill1: 6000, skill2: 4000, buff: 20000, dash: 1200 } as const;
const BUFF_MS = 8000;
const SP_MAX = 100;

export type Stage11TutorialAllowed = 'none' | 'move_only' | 'attack' | 'skill1' | 'skill2' | 'all';

interface StateMessage {
  hp: number;
  /** 루시드 최대 체력(강화 반영). 예전 빌드엔 없음 */
  hpMax?: number;
  /** 강화 배율: 재사용 대기(로그·크랙), 버프 추가 초 */
  up?: { cdLog?: number; cdCrack?: number; buff?: number; dashCut?: number } | null;
  sp: number;
  buff: number;
  dash: number;
  cd: [number, number, number];
  px: number;
  cam: number;
  W: number;
  world: number;
  enemies: number[];
  bugs: Array<[number, boolean]>;
  kills: number;
  near: boolean;
  objective?: StageObjectiveSnapshot | null;
  tutPhase?: string;
  tutAllowed?: Stage11TutorialAllowed;
  tutHint?: { target: ButtonId; text: string } | null;
}

interface DialogueMessage {
  requestId: string;
  scriptId: string;
}

interface EndMessage {
  win: boolean;
  kills: number;
  purified: number;
  hpLeft: number;
}

const ALL_BUTTONS: readonly ButtonId[] = [
  'jump',
  'dash',
  'attack',
  'skill1',
  'skill2',
  'skill3',
  'buff',
  'ultimate',
];

export function hasTutorialForceQuery(
  search = typeof window !== 'undefined' ? window.location.search : '',
  hash = typeof window !== 'undefined' ? window.location.hash : '',
): boolean {
  if (new URLSearchParams(search).get('tutorial') === '1') return true;
  const qIdx = hash.indexOf('?');
  if (qIdx >= 0 && new URLSearchParams(hash.slice(qIdx + 1)).get('tutorial') === '1') {
    return true;
  }
  return false;
}

export function shouldEnableStage11Tutorial(
  options: GameStartOptions,
  search?: string,
  hash?: string,
): boolean {
  if (hasTutorialForceQuery(search, hash)) return true;
  return !(options.seenEventIds ?? []).includes('__cleared_stage_1_1');
}

export function disabledButtonsForTutorial(allowed: Stage11TutorialAllowed): ButtonId[] {
  if (allowed === 'all') return ['skill3'];
  if (allowed === 'none') return [...ALL_BUTTONS];
  if (allowed === 'move_only') {
    return ['attack', 'skill1', 'skill2', 'skill3', 'buff', 'ultimate'];
  }
  return ALL_BUTTONS.filter((btn) => btn !== allowed);
}

type Handler = (event: never) => void;

export const createStage11Game: CreateGame = (container, options) => {
  const handlers = new Map<GameEventName, Set<Handler>>();
  const emit = <K extends GameEventName>(name: K, event: GameEventMap[K]) => {
    for (const h of handlers.get(name) ?? []) (h as (e: GameEventMap[K]) => void)(event);
  };
  const tutorialEnabled = shouldEnableStage11Tutorial(options);
  const iframe = document.createElement('iframe');
  iframe.title = '전투 화면';
  // 확대 배율 1.0: 스킬 범위가 화면에 다 들어오게 (2026-12-17 인선 결정, 기존 1.5)
  iframe.src = `${import.meta.env.BASE_URL}stage11/index.html?zoom=1${BUILD_QS}${lucidQs(options.avatar?.appearanceId)}${tutorialEnabled ? '&tutorial=1' : ''}`;
  iframe.tabIndex = -1;
  iframe.setAttribute('allow', 'autoplay; fullscreen');
  Object.assign(iframe.style, { width: '100%', height: '100%', border: '0', display: 'block', pointerEvents: 'none' });
  container.appendChild(iframe);

  const startedAt = Date.now();
  let state: 'loading' | 'ready' | 'running' | 'paused' | 'finished' | 'destroyed' = 'loading';
  let lastHud = '';
  let hintShown = false;
  let lastTutHintKey = '';
  let tutAllowed: Stage11TutorialAllowed = 'all';
  let sp = 0;

  const post = (data: object) => {
    try {
      iframe.contentWindow?.postMessage({ source: 'retronia-host', ...data }, '*');
    } catch {
      /* 정리 중이면 무시 */
    }
  };

  // 사이트 효과음 볼륨·음소거를 전투 안 스킬 시전음에 맞춘다
  const syncSfxVolume = createSfxVolumeSync(post);
  const heal = createStageHealBridge(post, (ev) => emit('itemUsed', ev));

  const stage = options.data.stage as
    | { rewards?: GameEventMap['result']['rewards']; joinedCompanions?: GameEventMap['result']['joinedCompanions'] }
    | undefined;
  const upgradeTree = extractUpgradeTreeFromBundle(options.data.skills);

  const ms = (s: number) => Math.max(0, Math.round(s * 1000));

  const hud = (s: StateMessage) => {
    sp = s.sp;
    tutAllowed = s.tutAllowed ?? 'all';
    const cooldowns: HudSnapshot['cooldowns'] = {
      jump: { remainingMs: 0, totalMs: 0 },
      dash: {
        remainingMs: ms(s.dash),
        totalMs: Math.round(COOL_TOTAL.dash - (s.up?.dashCut ?? 0) * 1000),
      },
      attack: { remainingMs: 0, totalMs: 0 },
      skill1: { remainingMs: ms(s.cd[0]), totalMs: Math.round(COOL_TOTAL.skill1 * (s.up?.cdLog ?? 1)) },
      skill2: { remainingMs: ms(s.cd[1]), totalMs: Math.round(COOL_TOTAL.skill2 * (s.up?.cdLog ?? 1)) },
      skill3: { remainingMs: 0, totalMs: 0 },
      buff: { remainingMs: ms(s.cd[2]), totalMs: COOL_TOTAL.buff },
    };
    const buff = s.buff > 0 ? { remainingMs: ms(s.buff), totalMs: BUFF_MS + Math.round((s.up?.buff ?? 0) * 1000) } : null;
    const snapshot: HudSnapshot = {
      lucid: { hp: Math.max(0, Math.round(s.hp)), hpMax: Math.round(s.hpMax ?? 100) },
      companions: [],
      cooldowns,
      // 1-1 에는 합동기(D)가 없으며, 튜토리얼 중에는 지정된 버튼만 활성화한다.
      disabledButtons: disabledButtonsForTutorial(tutAllowed),
      lockedButtons: [],
      buff,
      sp: { value: Math.round(s.sp), max: SP_MAX, ultimateReady: s.sp >= SP_MAX },
      statusEffects: [],
      minimap: {
        length: Math.round(s.world),
        lucidX: Math.round(s.px),
        view: { left: Math.round(s.cam), right: Math.round(s.cam + s.W) },
        companionX: null,
        enemies: s.enemies.map(Math.round),
        markers: s.bugs.map(([x, done]) => ({ x: Math.round(x), kind: 'gate' as const, cleared: done })),
      },
      currencyGained: s.kills * STAGE11_KILL_CURRENCY,
      activeCompanion: 'log',
      stageProgress: s.bugs.length ? s.bugs.filter(([, done]) => done).length / s.bugs.length : 0,
      ...(s.objective ? { objective: s.objective } : {}),
    };
    const key = JSON.stringify(snapshot);
    if (key !== lastHud) {
      lastHud = key;
      emit('hud', snapshot);
    }

    const tutHintKey = s.tutHint ? `${s.tutPhase ?? 'tut'}:${s.tutHint.target}:${s.tutHint.text}` : '';
    if (tutHintKey !== lastTutHintKey) {
      lastTutHintKey = tutHintKey;
      if (s.tutHint) {
        emit('hint', {
          hintId: 'h_tut',
          target: s.tutHint.target,
          text: s.tutHint.text,
          show: true,
        });
      } else {
        emit('hint', { hintId: 'h_tut', target: 'attack', text: '', show: false });
      }
    }

    if (!s.tutHint && s.near !== hintShown) {
      hintShown = s.near;
      emit('hint', { hintId: 'h_purify', target: 'attack', text: '공격 버튼을 눌러 균열을 정화하세요', show: s.near });
    }
  };

  const finish = (end: EndMessage) => {
    if (state === 'finished' || state === 'destroyed') return;
    state = 'finished';
    if (hintShown) emit('hint', { hintId: 'h_purify', target: 'attack', text: '', show: false });
    const base = stage?.rewards ?? { currency: 0, ap: 0, affection: {}, itemIds: [] };
    const result: StageResult = {
      resultId: `s11_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      stageId: options.stageId,
      outcome: end.win ? 'clear' : 'fail',
      elapsedMs: Date.now() - startedAt,
      seenEventIds: [],
      joinedCompanions: end.win ? (stage?.joinedCompanions ?? []) : [],
    };
    if (end.win) {
      result.rewards = {
        currency: base.currency + end.kills * STAGE11_KILL_CURRENCY,
        ap: base.ap,
        affection: base.affection ?? {},
        itemIds: base.itemIds ?? [],
      };
    }
    emit('result', result);
  };

  const onMessage = (e: MessageEvent) => {
    if (e.source !== iframe.contentWindow || state === 'destroyed') return;
    const d = e.data as
      | ({ source?: string; kind?: string } & Partial<StateMessage & EndMessage & DialogueMessage>)
      | null;
    if (!d || d.source !== 'retronia-stage11') return;
    if (d.kind === 'ready' && state === 'loading') {
      state = 'ready';
      syncSfxVolume();
      post({ kind: 'upgrades', tree: upgradeTree });
      emit('ready', { stageId: options.stageId });
    } else if (d.kind === 'state' && state !== 'finished') {
      syncSfxVolume();
      hud(d as StateMessage);
    } else if (d.kind === 'dialogue' && d.requestId && d.scriptId && state !== 'finished') {
      emit('dialogue', { requestId: d.requestId, scriptId: d.scriptId });
    } else if (d.kind === 'healed' || d.kind === 'itemDone') {
      heal.handleMessage(d as HealedMessage);
    } else if (d.kind === 'end') {
      finish(d as EndMessage);
    } else if (d.kind === 'fatal' && state !== 'finished') {
      // 전투 안 안전장치(__guard): 오류가 2초쯤 이어져 스스로 멈췄다
      emit('error', { code: 'RUNTIME', message: BATTLE_RUNTIME_ERROR, fatal: true });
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
      /* iframe 이 영역을 꽉 채우고, 본편이 가로 폭에 맞춰 스스로 비율을 맞춘다 */
    },
    input(command) {
      if (state !== 'running') return;
      if (command.kind === 'axis') {
        if (tutAllowed !== 'all' && tutAllowed !== 'move_only') return;
        post({ kind: 'axis', x: command.x, y: command.y });
        return;
      }
      if (command.button === 'skill3') return;
      if (tutAllowed !== 'all') {
        const ok =
          tutAllowed === 'move_only'
            ? command.button === 'jump' || command.button === 'dash'
            : tutAllowed === command.button;
        if (!ok) return;
      }
      if (command.button === 'ultimate' && command.phase === 'press' && sp < SP_MAX) return;
      post({ kind: 'button', button: command.button, phase: command.phase });
    },
    useItem(item) {
      if (state !== 'running' || !isBattleItem(item) || tutAllowed !== 'all') return;
      heal.requestItem(item);
    },
    dialogueDone(requestId) {
      if (state === 'destroyed') return;
      post({ kind: 'dialogueDone', requestId });
    },
    destroy() {
      state = 'destroyed';
      heal.destroy();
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
