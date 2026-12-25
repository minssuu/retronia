import type { CompanionId } from '@/shared/game-interface';

/**
 * 튜닝 랩 v2 — 역할별(공격·방어·지원) 스킬트리.
 * 기획: docs/03_ui/SKILL_TREE_V2.md (8장 칸 ID가 스테이지 브리지와의 약속).
 */

export type SkillRoleId = 'attack' | 'defense' | 'support';
export const ROLE_TREE_ORDER: readonly SkillRoleId[] = ['attack', 'defense', 'support'];

/** 열 안에서 n번째 칸이 열리려면 그 열 점수 합이 문턱 이상이어야 한다. */
export const SKILL_TREE_GATES = [0, 2, 4, 6] as const;

/** 홀로그램에 띄우는 인물 (lucid는 방어) */
export type HoloFigureId = CompanionId | 'lucid';

export type SkillIconId =
  | 'sword'
  | 'spin'
  | 'slash'
  | 'crown'
  | 'clock'
  | 'flag'
  | 'double'
  | 'bolt'
  | 'shield'
  | 'cross'
  | 'heart'
  | 'chain'
  | 'gun'
  | 'fan'
  | 'spark'
  | 'star'
  | 'boot'
  | 'drone'
  | 'seven'
  | 'target';

export type SkillNodeKind = '패시브' | '핵심';

export interface SkillEffectPart {
  text: string;
  highlight?: boolean;
}

export interface SkillNodeDef {
  id: string;
  name: string;
  icon: SkillIconId;
  maxRank: number;
  kind: SkillNodeKind;
  describe: (rank: number) => readonly SkillEffectPart[];
}

export interface SkillBranchDef {
  name: string;
  /** 이 동료가 합류해야 찍을 수 있는 열 (지원) */
  requires?: CompanionId;
  nodes: readonly SkillNodeDef[];
}

export interface RoleSkillTreeDef {
  id: SkillRoleId;
  name: string;
  color: string;
  toneRgb: string;
  figures: readonly HoloFigureId[];
  branches: readonly SkillBranchDef[];
}

export type SkillTreeAllocations = Record<SkillRoleId, number[][]>;

/** SaveData.skills.tree 저장 포맷: tree[roleId][nodeId] = rank */
export type SavedSkillTree = Record<string, Record<string, number>>;


/** 8×8 픽셀 아이콘 비트맵 (레트로니아/_mockup/skilltree/skilltree_mockup.html 원본) */
export const SKILL_TREE_ICONS: Record<SkillIconId, readonly string[]> = {
  sword: ['......##', '.....##.', '....##..', '#..##...', '.###....', '..##....', '.#.#....', '#.......'],
  spin: ['..####..', '.#....#.', '#..##..#', '#.#..#.#', '#.#.##.#', '#..#...#', '.#....#.', '..####..'],
  slash: ['......#.', '.....##.', '....##..', '...##...', '..##....', '.##.....', '##......', '#.......'],
  crown: ['........', '#..##..#', '##.##.##', '########', '########', '.######.', '.######.', '........'],
  clock: ['..####..', '.#....#.', '#...#..#', '#...#..#', '#...###.', '#......#', '.#....#.', '..####..'],
  flag: ['#.......', '####....', '#####...', '######..', '#####...', '####....', '#.......', '#.......'],
  double: ['.....#.#', '....#.#.', '...#.#..', '..#.#...', '.#.#....', '#.#.....', '.#......', '........'],
  bolt: ['....##..', '...##...', '..##....', '.######.', '....##..', '...##...', '..##....', '.#......'],
  shield: ['########', '#......#', '#..##..#', '#.####.#', '#..##..#', '.#....#.', '..#..#..', '...##...'],
  cross: ['...##...', '...##...', '...##...', '########', '########', '...##...', '...##...', '...##...'],
  heart: ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...', '........'],
  chain: ['##......', '#.#.....', '.###....', '..#.#...', '...###..', '....#.#.', '.....#.#', '......##'],
  gun: ['........', '########', '########', '###.....', '##......', '##......', '##......', '........'],
  fan: ['...#....', '...##...', '#..#..##', '.######.', '..####..', '.##.#..#', '#...#...', '....#...'],
  spark: ['...#....', '...#....', '#..#..#.', '.#.#.#..', '..###...', '########', '..###...', '.#.#.#..'],
  star: ['...##...', '...##...', '########', '.######.', '..####..', '.##..##.', '##....##', '........'],
  boot: ['..###...', '..###...', '..###...', '..###...', '..####..', '..#####.', '.#######', '.#######'],
  drone: ['##....##', '.#....#.', '..####..', '.######.', '.##..##.', '..####..', '...##...', '..#..#..'],
  seven: ['########', '########', '.....##.', '....##..', '...##...', '..##....', '..##....', '..##....'],
  target: ['..####..', '.#....#.', '#..##..#', '#.####.#', '#.####.#', '#..##..#', '.#....#.', '..####..'],
};

