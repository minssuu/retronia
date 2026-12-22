/**
 * RETRONiA 웹앱 ↔ 게임 모듈 약속 (GAME_INTERFACE v0.1)
 * 수정 책임: Claude. 변경이 필요하면 인계 메모로 요청.
 * 단위: 시간 ms, 길이 내부 px, 속도 px/s, 확률 0~1, 배율 1.0 = 100%.
 * 이 파일은 타입만 담는다. 다른 파일을 import 하지 않는다.
 */

export const GAME_INTERFACE_VERSION = '0.4.0';

/* ───────── 식별자 ───────── */

export type CharacterId = 'lucid' | 'log' | 'crack' | 'tilt' | 'cache' | 'null_boss';
export type CompanionId = 'log' | 'crack' | 'tilt' | 'cache';

/** 소문자_밑줄 문자열. 예: 'stage_1_1' */
export type StageId = string;

/* ───────── 시작 옵션 ───────── */

/**
 * 루시드 외형. 파츠 조합은 폐기(v0.4) — 완성된 외형 5종 중 하나(data/appearances.json).
 * 예: { appearanceId: 'lucid_01' }
 */
export interface AvatarLoadout {
  appearanceId: string;
}

export interface GameStartOptions {
  stageId: StageId;
  /** 동행 동료. 버튼으로 불러낼 수 있는 순서. 1-1 시작 시점에는 빈 배열일 수 있다. */
  companions: CompanionId[];
  avatar: AvatarLoadout;
  /** 웹앱이 불러온 실행 데이터(data/*.json). 게임은 fetch 하지 않는다. */
  data: GameDataBundle;
  /** 정적 에셋 기준 경로. 예: '/assets/game/' */
  assetBaseUrl: string;
  /** 재현 가능한 난수용. 테스트에서 고정. */
  seed?: number;
  /** 이미 본 이벤트 ID 목록(튜토리얼 재표시 방지 등). */
  seenEventIds?: string[];
  debug?: boolean;
}

/** data/ 폴더의 JSON 들. 형식은 docs/02_rules·03_data 명세를 따른다. v0.1 에서는 느슨하게 둔다. */
export interface GameDataBundle {
  testValues?: unknown;
  /** data/combat.json (docs/02_rules/COMBAT_RULES.md) */
  combat?: unknown;
  characters?: unknown;
  enemies?: unknown;
  skills?: unknown;
  /** data/stages/<stageId>.json (docs/04_stages) */
  stage?: unknown;
  events?: unknown;
}

/* ───────── 입력 ───────── */

export type ButtonId = 'jump' | 'dash' | 'attack' | 'skill1' | 'skill2' | 'skill3' | 'buff' | 'ultimate';

/** 재사용 대기시간이 있는 버튼. ultimate 는 시간 대신 SP 로 열린다. */
export type CooldownButtonId = Exclude<ButtonId, 'ultimate'>;

export type InputCommand =
  /** 스틱. x, y 는 -1~1, 데드존 처리는 웹앱이 하고 0 은 정지. */
  | { kind: 'axis'; x: number; y: number }
  /**
   * 버튼. press 는 눌림, release 는 정상 뗌, cancel 은 손가락이 버튼 밖으로
   * 나가거나 터치가 취소됨(효과 없이 해제).
   */
  | { kind: 'button'; button: ButtonId; phase: 'press' | 'release' | 'cancel' };

/* ───────── 게임 인스턴스 ───────── */

export type PauseReason = 'user' | 'hidden' | 'blur' | 'dialogue' | 'menu';

export interface GameInstance {
  /** 에셋 로드 후 'ready' 이벤트. 그 뒤 start() 로 진행 시작. */
  start(): void;
  pause(reason: PauseReason): void;
  resume(): void;
  /** 렌더 영역 크기 변경(CSS px). 내부 해상도 변환은 게임이 처리. */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void;
  input(command: InputCommand): void;
  /** 대화가 끝났음을 알림. 'dialogue' 이벤트의 requestId 를 그대로 돌려준다. */
  dialogueDone(requestId: string): void;
  /** 소비 아이템 사용 요청 (본편 iframe 어댑터만 구현. 프로토타입 엔진은 생략하여 버튼 숨김). */
  useItem?(item: BattleItemId): void;
  /** 리스너·타이머·캔버스 정리. 호출 후 인스턴스는 재사용하지 않는다. */
  destroy(): void;
  on<K extends GameEventName>(name: K, handler: (event: GameEventMap[K]) => void): () => void;
}

