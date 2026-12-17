import type { CompanionId } from '@/shared/game-interface';

export const SKILL_TREE_GATES = [0, 2, 4, 5, 9] as const;
export const SKILL_TREE_BRANCHES = ['공격', '기술', '수호'] as const;
export const SKILL_TREE_BRANCH_MAX = 13;
export const COMPANION_TREE_ORDER: readonly CompanionId[] = ['log', 'crack', 'tilt', 'cache'];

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
  | 'star';

export type SkillNodeKind = '패시브' | '강화' | '핵심';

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

export interface CompanionSkillTreeDef {
  id: CompanionId;
  name: string;
  color: string;
  branches:
    | readonly [readonly SkillNodeDef[], readonly SkillNodeDef[], readonly SkillNodeDef[]]
    | null;
}

export type SkillTreeAllocations = Record<CompanionId, number[][]>;

/** SaveData.skills.tree 저장 포맷: tree[companionId][nodeId] = rank */
export type SavedSkillTree = Record<string, Record<string, number>>;

/** 강화·핵심 칸은 전투 효과 연결 전까지 '준비 중'으로 잠금한다. */
export function isSkillNodeWip(node: Pick<SkillNodeDef, 'kind'>): boolean {
  return node.kind !== '패시브';
}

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
};

const p = (text: string, highlight = false): SkillEffectPart => ({ text, highlight });

/**
 * 동료별 AP 스킬트리 노드 데이터.
 * 시안(skilltree_mockup.html)의 TREES를 그대로 옮겨 추후 저장·전투 계산에 바로 연결할 수 있게 구성.
 */