const p = (text: string, highlight = false): SkillEffectPart => ({ text, highlight });
const pct = (label: string, per: number, unit = '%', sign = '+') => (r: number) =>
  [p(label), p(`${sign}${+(per * r).toFixed(1)}${unit}`, true)];

export const SKILL_TREES: Record<SkillRoleId, RoleSkillTreeDef> = {
  attack: {
    id: 'attack',
    name: '공격',
    color: '#4dff9a',
    toneRgb: '77, 255, 154',
    figures: ['log', 'crack'],
    branches: [
      {
        name: '기본기',
        nodes: [
          { id: 'atk_base', name: '날 선 무기', icon: 'sword', maxRank: 5, kind: '패시브', describe: pct('기본 공격 피해 ', 4) },
          { id: 'atk_power', name: '공격력 증가', icon: 'bolt', maxRank: 5, kind: '패시브', describe: pct('전체 공격력 ', 3) },
          { id: 'atk_speed', name: '연타 리듬', icon: 'double', maxRank: 3, kind: '패시브', describe: pct('기본 공격 속도 ', 4) },
          {
            id: 'atk_finisher',
            name: '마무리 일격',
            icon: 'slash',
            maxRank: 1,
            kind: '핵심',
            describe: () => [p('기본 공격 3타째에 추가 피해 '), p('30%', true)],
          },
        ],
      },
      {
        name: '스킬',
        nodes: [
          { id: 'skl_dmg', name: '스킬 단련', icon: 'spin', maxRank: 5, kind: '패시브', describe: pct('A·S 스킬 피해 ', 6) },
          { id: 'skl_cd', name: '숨 고르기', icon: 'clock', maxRank: 5, kind: '패시브', describe: pct('A·S 재사용 대기 ', 3, '%', '−') },
          { id: 'skl_joint', name: '합동 숙련', icon: 'chain', maxRank: 3, kind: '패시브', describe: pct('D 합동 피해 ', 10) },
          {
            id: 'skl_reset',
            name: '연속 시전',
            icon: 'star',
            maxRank: 1,
            kind: '핵심',
            describe: () => [p('A·S 사용 시 '), p('10%', true), p(' 확률로 재사용 대기 즉시 초기화')],
          },
        ],
      },
      {
        name: '치명',
        nodes: [
          { id: 'crt_rate', name: '약점 포착', icon: 'target', maxRank: 5, kind: '패시브', describe: pct('치명타 확률 ', 2, '%p') },
          { id: 'crt_dmg', name: '치명 일격', icon: 'spark', maxRank: 3, kind: '패시브', describe: pct('치명타 피해 ', 10) },
          { id: 'crt_sp', name: '필살 충전', icon: 'fan', maxRank: 3, kind: '패시브', describe: pct('SP 획득 ', 5) },
          {
            id: 'crt_execute',
            name: '금빛 처형',
            icon: 'crown',
            maxRank: 1,
            kind: '핵심',
            describe: () => [p('F 필살기 피해 '), p('+20%', true), p(', 체력 30% 이하 적에게 '), p('+20%', true), p(' 추가')],
          },
        ],
      },
    ],
  },
  defense: {
    id: 'defense',
    name: '방어',
    color: '#4aa8ff',
    toneRgb: '74, 168, 255',
    figures: ['lucid'],
    branches: [
      {
        name: '체력',
        nodes: [
          { id: 'hp_max', name: '생명 회로', icon: 'heart', maxRank: 5, kind: '패시브', describe: pct('최대 체력 ', 5) },
          { id: 'hp_regen', name: '처치 회복', icon: 'cross', maxRank: 3, kind: '패시브', describe: pct('적 처치 시 체력 ', 1, '') },
          {
            id: 'hp_last',
            name: '마지막 버티기',
            icon: 'flag',
            maxRank: 1,
            kind: '핵심',
            describe: () => [p('전투당 1번, 쓰러질 피해를 '), p('체력 1', true), p('로 버팀')],
          },
        ],
      },
      {
        name: '방어',
        nodes: [
          { id: 'def_reduce', name: '방어막 코드', icon: 'shield', maxRank: 5, kind: '패시브', describe: pct('받는 피해 ', 3, '%', '−') },
          { id: 'def_inv', name: '피격 무적', icon: 'clock', maxRank: 3, kind: '패시브', describe: pct('맞은 뒤 무적 시간 ', 0.1, '초') },
          {
            id: 'def_reflect',
            name: '반사 장갑',
            icon: 'spark',
            maxRank: 1,
            kind: '핵심',
            describe: () => [p('맞을 때 주변 적에게 공격력 '), p('40%', true), p(' 반격')],
          },
        ],
      },
      {
        name: '기동',
        nodes: [
          { id: 'mov_speed', name: '가벼운 발', icon: 'boot', maxRank: 3, kind: '패시브', describe: pct('이동 속도 ', 3) },
          { id: 'mov_dash', name: '신속 돌파', icon: 'double', maxRank: 3, kind: '패시브', describe: pct('대시 재사용 대기 ', 0.1, '초', '−') },
          {
            id: 'mov_ghost',
            name: '잔상 회피',
            icon: 'fan',
            maxRank: 1,
            kind: '핵심',
            describe: () => [p('대시 중 공격을 맞으면 '), p('피해 없음', true)],
          },
        ],
      },
    ],
  },
  support: {
    id: 'support',
    name: '지원',
    color: '#b48cff',
    toneRgb: '180, 140, 255',
    figures: ['cache', 'tilt'],
    branches: [
      {
        name: '배리어',
        requires: 'cache',
        nodes: [
          { id: 'cache_barrier', name: '배리어 강화', icon: 'shield', maxRank: 5, kind: '패시브', describe: pct('배리어 흡수량 ', 10) },
          { id: 'cache_emergency', name: '긴급 보호막', icon: 'cross', maxRank: 3, kind: '패시브', describe: pct('위기 자동 보호막 재사용 ', 10, '%', '−') },
        ],
      },
      {
        name: '드론',
        requires: 'cache',
        nodes: [
          { id: 'drone_dmg', name: '드론 출력', icon: 'gun', maxRank: 5, kind: '패시브', describe: pct('드론 자동 공격 피해 ', 8) },
          { id: 'drone_rate', name: '드론 가속', icon: 'clock', maxRank: 5, kind: '패시브', describe: pct('드론 공격 간격 ', 5, '%', '−') },
          {
            id: 'drone_more',
            name: '드론 증설',
            icon: 'drone',
            maxRank: 2,
            kind: '핵심',
            describe: (r) => [p('드론 '), p(`${1 + r}대`, true), p(' — 드론마다 다른 적을 동시에 공격')],
          },
        ],
      },
      {
        name: '버프',
        requires: 'tilt',
        nodes: [
          { id: 'tilt_amp', name: '버프 증폭', icon: 'bolt', maxRank: 5, kind: '패시브', describe: pct('버프 효과(공격·이속·충전) ', 4, '%p') },
          { id: 'tilt_cd', name: '버프 순환', icon: 'clock', maxRank: 5, kind: '패시브', describe: pct('버프 재사용 대기 ', 1, '초', '−') },
          { id: 'tilt_dur', name: '버프 유지', icon: 'flag', maxRank: 3, kind: '패시브', describe: pct('버프 지속 ', 0.5, '초') },
          {
            id: 'tilt_jackpot',
            name: '잭팟',
            icon: 'seven',
            maxRank: 4,
            kind: '핵심',
            describe: (r) => [p('버프 걸 때 세 버프가 동시에 켜질 확률 '), p(`${5 * r}%`, true)],
          },
        ],
      },
    ],
  },
};