/** 게임 모듈이 내보내는 진입 함수의 형태. 구현은 src/game/ (Codex). */
export type CreateGame = (container: HTMLElement, options: GameStartOptions) => GameInstance;

/* ───────── 게임 → 웹앱 이벤트 ───────── */

export interface HudSnapshot {
  lucid: { hp: number; hpMax: number };
  companions: Array<{ id: CompanionId; hp: number; hpMax: number; onField: boolean }>;
  /** 버튼별 남은 재사용 대기시간. 0 이면 사용 가능. */
  cooldowns: Record<CooldownButtonId, { remainingMs: number; totalMs: number }>;
  /** 지금 누를 수 없는 버튼(동료 없음, 대화 중 등). 웹앱은 흐리게 표시. */
  disabledButtons: ButtonId[];
  /** 스테이지에서 아직 열리지 않은 버튼(튜토리얼). 웹앱은 자물쇠 표시. disabledButtons 에도 포함된다. */
  lockedButtons?: ButtonId[];
  /** 버프 남은 시간. 없으면 null. (statusEffects 에도 같은 값이 들어간다) */
  buff?: { remainingMs: number; totalMs: number } | null;
  /** 전투 게이지. value 가 max 에 닿으면 ultimate 버튼이 나타난다. */
  sp?: { value: number; max: number; ultimateReady: boolean };
  /** 루시드 이름 아래 작은 아이콘으로 표시할 버프·디버프. */
  statusEffects?: StatusEffect[];
  /** 미니맵. */
  minimap?: MinimapSnapshot;
  /** 이번 판에서 처치로 얻은 재화 합계. */
  currencyGained?: number;
  /** 버튼 아이콘 색에 쓸 현재 출격 동료. 없으면 null. */
  activeCompanion: CompanionId | null;
  stageProgress: number; // 0~1
  /** 보스 스테이지에서만. 화면 위쪽 보스 체력 바에 쓴다. 보스가 없으면 null/생략. */
  boss?: BossHudSnapshot | null;
  /** 4구역 멀티룸: 현재 방 ID */
  room?: string;
  /** 4구역 멀티룸: 방 미니맵 칸 목록 (있을 때만 방 미니맵·퀘스트 카운터 표시) */
  rooms?: RoomMinimapNode[];
  /** 4구역 포탈 근접 상태 (near가 있으면 정화/공격 버튼에 포탈 '이동' 상태 표시) */
  portals?: PortalHudSnapshot | null;
  /** 4구역 퀘스트 카운터 정보 */
  quest?: Zone4QuestSnapshot | null;
  /** 4-2 넘침 감소 누적 수 (값이 증가하면 붉은 '-1' 연출) */
  questLost?: number;
  /** 5구역: 기억 조각 회수 중(본편이 3초 정지)이면 조각 id */
  zone5Memory?: string | null;
  /** 5구역 5-1: 터미널 명령 입력 상태 */
  zone5Command?: { seq: string[]; idx: number; lockedMs: number } | null;
  /** 4구역 틸트 합류·버프·쿨타임 상태 */
  tilt?: TiltHudSnapshot | null;
  /** 스테이지 상단 목표(있으면 그대로 표시, 없으면 웹 폴백 사용) */
  objective?: StageObjectiveSnapshot | null;
}

export type ObjectiveIconId =
  | 'crack'
  | 'wave'
  | 'rune'
  | 'lamp'
  | 'bear'
  | 'boss'
  | 'relay'
  | 'timer'
  | 'key'
  | 'scanner'
  | 'room'
  | 'bug'
  | 'coin_key'
  | 'floor';

export interface StageObjectiveSnapshot {
  id: string;
  icon: ObjectiveIconId | string;
  text: string;
  cur?: number | null;
  goal?: number | null;
  timerMs?: number | null;
  percent?: number | null;
  step?: number;
  steps?: number;
}

export interface RoomMinimapNode {
  id: string;
  col: number;
  row: number;
  done: boolean;
  remaining: number;
  warn?: boolean;
  goal?: boolean;
  locked?: boolean;
}

