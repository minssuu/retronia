import { getStageById, isStageUnlocked, TEST_OPEN_STAGES, type StageDefinition } from './stages';

export interface StageMapBaseNode {
  id: string;
  title: string;
  x: number;
  y: number;
}

export interface StageMapNodeSpec {
  stageId: string;
  x: number;
  y: number;
  shortLabel?: string;
  title?: string;
  background?: string;
}

export interface StageMapPathSpec {
  from: string;
  to: string;
  via: [number, number][];
}

export interface StageMapDefinition {
  version: string;
  spec: string;
  zoneId: string;
  chapter: number;
  title: string;
  requiresClearedStage: string | null;
  lockedToast: string | null;
  image: string;
  imageSize: [number, number];
  base: StageMapBaseNode | null;
  nodes: StageMapNodeSpec[];
  paths: StageMapPathSpec[];
}

export type StageNodeVisualState = 'locked' | 'open' | 'cleared';
export type StagePathVisualState = 'locked' | 'active' | 'cleared';

export interface ResolvedStageMapNode {
  stageId: string;
  x: number;
  y: number;
  stage: StageDefinition | null;
  playable: boolean;
  shortLabel: string;
  title: string;
  background: string | null;
  state: StageNodeVisualState;
  isCurrent: boolean;
}

export interface ResolvedStageMapPath extends StageMapPathSpec {
  d: string;
  /** 기준 SVG 좌표계(1152×2048)로 정규화된 경로 d — 1512×2688 등 다른 해상도 맵에서도 선 두께·점선·흐름 속도를 동일하게 유지한다 */
  dNormalized: string;
  state: StagePathVisualState;
}

export interface ResolvedStageMap {
  map: StageMapDefinition;
  zoneUnlocked: boolean;
  lockedToast: string;
  nodes: ResolvedStageMapNode[];
  paths: ResolvedStageMapPath[];
  currentStageId: string | null;
  focusStageId: string;
  clearedCount: number;
  totalCount: number;
}

const DEFAULT_LOCKED_STAGE_TOAST = '이전 스테이지를 먼저 클리어해 주세요';

type RawStageMapJson = Partial<StageMapDefinition> & {
  image: string;
  imageSize: number[];
  nodes: StageMapNodeSpec[];
  paths: { from: string; to: string; via: number[][] }[];
};

const rawZoneModules = import.meta.glob<{ default: RawStageMapJson }>(
  '@data/maps/zone*_stage_map.json',
  { eager: true },
);

function deriveShortLabel(stageId: string): string {
  const match = /^stage_(\d+)_(\d+)$/.exec(stageId);
  if (match) return `${match[1]}-${match[2]}`;
  return stageId;
}

function normalizeZoneMap(filePath: string, raw: RawStageMapJson): StageMapDefinition {
  const fileMatch = /zone(\d+)_stage_map\.json$/i.exec(filePath);
  const parsedChapter = fileMatch ? Number(fileMatch[1]) : 1;
  const chapter = typeof raw.chapter === 'number' ? raw.chapter : parsedChapter;
  const zoneId = raw.zoneId ?? `zone_${chapter}`;
  const title = raw.title ?? `${chapter}구역`;

  return {
    version: raw.version ?? '0.1.0',
    spec: raw.spec ?? 'docs/03_ui/STAGE_MAP.md',
    zoneId,
    chapter,
    title,
    requiresClearedStage: raw.requiresClearedStage ?? null,
    lockedToast: raw.lockedToast ?? null,
    image: raw.image,
    imageSize: [raw.imageSize[0] ?? 1152, raw.imageSize[1] ?? 2048],
    base: raw.base ?? null,
    nodes: raw.nodes.map((node) => ({
      stageId: node.stageId,
      x: node.x,
      y: node.y,
      shortLabel: node.shortLabel,
      title: node.title,
      background: node.background,
    })),
    paths: raw.paths.map((segment) => ({
      from: segment.from,
      to: segment.to,
      via: segment.via.map((pt): [number, number] => [pt[0] ?? 0, pt[1] ?? 0]),
    })),
  };
}

const ALL_STAGE_MAPS: readonly StageMapDefinition[] = Object.entries(rawZoneModules)
  .map(([filePath, mod]) => normalizeZoneMap(filePath, mod.default))
  .sort((a, b) => a.chapter - b.chapter || a.zoneId.localeCompare(b.zoneId));