const NODE_INDEX: Record<string, { role: SkillRoleId; branch: number; tier: number; node: SkillNodeDef }> = {};
for (const role of ROLE_TREE_ORDER) {
  SKILL_TREES[role].branches.forEach((branch, b) =>
    branch.nodes.forEach((node, t) => {
      NODE_INDEX[node.id] = { role, branch: b, tier: t, node };
    }),
  );
}

export function findSkillNode(nodeId: string) {
  return NODE_INDEX[nodeId];
}


/**
 * 클리어한 스테이지 목록으로 총 AP를 계산한다.
 * - 1구역: stage_1_1~stage_1_5 일반(1 AP), stage_1_6 보스(3 AP), stage_1_7 등 구버전 무시
 * - 2구역 이상: stage_X_1~stage_X_4 일반(1 AP), stage_X_5 보스(3 AP)
 * - 별 3개 첫 달성 보너스: 스테이지당 AP +1
 */
export function calculateTotalAp(
  clearedStages: readonly string[],
  stars?: Readonly<Record<string, number>>,
): number {
  const unique = new Set(clearedStages);
  // 별 3개 첫 달성 보너스: 스테이지당 AP +1
  let total = stars ? Object.values(stars).filter((v) => v >= 3).length : 0;
  for (const id of unique) {
    const match = /^stage_(\d+)_(\d+)$/.exec(id);
    if (!match) continue;
    const chapter = Number(match[1]);
    const stageNum = Number(match[2]);
    if (chapter < 1 || stageNum < 1) continue;
    const bossNum = chapter === 1 ? 6 : 5;
    if (stageNum > bossNum) continue;
    total += stageNum === bossNum ? 3 : 1;
  }
  return total;
}


