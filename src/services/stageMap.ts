import zone1StageMapJson from '@data/maps/zone1_stage_map.json';
import { getStageById, isStageUnlocked, type StageDefinition } from './stages';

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
}

export interface StageMapPathSpec {
  from: string;
  to: string;
  via: [number, number][];
}

export interface StageMapDefinition {
  version: string;
  spec: string;
  image: string;
  imageSize: [number, number];
  base: StageMapBaseNode;
  nodes: StageMapNodeSpec[];
  paths: StageMapPathSpec[];
}

export type StageNodeVisualState = 'locked' | 'open' | 'cleared';
export type StagePathVisualState = 'locked' | 'active' | 'cleared';

export interface ResolvedStageMapNode extends StageMapNodeSpec {
  stage: StageDefinition;
  state: StageNodeVisualState;
  isCurrent: boolean;
}

export interface ResolvedStageMapPath extends StageMapPathSpec {
  d: string;
  state: StagePathVisualState;
}

export interface ResolvedStageMap {
  map: StageMapDefinition;
  nodes: ResolvedStageMapNode[];
  paths: ResolvedStageMapPath[];
  currentStageId: string;
  clearedCount: number;
  totalCount: number;
}

export const ZONE1_STAGE_MAP = zone1StageMapJson as unknown as StageMapDefinition;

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
 * 지도의 희미한 눈길을 부드러운 곡선으로 이어 줍니다.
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
 */
export function resolveStageMap(
  clearedStages: readonly string[],
  mapData: StageMapDefinition = ZONE1_STAGE_MAP,
): ResolvedStageMap {
  const validNodeIds = new Set(mapData.nodes.map((n) => n.stageId));
  const clearedSet = new Set(clearedStages.filter((id) => validNodeIds.has(id)));

  const rawNodes = mapData.nodes
    .map((nodeSpec) => {
      const stage = getStageById(nodeSpec.stageId);
      if (!stage) return null;
      const state: StageNodeVisualState = clearedSet.has(nodeSpec.stageId)
        ? 'cleared'
        : isStageUnlocked(nodeSpec.stageId, clearedStages)
          ? 'open'
          : 'locked';
      return {
        ...nodeSpec,
        stage,
        state,
        isCurrent: false,
      };
    })
    .filter((node): node is ResolvedStageMapNode => node !== null);

  // 열림(미클리어) 중 가장 앞 노드를 현재 진행 노드로, 모두 클리어했으면 마지막 노드
  const firstOpen = rawNodes.find((n) => n.state === 'open');
  const currentNode = firstOpen ?? rawNodes[rawNodes.length - 1] ?? null;
  const currentStageId = currentNode?.stageId ?? 'stage_1_1';

  const nodes = rawNodes.map((n) => ({
    ...n,
    isCurrent: n.stageId === currentStageId,
  }));

  const coordById = new Map<string, [number, number]>([
    [mapData.base.id, [mapData.base.x, mapData.base.y]],
    ...nodes.map((n): [string, [number, number]] => [n.stageId, [n.x, n.y]]),
  ]);

  const paths: ResolvedStageMapPath[] = mapData.paths.map((pathSpec) => {
    const start = coordById.get(pathSpec.from);
    const end = coordById.get(pathSpec.to);
    const allPts: [number, number][] = [];
    if (start) allPts.push(start);
    for (const pt of pathSpec.via) allPts.push(pt);
    if (end) allPts.push(end);

    let state: StagePathVisualState = 'locked';
    if (pathSpec.from === mapData.base.id) {
      state = clearedSet.has(pathSpec.to) ? 'cleared' : 'active';
    } else if (clearedSet.has(pathSpec.from)) {
      state = clearedSet.has(pathSpec.to) ? 'cleared' : 'active';
    }

    return {
      ...pathSpec,
      d: buildSmoothSvgPath(allPts),
      state,
    };
  });

  return {
    map: mapData,
    nodes,
    paths,
    currentStageId,
    clearedCount: nodes.filter((n) => n.state === 'cleared').length,
    totalCount: nodes.length,
  };
}