export const ZONE1_STAGE_MAP: StageMapDefinition =
  ALL_STAGE_MAPS.find((m) => m.zoneId === 'zone_1') ?? ALL_STAGE_MAPS[0]!;

export const ZONE2_STAGE_MAP: StageMapDefinition | null =
  ALL_STAGE_MAPS.find((m) => m.zoneId === 'zone_2') ?? null;

export const MAP_SVG_REF_SIZE: readonly [number, number] = [1152, 2048];

export function normalizeMapPoint(
  point: readonly [number, number],
  imageSize: readonly [number, number],
): [number, number] {
  const [imgW, imgH] = imageSize;
  const [refW, refH] = MAP_SVG_REF_SIZE;
  if (imgW === refW && imgH === refH) {
    return [point[0], point[1]];
  }
  const safeW = imgW > 0 ? imgW : refW;
  const safeH = imgH > 0 ? imgH : refH;
  return [
    Number(((point[0] * refW) / safeW).toFixed(1)),
    Number(((point[1] * refH) / safeH).toFixed(1)),
  ];
}

export const ZONE3_STAGE_MAP: StageMapDefinition | null =
  ALL_STAGE_MAPS.find((m) => m.zoneId === 'zone_3') ?? null;

export const ZONE4_STAGE_MAP: StageMapDefinition | null =
  ALL_STAGE_MAPS.find((m) => m.zoneId === 'zone_4') ?? null;

export function getAllStageMaps(): readonly StageMapDefinition[] {
  return ALL_STAGE_MAPS;
}

export function getStageMapByZoneId(zoneId: string): StageMapDefinition | null {
  return ALL_STAGE_MAPS.find((m) => m.zoneId === zoneId) ?? null;
}

export function isZoneUnlocked(
  mapData: StageMapDefinition,
  clearedStages: readonly string[],
): boolean {
  if (!mapData.requiresClearedStage) return true;
  if (mapData.nodes.some((n) => TEST_OPEN_STAGES.includes(n.stageId))) return true;
  return clearedStages.includes(mapData.requiresClearedStage);
}

/**
 * 현재 진행 중인 구역 ID를 반환합니다.
 * - 해금된 구역 중 아직 미클리어 노드가 남은 가장 앞 구역 (1-5 미클리어 시 1구역, 1-5 클리어 시 2구역)
 * - 모든 해금 구역을 클리어했으면 마지막 해금 구역
 */
export function getDefaultActiveZoneId(
  clearedStages: readonly string[],
  maps: readonly StageMapDefinition[] = ALL_STAGE_MAPS,
): string {
  const unlocked = maps.filter((m) => isZoneUnlocked(m, clearedStages));
  if (unlocked.length === 0) return maps[0]?.zoneId ?? 'zone_1';

  const clearedSet = new Set(clearedStages);
  const inProgress = unlocked.find((m) => m.nodes.some((n) => !clearedSet.has(n.stageId)));
  return (inProgress ?? unlocked[unlocked.length - 1])!.zoneId;
}

export function getStageMapImageUrl(
  imagePath = ZONE1_STAGE_MAP.image,
  baseUrl = import.meta.env.BASE_URL || '/',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const trimmed = imagePath.replace(/^\/+/, '');
  return `${normalizedBase}${trimmed}`;
}

/**
 * Catmull-Rom 스플라인을 SVG Cubic Bezier 경로로 변환해
 * 지도의 길(눈길·철골 다리)을 부드러운 곡선으로 이어 줍니다.
 */