export function createEmptyAllocations(): SkillTreeAllocations {
  const make = (role: SkillRoleId) => SKILL_TREES[role].branches.map((b) => b.nodes.map(() => 0));
  return { attack: make('attack'), defense: make('defense'), support: make('support') };
}

export function isBranchUnlocked(
  role: SkillRoleId,
  branchIndex: number,
  joinedCompanions: readonly CompanionId[],
): boolean {
  const branch = SKILL_TREES[role].branches[branchIndex];
  if (!branch) return false;
  return !branch.requires || joinedCompanions.includes(branch.requires);
}

export function getBranchPoints(alloc: SkillTreeAllocations, role: SkillRoleId, branchIndex: number): number {
  const branch = alloc[role]?.[branchIndex];
  if (!branch) return 0;
  return branch.reduce((sum, v) => sum + v, 0);
}

export function getBranchMax(role: SkillRoleId, branchIndex: number): number {
  return SKILL_TREES[role].branches[branchIndex]?.nodes.reduce((s, n) => s + n.maxRank, 0) ?? 0;
}

export function getRolePoints(alloc: SkillTreeAllocations, role: SkillRoleId): number {
  const branches = alloc[role];
  if (!branches) return 0;
  return branches.reduce((sum, branch) => sum + branch.reduce((a, b) => a + b, 0), 0);
}

export function getTotalSpentAp(alloc: SkillTreeAllocations): number {
  return ROLE_TREE_ORDER.reduce((sum, id) => sum + getRolePoints(alloc, id), 0);
}

export function getNodeRank(alloc: SkillTreeAllocations, nodeId: string): number {
  const loc = NODE_INDEX[nodeId];
  if (!loc) return 0;
  return alloc[loc.role]?.[loc.branch]?.[loc.tier] ?? 0;
}

export function canAddSkillPoint(
  alloc: SkillTreeAllocations,
  totalAp: number,
  role: SkillRoleId,
  branchIndex: number,
  tierIndex: number,
  joinedCompanions: readonly CompanionId[],
): boolean {
  const node = SKILL_TREES[role].branches[branchIndex]?.nodes[tierIndex];
  if (!node || !isBranchUnlocked(role, branchIndex, joinedCompanions)) return false;
  const current = alloc[role]?.[branchIndex]?.[tierIndex] ?? 0;
  const gate = SKILL_TREE_GATES[tierIndex] ?? Infinity;
  return (
    getTotalSpentAp(alloc) < totalAp &&
    current < node.maxRank &&
    getBranchPoints(alloc, role, branchIndex) >= gate
  );
}

export function canRemoveSkillPoint(
  alloc: SkillTreeAllocations,
  role: SkillRoleId,
  branchIndex: number,
  tierIndex: number,
): boolean {
  const branch = alloc[role]?.[branchIndex];
  if (!branch || (branch[tierIndex] ?? 0) <= 0) return false;
  // 찍혀 있는 상위 칸마다, 그 아래 칸 점수 합이 문턱 이상으로 남아야 함
  for (let k = 1; k < branch.length; k++) {
    if ((branch[k] ?? 0) > 0) {
      let below = 0;
      for (let j = 0; j < k; j++) {
        below += (branch[j] ?? 0) - (j === tierIndex ? 1 : 0);
      }
      if (below < SKILL_TREE_GATES[k]!) return false;
    }
  }
  return true;
}