export const SKILL_TREES: Record<CompanionId, CompanionSkillTreeDef> = {
  log: {
    id: 'log',
    name: '로그',
    color: '#F2C14E',
    branches: [
      [
        {
          id: 'log_atk_0',
          name: '날 선 검',
          icon: 'sword',
          maxRank: 5,
          kind: '패시브',
          describe: (r) => [p('기본 공격 피해 '), p(`+${4 * r}%`, true)],
        },
        {
          id: 'log_atk_1',
          name: '회전 가속',
          icon: 'spin',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('A 회전베기 피해 '), p(`+${6 * r}%`, true)],
        },
        {
          id: 'log_atk_2',
          name: '폭풍 회전',
          icon: 'spin',
          maxRank: 1,
          kind: '강화',
          describe: () => [
            p('A 회오리 반경 '),
            p('+15%', true),
            p(', 큰 회오리가 적을 살짝 끌어당김'),
          ],
        },
        {
          id: 'log_atk_3',
          name: '일섬 단련',
          icon: 'slash',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('S 검기 피해 '), p(`+${6 * r}%`, true)],
        },
        {
          id: 'log_atk_4',
          name: '금빛 처형',
          icon: 'crown',
          maxRank: 1,
          kind: '핵심',
          describe: () => [
            p('F 필살기 피해 '),
            p('+25%', true),
            p(', 컷인 뒤 마무리 일섬 1회 추가'),
          ],
        },
      ],
      [
        {
          id: 'log_tec_0',
          name: '숨 고르기',
          icon: 'clock',
          maxRank: 5,
          kind: '패시브',
          describe: (r) => [p('A·S 재사용 대기 '), p(`−${3 * r}%`, true)],
        },
        {
          id: 'log_tec_1',
          // 버프(Q)는 틸트 효과라 로그 트리에서 빼고 대시 강화로 교체 (인선 2026-12-17)
          name: '신속 돌파',
          icon: 'double',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('대시 재사용 대기 '), p(`−${(0.1 * r).toFixed(1)}초`, true)],
        },
        {
          id: 'log_tec_2',
          name: '이중 검기',
          icon: 'double',
          maxRank: 1,
          kind: '강화',
          describe: () => [p('S 검기가 0.25초 뒤 '), p('한 번 더', true), p(' 나감(피해 50%)')],
        },
        {
          id: 'log_tec_3',
          name: '기세',
          icon: 'bolt',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('SP 획득 '), p(`+${5 * r}%`, true)],
        },
        {
          id: 'log_tec_4',
          name: '합동 숙련',
          icon: 'star',
          maxRank: 1,
          kind: '핵심',
          describe: () => [
            p('합동기(D) 재사용 대기 '),
            p('−2초', true),
            p(', 로그 쪽 피해 +20%'),
          ],
        },
      ],
      [
        {
          id: 'log_def_0',
          name: '북부의 외투',
          icon: 'shield',
          maxRank: 5,
          kind: '패시브',
          describe: (r) => [p('루시드 최대 체력 '), p(`+${5 * r}%`, true)],
        },
        {
          id: 'log_def_1',
          name: '호위 본능',
          icon: 'shield',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('피격 후 무적 시간 '), p(`+${(0.1 * r).toFixed(1)}초`, true)],
        },
        {
          id: 'log_def_2',
          name: '수호 결계',
          icon: 'spark',
          maxRank: 1,
          kind: '강화',
          describe: () => [p('전투·웨이브 시작 시 체력 '), p('10%', true), p(' 보호막')],
        },
        {
          id: 'log_def_3',
          name: '응급 처치',
          icon: 'cross',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('적 처치 시 체력 '), p(`${r}`, true), p(' 회복')],
        },
        {
          id: 'log_def_4',
          name: '불굴',
          icon: 'heart',
          maxRank: 1,
          kind: '핵심',
          describe: () => [
            p('전투마다 1번, 쓰러질 피해를 받으면 '),
            p('체력 1', true),
            p('로 버팀'),
          ],
        },
      ],
    ],
  },
  crack: {
    id: 'crack',
    name: '크랙',
    color: '#B6F23A',
    branches: [
      [
        {
          id: 'crack_atk_0',
          name: '과충전 탄',
          icon: 'gun',
          maxRank: 5,
          kind: '패시브',
          describe: (r) => [p('기본 공격 피해 '), p(`+${4 * r}%`, true)],
        },
        {
          id: 'crack_atk_1',
          name: '체인 증폭',
          icon: 'chain',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('A 체인 오버로드 피해 '), p(`+${6 * r}%`, true)],
        },
        {
          id: 'crack_atk_2',
          name: '연쇄 확장',
          icon: 'chain',
          maxRank: 1,
          kind: '강화',
          describe: () => [p('A 체인 연결 범위 '), p('+15%', true), p(', 대상 1명 추가')],
        },
        {
          id: 'crack_atk_3',
          name: '레일 과열',
          icon: 'bolt',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('S 레일건 피해 '), p(`+${6 * r}%`, true)],
        },
        {
          id: 'crack_atk_4',
          name: '크래시 앵콜',
          icon: 'crown',
          maxRank: 1,
          kind: '핵심',
          describe: () => [
            p('F 크래시 레이브 마지막 방전이 '),
            p('한 번 더', true),
            p('(총 피해 +25%)'),
          ],
        },
      ],
      [
        {
          id: 'crack_tec_0',
          name: '쿨링 팬',
          icon: 'fan',
          maxRank: 5,
          kind: '패시브',
          describe: (r) => [p('A·S 재사용 대기 '), p(`−${3 * r}%`, true)],
        },
        {
          id: 'crack_tec_1',
          name: '공중 사격',
          icon: 'gun',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('공중 기본 공격 피해 '), p(`+${8 * r}%`, true)],
        },
        {
          id: 'crack_tec_2',
          name: '더블 레일',
          icon: 'double',
          maxRank: 1,
          kind: '강화',
          describe: () => [p('S 레일건이 0.2초 뒤 '), p('한 발 더', true), p('(피해 40%)')],
        },
        {
          id: 'crack_tec_3',
          name: '감전 축적',
          icon: 'bolt',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('SP 획득 '), p(`+${5 * r}%`, true)],
        },
        {
          id: 'crack_tec_4',
          name: '합동 과부하',
          icon: 'star',
          maxRank: 1,
          kind: '핵심',
          describe: () => [
            p('합동기(D) 재사용 대기 '),
            p('−2초', true),
            p(', 폭발 범위 +20%'),
          ],
        },
      ],
      [
        {
          id: 'crack_def_0',
          name: '전자 방벽',
          icon: 'shield',
          maxRank: 5,
          kind: '패시브',
          describe: (r) => [p('루시드 최대 체력 '), p(`+${5 * r}%`, true)],
        },
        {
          id: 'crack_def_1',
          name: '정전기 반사',
          icon: 'spark',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('피격 시 주변 적에게 공격력 '), p(`${r * 40}%`, true), p(' 감전 피해')],
        },
        {
          id: 'crack_def_2',
          name: '비상 실드',
          icon: 'shield',
          maxRank: 1,
          kind: '강화',
          describe: () => [p('전투·웨이브 시작 시 체력 '), p('10%', true), p(' 보호막')],
        },
        {
          id: 'crack_def_3',
          name: '리부트',
          icon: 'cross',
          maxRank: 3,
          kind: '패시브',
          describe: (r) => [p('적 처치 시 체력 '), p(`${r}`, true), p(' 회복')],
        },
        {
          id: 'crack_def_4',
          name: '백업 프로토콜',
          icon: 'heart',
          maxRank: 1,
          kind: '핵심',
          describe: () => [
            p('전투마다 1번, 쓰러지면 '),
            p('체력 30%', true),
            p('로 재기동'),
          ],
        },
      ],
    ],
  },
  tilt: {
    id: 'tilt',
    name: '틸트',
    color: '#E04FF0',
    branches: null,
  },
  cache: {
    id: 'cache',
    name: '캐시',
    color: '#45E0C0',
    branches: null,
  },
};