export function buildSmoothSvgPath(points: readonly [number, number][]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]![0]} ${points[0]![1]}`;
  if (points.length === 2) {
    return `M ${points[0]![0]} ${points[0]![1]} L ${points[1]![0]} ${points[1]![1]}`;
  }

  const fmt = (n: number) => Number(n.toFixed(1));
  const parts: string[] = [`M ${fmt(points[0]![0])} ${fmt(points[0]![1])}`];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;

    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;

    parts.push(
      `C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2[0])} ${fmt(p2[1])}`,
    );
  }

  return parts.join(' ');
}

/**
 * 저장 데이터의 clearedStages(과거 stage_1_6/1_7 잔재 포함 가능)를 안전하게 반영해
 * 지도의 노드 상태·현재 진행 노드·경로 상태를 계산합니다.
 * 전투 데이터가 아직 없는 구역(예: 2구역)도 playable=false 프리뷰 노드로 정상 표시합니다.
 */
export function resolveStageMap(
  clearedStages: readonly string[],
  mapData: StageMapDefinition = ZONE1_STAGE_MAP,
): ResolvedStageMap {
  const zoneUnlocked = isZoneUnlocked(mapData, clearedStages);
  const validNodeIds = new Set(mapData.nodes.map((n) => n.stageId));
  const clearedSet = new Set(clearedStages.filter((id) => validNodeIds.has(id)));

  const rawNodes: ResolvedStageMapNode[] = mapData.nodes.map((nodeSpec, idx) => {
    const stage = getStageById(nodeSpec.stageId);
    const playable = stage !== null;
    const shortLabel = stage?.shortLabel ?? nodeSpec.shortLabel ?? deriveShortLabel(nodeSpec.stageId);
    const title = stage?.title ?? nodeSpec.title ?? shortLabel;
    const background = stage?.background ?? nodeSpec.background ?? null;

    let state: StageNodeVisualState = 'locked';
    if (zoneUnlocked) {
      if (clearedSet.has(nodeSpec.stageId)) {
        state = 'cleared';
      } else if (stage !== null) {
        state = isStageUnlocked(nodeSpec.stageId, clearedStages) ? 'open' : 'locked';
      } else {
        const prevNode = idx > 0 ? mapData.nodes[idx - 1] ?? null : null;
        state = prevNode === null || clearedSet.has(prevNode.stageId) ? 'open' : 'locked';
      }
    }

    return {
      ...nodeSpec,
      stage,
      playable,
      shortLabel,
      title,
      background,
      state,
      isCurrent: false,
    };
  });

  // 구역이 해금된 경우에만 현재 진행 노드(루시드 마커) 표시. 미구현(WIP) 노드가 끼어 있으면 실제 플레이 가능한 열린 노드를 우선한다.
  const firstOpen =
    rawNodes.find((n) => n.state === 'open' && n.playable) ??
    rawNodes.find((n) => n.state === 'open');
  const currentNode = zoneUnlocked ? (firstOpen ?? rawNodes[rawNodes.length - 1] ?? null) : null;
  const currentStageId = currentNode?.stageId ?? null;
  const focusStageId = currentStageId ?? rawNodes[0]?.stageId ?? 'stage_1_1';

  const nodes = rawNodes.map((n) => ({
    ...n,
    isCurrent: currentStageId !== null && n.stageId === currentStageId,
  }));

  const coordById = new Map<string, [number, number]>(
    nodes.map((n): [string, [number, number]] => [n.stageId, [n.x, n.y]]),
  );
  if (mapData.base) {
    coordById.set(mapData.base.id, [mapData.base.x, mapData.base.y]);
  }

  const nodeById = new Map(nodes.map((n) => [n.stageId, n]));
  const paths: ResolvedStageMapPath[] = mapData.paths.map((pathSpec) => {
    const start = coordById.get(pathSpec.from);
    const end = coordById.get(pathSpec.to);
    const allPts: [number, number][] = [];
    if (start) allPts.push(start);
    for (const pt of pathSpec.via) allPts.push(pt);
    if (end) allPts.push(end);

    let state: StagePathVisualState = 'locked';
    if (zoneUnlocked) {
      const fromNode = nodeById.get(pathSpec.from);
      const toNode = nodeById.get(pathSpec.to);
      if (mapData.base && pathSpec.from === mapData.base.id) {
        state = clearedSet.has(pathSpec.to) ? 'cleared' : 'active';
      } else if (clearedSet.has(pathSpec.from)) {
        state = clearedSet.has(pathSpec.to) ? 'cleared' : 'active';
      } else if (fromNode && !fromNode.playable && toNode && toNode.state !== 'locked') {
        state = clearedSet.has(pathSpec.to) ? 'cleared' : 'active';
      }
    }

    const normalizedPts = allPts.map((pt) => normalizeMapPoint(pt, mapData.imageSize));

    return {
      ...pathSpec,
      d: buildSmoothSvgPath(allPts),
      dNormalized: buildSmoothSvgPath(normalizedPts),
      state,
    };
  });

  return {
    map: mapData,
    zoneUnlocked,
    lockedToast: mapData.lockedToast ?? DEFAULT_LOCKED_STAGE_TOAST,
    nodes,
    paths,
    currentStageId,
    focusStageId,
    clearedCount: nodes.filter((n) => n.state === 'cleared').length,
    totalCount: nodes.length,
  };
}