export interface PortalHudSnapshot {
  near: string | null;
}

export type Zone4QuestKind = 'clearRooms' | 'kills' | 'keys' | 'floors' | 'boss';

export interface Zone4QuestSnapshot {
  kind: Zone4QuestKind;
  cur: number;
  goal: number;
  /** 남은 시간 (ms, 예: 4-4 2층 버티기) */
  timer?: number;
}

export type TiltBuffKind = 'attack' | 'speed' | 'charge';

export interface TiltHudSnapshot {
  joined: boolean;
  buff: TiltBuffKind | null;
  /** 버프 남은 시간 (ms) */
  buffLeft: number;
  /** 재사용 대기 남은 시간 (ms) */
  cd: number;
}

export interface BossHudSnapshot {
  name: string;
  hp: number;
  hpMax: number;
  /** 지금 페이즈 (1부터) */
  phase: number;
  phaseCount: number;
  /** 페이즈가 바뀌는 체력 비율 (0~1, 큰 값부터). 바 위에 눈금으로 표시 */
  phaseAt: number[];
  /** 그로기(무력화) 중 — 받는 피해 증가 */
  groggy: boolean;
}

export interface StatusEffect {
  /** 아이콘 ID. 예: 'buff_power' → assets/game/ui/status/buff_power.png */
  id: string;
  kind: 'buff' | 'debuff';
  remainingMs: number;
  totalMs: number;
}

export interface MinimapSnapshot {
  /** 스테이지 길이(내부 px). 0 이면 미니맵 숨김. */
  length: number;
  lucidX: number;
  /** 지금 화면에 보이는 구간. */
  view: { left: number; right: number };
  companionX: number | null;
  enemies: number[];
  markers: Array<{ x: number; kind: 'wave' | 'gate' | 'goal'; cleared: boolean }>;
}

export interface DialogueRequest {
  requestId: string;
  /** docs/06_story 의 대본 ID. 웹앱이 대본을 찾아 DialogBox 로 재생. */
  scriptId: string;
}

/** 튜토리얼 안내. show:false 면 해당 안내를 숨긴다. */
export interface HintEvent {
  hintId: string;
  target: ButtonId | 'stick';
  text: string;
  show: boolean;
}

export type StageOutcome = 'clear' | 'fail' | 'quit';

export interface StageResult {
  /** 결과 1건마다 고유. 웹앱은 같은 resultId 를 두 번 반영하지 않는다. */
  resultId: string;
  stageId: StageId;
  outcome: StageOutcome;
  elapsedMs: number;
  /** clear 일 때만. 값은 data 기준이며 게임은 계산만, 저장은 웹앱. */
  rewards?: {
    currency: number;
    ap: number;
    affection: Partial<Record<CompanionId, number>>;
    itemIds: string[];
  };
  /** 진행 중 본 이벤트(튜토리얼 등). 웹앱이 세이브에 합친다. */
  seenEventIds: string[];
  /** clear 로 새로 합류한 동료. */
  joinedCompanions: CompanionId[];
  /** 별점(0~3). 웹앱 전투 화면이 체력·전투 시간으로 계산해 넣는다. */
  stars?: 0 | 1 | 2 | 3;
  /** 5-5 전용: 동시에 열려 있던 균열의 최고치(별점 계산용). */
  cracksMax?: number;
}

export interface GameEventMap {
  ready: { stageId: StageId };
  paused: { reason: PauseReason };
  resumed: Record<string, never>;
  hud: HudSnapshot; // 값이 바뀔 때만, 최대 초당 10회
  hint: HintEvent;
  dialogue: DialogueRequest; // 게임은 스스로 'dialogue' 사유로 정지하고 dialogueDone 을 기다린다
  result: StageResult; // 스테이지당 정확히 1회
  itemUsed: { item: BattleItemId; ok: boolean }; // 보급품 사용 응답(1초 미응답 시 ok:false)
  error: { code: string; message: string; fatal: boolean };
}

export type GameEventName = keyof GameEventMap;

/** 전투에서 쓰는 상점 보급품 (회복팩·방어 칩·오버클럭 앰플) */
export type BattleItemId = 'healPack' | 'shieldChip' | 'overclockAmpule';
