import { describe, expect, it } from 'vitest';
import {
  ZONE1_STAGE_MAP,
  ZONE2_STAGE_MAP,
  buildSmoothSvgPath,
  getAllStageMaps,
  getDefaultActiveZoneId,
  getStageMapByZoneId,
  getStageMapImageUrl,
  isZoneUnlocked,
  resolveStageMap,
} from './stageMap';

describe('stageMap service', () => {
  it('auto-discovers zone maps from JSON files in chapter order', () => {
    const maps = getAllStageMaps();
    expect(maps.map((m) => m.zoneId)).toEqual(['zone_1', 'zone_2', 'zone_3']);
    expect(maps.map((m) => m.title)).toEqual([
      '1구역 · 로그의 영지',
      '2구역 · 크랙의 구역',
      '3구역 · 캐시의 아카이브',
    ]);
    expect(getStageMapByZoneId('zone_1')).toBe(ZONE1_STAGE_MAP);
    expect(getStageMapByZoneId('zone_2')).toBe(ZONE2_STAGE_MAP);
    expect(ZONE2_STAGE_MAP?.base).toBeNull();
    expect(ZONE2_STAGE_MAP?.nodes.map((n) => [n.stageId, n.title, n.background])).toEqual([
      ['stage_2_1', '2-1 크랙의 아지트', 'crack_hideout'],
      ['stage_2_2', '2-2 고가 철골 다리', 'crack_skyway'],
      ['stage_2_3', '2-3 뒷골목', 'crack_back_alley'],
      ['stage_2_4', '2-4 네온 광장', 'crack_neon_plaza'],
      ['stage_2_5', '2-5 서버 코어', 'crack_server_core'],
    ]);
  });

  it('selects default active zone based on progression (zone_1 until 1-5 cleared, then zone_2)', () => {
    expect(getDefaultActiveZoneId([])).toBe('zone_1');
    expect(getDefaultActiveZoneId(['stage_1_1', 'stage_1_2'])).toBe('zone_1');
    expect(isZoneUnlocked(ZONE2_STAGE_MAP!, ['stage_1_1', 'stage_1_4'])).toBe(false);

    const allZone1 = ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5'];
    expect(isZoneUnlocked(ZONE2_STAGE_MAP!, allZone1)).toBe(true);
    expect(getDefaultActiveZoneId(allZone1)).toBe('zone_2');
  });

  it('resolves Zone 1 initial entry with only 1-1 open, castle base at bottom, and 0/5 progress', () => {
    const resolved = resolveStageMap([], ZONE1_STAGE_MAP);
    expect(resolved.zoneUnlocked).toBe(true);
    expect(resolved.map.base?.id).toBe('castle');
    expect(resolved.clearedCount).toBe(0);
    expect(resolved.totalCount).toBe(5);
    expect(resolved.currentStageId).toBe('stage_1_1');
    expect(resolved.focusStageId).toBe('stage_1_1');

    const byId = new Map(resolved.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_1_1')?.state).toBe('open');
    expect(byId.get('stage_1_1')?.playable).toBe(true);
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

  it('tracks Zone 1 progression when 1-1 and 1-2 are cleared', () => {
    const resolved = resolveStageMap(['stage_1_1', 'stage_1_2'], ZONE1_STAGE_MAP);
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

  it('resolves Zone 2 locked before 1-5 clear and opens playable 2-1 node after 1-5 clear (2-2~2-5 WIP)', () => {
    const locked = resolveStageMap(['stage_1_1', 'stage_1_2'], ZONE2_STAGE_MAP!);
    expect(locked.zoneUnlocked).toBe(false);
    expect(locked.lockedToast).toBe('1구역을 먼저 클리어해 주세요');
    expect(locked.currentStageId).toBeNull();
    expect(locked.focusStageId).toBe('stage_2_1');
    expect(locked.nodes.every((n) => n.state === 'locked' && !n.isCurrent)).toBe(true);
    expect(locked.paths.every((p) => p.state === 'locked')).toBe(true);

    const unlocked = resolveStageMap(
      ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5'],
      ZONE2_STAGE_MAP!,
    );
    expect(unlocked.zoneUnlocked).toBe(true);
    expect(unlocked.currentStageId).toBe('stage_2_1');
    expect(unlocked.focusStageId).toBe('stage_2_1');
    expect(unlocked.clearedCount).toBe(0);

    const byId = new Map(unlocked.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_2_1')?.state).toBe('open');
    expect(byId.get('stage_2_1')?.isCurrent).toBe(true);
    expect(byId.get('stage_2_1')?.playable).toBe(true);
    expect(byId.get('stage_2_1')?.background).toBe('crack_hideout');
    expect(byId.get('stage_2_2')?.state).toBe('locked');
    expect(byId.get('stage_2_2')?.playable).toBe(false);
    expect(byId.get('stage_2_5')?.state).toBe('locked');
    expect(byId.get('stage_2_5')?.playable).toBe(false);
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
    expect(getStageMapImageUrl(ZONE2_STAGE_MAP!.image, '/retronia/')).toBe(
      '/retronia/assets/ui/map/zone2_map.png',
    );
  });
});