/**
 * 클리어한 스테이지 목록으로 총 AP를 계산한다.
 * - 일반 스테이지(1~4): 1 AP
 * - 구역 보스 스테이지(각 구역 5번): 3 AP
 * - 과거 1-6/1-7 같은 구버전 ID는 무시한다.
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
    const stageNum = Number(match[2]);
    if (stageNum < 1 || stageNum > 5) continue;
    total += stageNum === 5 ? 3 : 1;
  }
  return total;
}

export function createEmptyAllocations(): SkillTreeAllocations {
  return {
    log: [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
    crack: [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
    tilt: [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
    cache: [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
  };
}

export function getBranchPoints(
  alloc: SkillTreeAllocations,
  companion: CompanionId,
  branchIndex: number,
): number {
  const branch = alloc[companion]?.[branchIndex];
  if (!branch) return 0;
  return branch.reduce((sum, v) => sum + v, 0);
}

export function getCompanionPoints(
  alloc: SkillTreeAllocations,
  companion: CompanionId,
): number {
  const branches = alloc[companion];
  if (!branches) return 0;
  return branches.reduce((sum, branch) => sum + branch.reduce((a, b) => a + b, 0), 0);
}

export function getTotalSpentAp(alloc: SkillTreeAllocations): number {
  return COMPANION_TREE_ORDER.reduce((sum, id) => sum + getCompanionPoints(alloc, id), 0);
}

export function canAddSkillPoint(
  alloc: SkillTreeAllocations,
  totalAp: number,
  companion: CompanionId,
  branchIndex: number,
  tierIndex: number,
): boolean {
  const tree = SKILL_TREES[companion];
  const node = tree.branches?.[branchIndex]?.[tierIndex];
  if (!node || isSkillNodeWip(node)) return false;
  const current = alloc[companion]?.[branchIndex]?.[tierIndex] ?? 0;
  const gate = SKILL_TREE_GATES[tierIndex] ?? 0;
  return (
    getTotalSpentAp(alloc) < totalAp &&
    current < node.maxRank &&
    getBranchPoints(alloc, companion, branchIndex) >= gate
  );
}

export function canRemoveSkillPoint(
  alloc: SkillTreeAllocations,
  companion: CompanionId,
  branchIndex: number,
  tierIndex: number,
): boolean {
  const branch = alloc[companion]?.[branchIndex];
  if (!branch || (branch[tierIndex] ?? 0) <= 0) return false;
  // 찍혀 있는 상위 칸마다, 그 아래 칸 점수 합이 문턱 이상으로 남아야 함
  for (let k = 1; k < SKILL_TREE_GATES.length; k++) {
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

export function isCompanionTreeUnlocked(
  companion: CompanionId,
  joinedCompanions: readonly CompanionId[],
): boolean {
  const tree = SKILL_TREES[companion];
  if (!tree.branches) return false;
  if (joinedCompanions.length === 0) {
    // 첫 진입(합류 전)에도 로그 트리는 체험해 볼 수 있게 기본 개방
    return companion === 'log';
  }
  return joinedCompanions.includes(companion);
}

/** 화면 배열 상태 -> SaveData.skills.tree 직렬화 (양수 랭크·패시브만 기록) */
export function serializeSkillTree(alloc: SkillTreeAllocations): SavedSkillTree {
  const result: SavedSkillTree = {};
  for (const companionId of COMPANION_TREE_ORDER) {
    const branches = SKILL_TREES[companionId].branches;
    if (!branches) continue;
    const compMap: Record<string, number> = {};
    for (let bIdx = 0; bIdx < branches.length; bIdx++) {
      const nodes = branches[bIdx]!;
      for (let tIdx = 0; tIdx < nodes.length; tIdx++) {
        const node = nodes[tIdx]!;
        if (isSkillNodeWip(node)) continue;
        const rawRank = alloc[companionId]?.[bIdx]?.[tIdx] ?? 0;
        const rank = Math.max(0, Math.min(node.maxRank, Math.floor(rawRank)));
        if (rank > 0) {
          compMap[node.id] = rank;
        }
      }
    }
    if (Object.keys(compMap).length > 0) {
      result[companionId] = compMap;
    }
  }
  return result;
}

