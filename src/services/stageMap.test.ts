import { describe, expect, it } from 'vitest';
import {
  ZONE1_STAGE_MAP,
  buildSmoothSvgPath,
  getStageMapImageUrl,
  resolveStageMap,
} from './stageMap';

describe('stageMap service', () => {
  it('resolves initial entry with only 1-1 open, castle base at bottom, and 0/5 progress', () => {
    const resolved = resolveStageMap([]);
    expect(resolved.map.base.id).toBe('castle');
    expect(resolved.clearedCount).toBe(0);
    expect(resolved.totalCount).toBe(5);
    expect(resolved.currentStageId).toBe('stage_1_1');

    const byId = new Map(resolved.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_1_1')?.state).toBe('open');
    expect(byId.get('stage_1_1')?.isCurrent).toBe(true);
    expect(byId.get('stage_1_2')?.state).toBe('locked');
    expect(byId.get('stage_1_5')?.state).toBe('locked');

    expect(resolved.paths.map((p) => `${p.from}->${p.to}:${p.state}`)).toEqual([
      'castle->stage_1_1:active',
      'stage_1_1->stage_1_2:locked',
      'stage_1_2->stage_1_3:locked',
      'stage_1_3->stage_1_4:locked',
      'stage_1_4->stage_1_5:locked',
    ]);
  });

  it('tracks progression when 1-1 and 1-2 are cleared', () => {
    const resolved = resolveStageMap(['stage_1_1', 'stage_1_2']);
    expect(resolved.clearedCount).toBe(2);
    expect(resolved.totalCount).toBe(5);
    expect(resolved.currentStageId).toBe('stage_1_3');

    const byId = new Map(resolved.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_1_1')?.state).toBe('cleared');
    expect(byId.get('stage_1_2')?.state).toBe('cleared');
    expect(byId.get('stage_1_3')?.state).toBe('open');
    expect(byId.get('stage_1_3')?.isCurrent).toBe(true);
    expect(byId.get('stage_1_4')?.state).toBe('locked');

    expect(resolved.paths.map((p) => `${p.from}->${p.to}:${p.state}`)).toEqual([
      'castle->stage_1_1:cleared',
      'stage_1_1->stage_1_2:cleared',
      'stage_1_2->stage_1_3:active',
      'stage_1_3->stage_1_4:locked',
      'stage_1_4->stage_1_5:locked',
    ]);
  });

  it('safely ignores legacy stage_1_6 and stage_1_7 ids in clearedStages', () => {
    const resolved = resolveStageMap([
      'stage_1_1',
      'stage_1_2',
      'stage_1_3',
      'stage_1_4',
      'stage_1_5',
      'stage_1_6',
      'stage_1_7',
    ]);
    expect(resolved.clearedCount).toBe(5);
    expect(resolved.totalCount).toBe(5);
    expect(resolved.currentStageId).toBe('stage_1_5');
    expect(resolved.paths.every((p) => p.state === 'cleared')).toBe(true);

    // Partial legacy save with only stage_1_6 / stage_1_7 does not corrupt count or unlock 1-2
    const legacyOnly = resolveStageMap(['stage_1_6', 'stage_1_7']);
    expect(legacyOnly.clearedCount).toBe(0);
    expect(legacyOnly.currentStageId).toBe('stage_1_1');
  });

  it('builds smooth SVG curves and base-aware map image URLs', () => {
    expect(buildSmoothSvgPath([])).toBe('');
    expect(buildSmoothSvgPath([[10, 20]])).toBe('M 10 20');
    expect(
      buildSmoothSvgPath([
        [0, 0],
        [100, 100],
      ]),
    ).toBe('M 0 0 L 100 100');

    const curve = buildSmoothSvgPath([
      [564, 1658],
      [485, 1460],
      [420, 1280],
    ]);
    expect(curve.startsWith('M 564 1658 C ')).toBe(true);
    expect(getStageMapImageUrl(ZONE1_STAGE_MAP.image, '/')).toBe('/assets/ui/map/zone1_map.png');
    expect(getStageMapImageUrl(ZONE1_STAGE_MAP.image, '/retronia/')).toBe(
      '/retronia/assets/ui/map/zone1_map.png',
    );
  });
});
