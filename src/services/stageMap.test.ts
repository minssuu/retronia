import { describe, expect, it } from 'vitest';
import {
  ZONE1_STAGE_MAP,
  ZONE2_STAGE_MAP,
  ZONE3_STAGE_MAP,
  ZONE4_STAGE_MAP,
  MAP_SVG_REF_SIZE,
  normalizeMapPoint,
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
    expect(maps.map((m) => m.zoneId)).toEqual(['zone_1', 'zone_2', 'zone_3', 'zone_4', 'zone_5']);
    expect(maps.map((m) => m.title)).toEqual([
      '1구역 · 로그의 영지',
      '2구역 · 크랙의 구역',
      '3구역 · 캐시의 아카이브',
      '4구역 · 1UP 랜드',
      '5구역 · 백도어',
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

    const allZone1 = ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6'];
    expect(isZoneUnlocked(ZONE2_STAGE_MAP!, allZone1)).toBe(true);
    expect(getDefaultActiveZoneId(allZone1)).toBe('zone_2');
  });

  it('resolves Zone 1 initial entry with Intro open, castle merged into 1-5 (base null), no castle->Intro path, and 0/6 progress', () => {
    const resolved = resolveStageMap([], ZONE1_STAGE_MAP);
    expect(resolved.zoneUnlocked).toBe(true);
    expect(resolved.map.base).toBeNull();
    expect(resolved.clearedCount).toBe(0);
    expect(resolved.totalCount).toBe(6);
    expect(resolved.currentStageId).toBe('stage_1_1');
    expect(resolved.focusStageId).toBe('stage_1_1');

    const byId = new Map(resolved.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_1_1')?.shortLabel).toBe('Intro');
    expect(byId.get('stage_1_1')?.title).toBe('Intro 무너지는 외벽');
    expect(byId.get('stage_1_1')?.state).toBe('open');
    expect(byId.get('stage_1_1')?.playable).toBe(true);
    expect(byId.get('stage_1_1')?.isCurrent).toBe(true);
    expect(byId.get('stage_1_2')?.state).toBe('locked');
    expect(byId.get('stage_1_5')?.state).toBe('locked');
    expect(byId.get('stage_1_6')?.x).toBe(736);
    expect(byId.get('stage_1_6')?.y).toBe(1843);
    expect(byId.get('stage_1_6')?.state).toBe('locked');

    expect(resolved.paths.map((p) => `${p.from}->${p.to}:${p.state}`)).toEqual([
      'stage_1_1->stage_1_2:locked',
      'stage_1_2->stage_1_3:locked',
      'stage_1_3->stage_1_4:locked',
      'stage_1_4->stage_1_5:locked',
    ]);
  });

  it('tracks Zone 1 progression when 1-1 and 1-2 are cleared, and opens 1-5 castle after 1-4 clear', () => {
    const resolved = resolveStageMap(['stage_1_1', 'stage_1_2'], ZONE1_STAGE_MAP);
    expect(resolved.clearedCount).toBe(2);
    expect(resolved.totalCount).toBe(6);
    expect(resolved.currentStageId).toBe('stage_1_3');

    const byId = new Map(resolved.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_1_1')?.state).toBe('cleared');
    expect(byId.get('stage_1_2')?.state).toBe('cleared');
    expect(byId.get('stage_1_3')?.state).toBe('open');
    expect(byId.get('stage_1_3')?.isCurrent).toBe(true);
    expect(byId.get('stage_1_4')?.state).toBe('locked');

    expect(resolved.paths.map((p) => `${p.from}->${p.to}:${p.state}`)).toEqual([
      'stage_1_1->stage_1_2:cleared',
      'stage_1_2->stage_1_3:active',
      'stage_1_3->stage_1_4:locked',
      'stage_1_4->stage_1_5:locked',
    ]);

    const after14 = resolveStageMap(
      ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5'],
      ZONE1_STAGE_MAP,
    );
    expect(after14.currentStageId).toBe('stage_1_6');
    // 1-4 → 1-5(로그의 성) 사이에는 연결선을 그리지 않는다(인선 2026-12-18).
    expect(after14.paths.some((p) => p.to === 'stage_1_6')).toBe(false);
    expect(after14.nodes.find((n) => n.stageId === 'stage_1_6')?.state).toBe('open');
  });

  it('resolves Zone 2 locked before 1-5 clear and opens playable 2-1 node after 1-5 clear (2-2~2-5 sequential)', () => {
    const locked = resolveStageMap(['stage_1_1', 'stage_1_2'], ZONE2_STAGE_MAP!);
    expect(locked.zoneUnlocked).toBe(false);
    expect(locked.lockedToast).toBe('1구역을 먼저 클리어해 주세요');
    expect(locked.currentStageId).toBeNull();
    expect(locked.focusStageId).toBe('stage_2_1');
    expect(locked.nodes.every((n) => n.state === 'locked' && !n.isCurrent)).toBe(true);
    expect(locked.paths.every((p) => p.state === 'locked')).toBe(true);

    const unlocked = resolveStageMap(
      ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6'],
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
    expect(byId.get('stage_2_2')?.playable).toBe(true);
    expect(byId.get('stage_2_5')?.state).toBe('locked');
    expect(byId.get('stage_2_5')?.playable).toBe(true);
  });

  it('resolves Zone 3 locked before 2-5 clear, unlocks 3-1~3-3 and 3-5 boss after 3-3 while keeping 3-4 as WIP', () => {
    expect(getStageMapByZoneId('zone_3')).toBe(ZONE3_STAGE_MAP);
    expect(ZONE3_STAGE_MAP?.base).toBeNull();
    expect(ZONE3_STAGE_MAP?.nodes.map((n) => [n.stageId, n.title, n.background])).toEqual([
      ['stage_3_1', '3-1 중앙 열람홀', 'cache_archive_hall'],
      ['stage_3_2', '3-2 서가 회랑', 'cache_stacks'],
      ['stage_3_3', '3-3 필사·스캔실', 'cache_scriptorium'],
      ['stage_3_4', '3-4 관측 천문대', 'cache_observatory'],
      ['stage_3_5', '3-5 금서고', 'cache_vault'],
    ]);

    const upTo21 = ['stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6', 'stage_2_1'];
    const locked = resolveStageMap(upTo21, ZONE3_STAGE_MAP!);
    expect(locked.zoneUnlocked).toBe(false);
    expect(locked.lockedToast).toBe('2구역을 먼저 클리어해 주세요');
    expect(locked.currentStageId).toBeNull();
    expect(locked.focusStageId).toBe('stage_3_1');
    expect(locked.nodes.every((n) => n.state === 'locked' && !n.isCurrent)).toBe(true);
    expect(locked.paths.every((p) => p.state === 'locked')).toBe(true);

    const clearedZone2 = [...upTo21, 'stage_2_2', 'stage_2_3', 'stage_2_4', 'stage_2_5'];
    expect(getDefaultActiveZoneId(clearedZone2)).toBe('zone_3');
    const unlocked = resolveStageMap(clearedZone2, ZONE3_STAGE_MAP!);
    expect(unlocked.zoneUnlocked).toBe(true);
    expect(unlocked.currentStageId).toBe('stage_3_1');
    expect(unlocked.focusStageId).toBe('stage_3_1');

    const byId = new Map(unlocked.nodes.map((n) => [n.stageId, n]));
    expect(byId.get('stage_3_1')?.state).toBe('open');
    expect(byId.get('stage_3_1')?.playable).toBe(true);
    expect(byId.get('stage_3_2')?.state).toBe('locked');
    expect(byId.get('stage_3_2')?.playable).toBe(true);
    expect(byId.get('stage_3_3')?.state).toBe('locked');
    expect(byId.get('stage_3_3')?.playable).toBe(true);
    expect(byId.get('stage_3_4')?.state).toBe('locked');
    expect(byId.get('stage_3_4')?.playable).toBe(false);
    expect(byId.get('stage_3_5')?.state).toBe('locked');
    expect(byId.get('stage_3_5')?.playable).toBe(true);

    // 3-1~3-3 클리어 시 3-4는 준비 중(playable=false)으로 유지되고, 플레이 가능한 3-5 금서고가 해금되어 현재 노드가 된다
    const after33 = resolveStageMap(
      [...clearedZone2, 'stage_3_1', 'stage_3_2', 'stage_3_3'],
      ZONE3_STAGE_MAP!,
    );
    expect(after33.clearedCount).toBe(3);
    expect(after33.currentStageId).toBe('stage_3_5');
    const afterById = new Map(after33.nodes.map((n) => [n.stageId, n]));
    expect(afterById.get('stage_3_4')?.state).toBe('open');
    expect(afterById.get('stage_3_4')?.playable).toBe(false);
    expect(afterById.get('stage_3_5')?.state).toBe('open');
    expect(afterById.get('stage_3_5')?.playable).toBe(true);
    expect(after33.paths.map((p) => `${p.from}->${p.to}:${p.state}`)).toEqual([
      'stage_3_1->stage_3_2:cleared',
      'stage_3_2->stage_3_3:cleared',
      'stage_3_3->stage_3_4:active',
      'stage_3_4->stage_3_5:active',
    ]);
  });

  it('treats stage_1_6 as 1-5 잠든 기사의 성 and ignores unknown legacy stage_1_7', () => {
    const resolved = resolveStageMap([
      'stage_1_1',
      'stage_1_2',
      'stage_1_3',
      'stage_1_4',
      'stage_1_5',
      'stage_1_6',
      'stage_1_7',
    ]);
    expect(resolved.clearedCount).toBe(6);
    expect(resolved.totalCount).toBe(6);
    expect(resolved.currentStageId).toBe('stage_1_6');
    expect(resolved.paths.every((p) => p.state === 'cleared')).toBe(true);

    const legacyOnly = resolveStageMap(['stage_1_7']);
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
    expect(getStageMapImageUrl(ZONE3_STAGE_MAP!.image, '/retronia/')).toBe(
      '/retronia/assets/ui/map/zone3_map.png',
    );
    expect(getStageMapImageUrl(ZONE4_STAGE_MAP!.image, '/retronia/')).toBe(
      '/retronia/assets/ui/map/zone4_map.png',
    );
  });

  it('resolves Zone 4 (1512x2688) locked before 3-5, playable 4-1 after 3-5, and normalizes SVG path coordinates to 1152x2048', () => {
    expect(getStageMapByZoneId('zone_4')).toBe(ZONE4_STAGE_MAP);
    expect(ZONE4_STAGE_MAP?.imageSize).toEqual([1512, 2688]);
    expect(ZONE4_STAGE_MAP?.base).toBeNull();
    expect(ZONE4_STAGE_MAP?.nodes.map((n) => [n.stageId, n.title, n.background])).toEqual([
      ['stage_4_1', '4-1 1UP 오락실', 'tilt_arcade'],
      ['stage_4_2', '4-2 코인 드롭 랜드', 'tilt_coinland'],
      ['stage_4_3', '4-3 픽셀 미로 파크', 'tilt_maze'],
      ['stage_4_4', '4-4 구름 점프 타워', 'tilt_tower'],
      ['stage_4_5', '4-5 GAME OVER', 'tilt_gameover'],
    ]);

    expect(normalizeMapPoint([1512, 2688], [1512, 2688])).toEqual([...MAP_SVG_REF_SIZE]);
    expect(normalizeMapPoint([756, 1344], [1512, 2688])).toEqual([576, 1024]);

    const locked = resolveStageMap(['stage_3_1', 'stage_3_2', 'stage_3_3'], ZONE4_STAGE_MAP!);
    expect(locked.zoneUnlocked).toBe(false);
    expect(locked.lockedToast).toBe('3구역을 먼저 클리어해 주세요');
    expect(locked.focusStageId).toBe('stage_4_1');
    expect(locked.nodes.every((n) => n.state === 'locked')).toBe(true);
    expect(locked.paths[0]?.dNormalized).not.toBe(locked.paths[0]?.d);

    // 전투가 생긴 뒤로는 실제 해금 규칙(앞 스테이지 클리어)을 따른다: 1~3구역을 모두 깬 저장 기준
    const clearedZone123 = [
      'stage_1_1', 'stage_1_2', 'stage_1_3', 'stage_1_4', 'stage_1_5', 'stage_1_6',
      'stage_2_1', 'stage_2_2', 'stage_2_3', 'stage_2_4', 'stage_2_5',
      'stage_3_1', 'stage_3_2', 'stage_3_3', 'stage_3_5',
    ];
    const unlocked = resolveStageMap(clearedZone123, ZONE4_STAGE_MAP!);
    expect(unlocked.zoneUnlocked).toBe(true);
    expect(unlocked.currentStageId).toBe('stage_4_1');
    expect(unlocked.focusStageId).toBe('stage_4_1');
    expect(unlocked.nodes[0]?.state).toBe('open');
    expect(unlocked.nodes[0]?.playable).toBe(true);
    expect(unlocked.nodes[1]?.state).toBe('locked');
  });
});