export interface DeserializeSkillTreeResult {
  allocations: SkillTreeAllocations;
  /** 데이터 꼬임(준비 중 칸 포함, 문턱 위반, 총 AP 초과)으로 자동 보정되었는지 여부 */
  trimmed: boolean;
}

/**
 * SaveData.skills.tree -> 화면 배열 상태 역직렬화.
 * - 준비 중(강화·핵심) 칸 및 알 수 없는 ID는 무시.
 * - 문턱 조건이 깨진 상위 칸을 정리.
 * - 쓴 AP가 totalAp보다 크면(남은 AP 음수) 뒤쪽 티어(4 -> 0)·뒤쪽 동료·뒤쪽 가지부터 깎아 맞춘다.
 */
export function deserializeSkillTree(
  rawTree: SavedSkillTree | undefined | null,
  totalAp: number,
): DeserializeSkillTreeResult {
  const alloc = createEmptyAllocations();
  const safeTotalAp = Math.max(0, Math.floor(Number.isFinite(totalAp) ? totalAp : 0));
  let trimmed = false;

  if (rawTree && typeof rawTree === 'object') {
    for (const companionId of COMPANION_TREE_ORDER) {
      const branches = SKILL_TREES[companionId].branches;
      const rawComp = rawTree[companionId];
      if (!branches || !rawComp || typeof rawComp !== 'object') continue;
      for (let bIdx = 0; bIdx < branches.length; bIdx++) {
        const nodes = branches[bIdx]!;
        for (let tIdx = 0; tIdx < nodes.length; tIdx++) {
          const node = nodes[tIdx]!;
          const rawVal = rawComp[node.id];
          if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal <= 0) continue;
          if (isSkillNodeWip(node)) {
            trimmed = true;
            continue;
          }
          const clamped = Math.max(0, Math.min(node.maxRank, Math.floor(rawVal)));
          if (clamped !== rawVal) {
            trimmed = true;
          }
          alloc[companionId][bIdx]![tIdx] = clamped;
        }
      }
    }
  }

  // 1) 문턱 위반 보정: 위 티어부터 확인해 하위 점수가 모자라면 상위 칸을 비운다
  for (const companionId of COMPANION_TREE_ORDER) {
    const branches = SKILL_TREES[companionId].branches;
    if (!branches) continue;
    for (let bIdx = 0; bIdx < branches.length; bIdx++) {
      const branch = alloc[companionId][bIdx]!;
      for (let tIdx = SKILL_TREE_GATES.length - 1; tIdx >= 1; tIdx--) {
        if ((branch[tIdx] ?? 0) <= 0) continue;
        let below = 0;
        for (let j = 0; j < tIdx; j++) {
          below += branch[j] ?? 0;
        }
        if (below < SKILL_TREE_GATES[tIdx]!) {
          branch[tIdx] = 0;
          trimmed = true;
        }
      }
    }
  }

  // 2) 남은 AP가 음수(spent > totalAp)면 뒤쪽 칸(높은 티어 -> 뒤쪽 동료 -> 뒤쪽 가지)부터 1씩 깎는다
  let excess = getTotalSpentAp(alloc) - safeTotalAp;
  if (excess > 0) {
    trimmed = true;
    for (let tIdx = SKILL_TREE_GATES.length - 1; tIdx >= 0 && excess > 0; tIdx--) {
      for (let cIdx = COMPANION_TREE_ORDER.length - 1; cIdx >= 0 && excess > 0; cIdx--) {
        const companionId = COMPANION_TREE_ORDER[cIdx]!;
        const branches = SKILL_TREES[companionId].branches;
        if (!branches) continue;
        for (let bIdx = branches.length - 1; bIdx >= 0 && excess > 0; bIdx--) {
          const branch = alloc[companionId][bIdx]!;
          while ((branch[tIdx] ?? 0) > 0 && excess > 0 && canRemoveSkillPoint(alloc, companionId, bIdx, tIdx)) {
            branch[tIdx] = (branch[tIdx] ?? 0) - 1;
            excess -= 1;
          }
        }
      }
    }
    // 만일 문턱 제약으로 아직 남았다면 뒤쪽 티어부터 강제 정리
    for (let tIdx = SKILL_TREE_GATES.length - 1; tIdx >= 0 && excess > 0; tIdx--) {
      for (let cIdx = COMPANION_TREE_ORDER.length - 1; cIdx >= 0 && excess > 0; cIdx--) {
        const companionId = COMPANION_TREE_ORDER[cIdx]!;
        const branches = SKILL_TREES[companionId].branches;
        if (!branches) continue;
        for (let bIdx = branches.length - 1; bIdx >= 0 && excess > 0; bIdx--) {
          const branch = alloc[companionId][bIdx]!;
          while ((branch[tIdx] ?? 0) > 0 && excess > 0) {
            branch[tIdx] = (branch[tIdx] ?? 0) - 1;
            excess -= 1;
          }
        }
      }
    }
  }

  return { allocations: alloc, trimmed };
}

/** 전투 진입 시 현재 파티 동료의 스킬트리 값만 추려서 전달한다. */
export function filterPartySkillTree(
  rawTree: SavedSkillTree | undefined | null,
  companions: readonly CompanionId[],
): SavedSkillTree {
  if (!rawTree || typeof rawTree !== 'object') return {};
  const result: SavedSkillTree = {};
  for (const id of companions) {
    const compMap = rawTree[id];
    if (!compMap || typeof compMap !== 'object') continue;
    const clean: Record<string, number> = {};
    for (const [nodeId, rank] of Object.entries(compMap)) {
      if (typeof rank === 'number' && Number.isFinite(rank) && rank > 0) {
        clean[nodeId] = Math.floor(rank);
      }
    }
    if (Object.keys(clean).length > 0) {
      result[id] = clean;
    }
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