/** 오른쪽 요약 3줄 */
export function getRoleSummary(
  alloc: SkillTreeAllocations,
  role: SkillRoleId,
): ReadonlyArray<{ label: string; value: string }> {
  const r = (id: string) => getNodeRank(alloc, id);
  const fmt = (v: number, unit: string, sign = '+') => (v === 0 ? `0${unit}` : `${sign}${v}${unit}`);
  if (role === 'attack') {
    return [
      { label: '피해', value: fmt(r('atk_power') * 3, '%') },
      { label: '스킬', value: fmt(r('skl_dmg') * 6, '%') },
      { label: '치명', value: fmt(r('crt_rate') * 2, '%p') },
    ];
  }
  if (role === 'defense') {
    return [
      { label: '체력', value: fmt(r('hp_max') * 5, '%') },
      { label: '방어', value: fmt(r('def_reduce') * 3, '%', '−') },
      { label: '기동', value: fmt(r('mov_speed') * 3, '%') },
    ];
  }
  return [
    { label: '배리어', value: fmt(r('cache_barrier') * 10, '%') },
    { label: '드론', value: `${1 + r('drone_more')}대` },
    { label: '버프', value: fmt(r('tilt_amp') * 4, '%p') },
  ];
}

/** 화면 배열 상태 -> SaveData.skills.tree 직렬화 (양수 랭크만 기록) */
export function serializeSkillTree(alloc: SkillTreeAllocations): SavedSkillTree {
  const result: SavedSkillTree = {};
  for (const role of ROLE_TREE_ORDER) {
    const map: Record<string, number> = {};
    SKILL_TREES[role].branches.forEach((branch, b) =>
      branch.nodes.forEach((node, t) => {
        const raw = alloc[role]?.[b]?.[t] ?? 0;
        const rank = Math.max(0, Math.min(node.maxRank, Math.floor(raw)));
        if (rank > 0) map[node.id] = rank;
      }),
    );
    if (Object.keys(map).length > 0) result[role] = map;
  }
  return result;
}

export interface DeserializeSkillTreeResult {
  allocations: SkillTreeAllocations;
  /** 데이터 꼬임(문턱 위반, 총 AP 초과, 알 수 없는 칸)으로 자동 보정되었는지 여부 */
  trimmed: boolean;
  /** v1(인물별) 저장에 투자분이 있어 전부 AP로 돌려줬는지 */
  legacyRefund: boolean;
}

/** v1(인물별: log/crack/…) 키에 찍힌 점수가 있는지 */
export function hasLegacySkillTree(rawTree: unknown): boolean {
  if (!rawTree || typeof rawTree !== 'object') return false;
  return Object.entries(rawTree as Record<string, unknown>).some(
    ([key, map]) =>
      !(ROLE_TREE_ORDER as readonly string[]).includes(key) &&
      !!map &&
      typeof map === 'object' &&
      Object.values(map as Record<string, unknown>).some((v) => typeof v === 'number' && v > 0),
  );
}

/**
 * SaveData.skills.tree -> 화면 배열 상태 역직렬화.
 * - v1 인물별 키(log/crack 등)는 무시 = 전부 환불.
 * - 문턱 조건이 깨진 상위 칸을 정리.
 * - 쓴 AP가 totalAp보다 크면 뒤쪽 티어 → 뒤쪽 역할 → 뒤쪽 열부터 깎아 맞춘다.
 */
export function deserializeSkillTree(
  rawTree: SavedSkillTree | undefined | null,
  totalAp: number,
): DeserializeSkillTreeResult {
  const alloc = createEmptyAllocations();
  const safeTotalAp = Math.max(0, Math.floor(Number.isFinite(totalAp) ? totalAp : 0));
  const legacyRefund = hasLegacySkillTree(rawTree);
  let trimmed = legacyRefund;

  if (rawTree && typeof rawTree === 'object') {
    for (const role of ROLE_TREE_ORDER) {
      const rawMap = rawTree[role];
      if (!rawMap || typeof rawMap !== 'object') continue;
      for (const [nodeId, rawVal] of Object.entries(rawMap)) {
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal <= 0) continue;
        const loc = NODE_INDEX[nodeId];
        if (!loc || loc.role !== role) {
          trimmed = true;
          continue;
        }
        const clamped = Math.max(0, Math.min(loc.node.maxRank, Math.floor(rawVal)));
        if (clamped !== rawVal) trimmed = true;
        alloc[role][loc.branch]![loc.tier] = clamped;
      }
    }
  }

  // 1) 문턱 위반 보정: 위 티어부터 확인해 하위 점수가 모자라면 상위 칸을 비운다
  for (const role of ROLE_TREE_ORDER) {
    for (const branch of alloc[role]) {
      for (let t = branch.length - 1; t >= 1; t--) {
        if ((branch[t] ?? 0) <= 0) continue;
        let below = 0;
        for (let j = 0; j < t; j++) below += branch[j] ?? 0;
        if (below < SKILL_TREE_GATES[t]!) {
          branch[t] = 0;
          trimmed = true;
        }
      }
    }
  }

  // 2) 남은 AP가 음수면 뒤쪽 칸부터 1씩 깎는다 (문턱을 지키며, 그래도 남으면 강제)
  let excess = getTotalSpentAp(alloc) - safeTotalAp;
  if (excess > 0) {
    trimmed = true;
    for (const respectGates of [true, false]) {
      for (let t = SKILL_TREE_GATES.length - 1; t >= 0 && excess > 0; t--) {
        for (let rIdx = ROLE_TREE_ORDER.length - 1; rIdx >= 0 && excess > 0; rIdx--) {
          const role = ROLE_TREE_ORDER[rIdx]!;
          for (let b = alloc[role].length - 1; b >= 0 && excess > 0; b--) {
            const branch = alloc[role][b]!;
            while (
              (branch[t] ?? 0) > 0 &&
              excess > 0 &&
              (!respectGates || canRemoveSkillPoint(alloc, role, b, t))
            ) {
              branch[t] = (branch[t] ?? 0) - 1;
              excess -= 1;
            }
          }
        }
      }
    }
  }

  return { allocations: alloc, trimmed, legacyRefund };
}

/**
 * 전투 진입 시 보낼 트리. 공격·방어는 그대로,
 * 지원은 이번 스테이지에 함께하는 동료(캐시·틸트)의 칸만 남긴다.
 */
export function filterPartySkillTree(
  rawTree: SavedSkillTree | undefined | null,
  companions: readonly CompanionId[],
): SavedSkillTree {
  if (!rawTree || typeof rawTree !== 'object') return {};
  const result: SavedSkillTree = {};
  for (const role of ROLE_TREE_ORDER) {
    const map = rawTree[role];
    if (!map || typeof map !== 'object') continue;
    const clean: Record<string, number> = {};
    for (const [nodeId, rank] of Object.entries(map)) {
      if (typeof rank !== 'number' || !Number.isFinite(rank) || rank <= 0) continue;
      const loc = NODE_INDEX[nodeId];
      if (!loc || loc.role !== role) continue;
      const requires = SKILL_TREES[role].branches[loc.branch]!.requires;
      if (requires && !companions.includes(requires)) continue;
      clean[nodeId] = Math.floor(rank);
    }
    if (Object.keys(clean).length > 0) result[role] = clean;
  }
  return result;
}

/** GameStartOptions.data.skills에서 안전하게 tree를 꺼낸다. */
export function extractUpgradeTreeFromBundle(skillsData: unknown): SavedSkillTree {
  if (!skillsData || typeof skillsData !== 'object') return {};
  const maybeTree = (skillsData as { tree?: unknown }).tree;
  if (!maybeTree || typeof maybeTree !== 'object') return {};
  const result: SavedSkillTree = {};
  for (const [compId, rawMap] of Object.entries(maybeTree as Record<string, unknown>)) {
    if (!rawMap || typeof rawMap !== 'object') continue;
    const clean: Record<string, number> = {};
    for (const [nodeId, rank] of Object.entries(rawMap as Record<string, unknown>)) {
      if (typeof rank === 'number' && Number.isFinite(rank) && rank > 0) {
        clean[nodeId] = Math.floor(rank);
      }
    }
    if (Object.keys(clean).length > 0) {
      result[compId] = clean;
    }
  }
  return result;
}
