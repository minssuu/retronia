import { Fragment, type CSSProperties, type RefObject } from 'react';
import { isZoneUnlocked, type StageMapDefinition } from '@/services';
import { MapAmbientLayer } from './MapAmbientLayer';
import { toClipPath, WORLD_MAP_TITLE, WORLD_ZONE_SPOTS } from './worldMap';

export interface WorldMapLayerProps {
  imageUrl: string;
  imgRef: RefObject<HTMLImageElement | null>;
  zones: readonly StageMapDefinition[];
  clearedStages: readonly string[];
  /** 지금 진행 중인 구역 — 이름표 위에 루시드 표시 */
  currentZoneId: string;
  lucidImageUrl: string;
  /** 들어가는 중인 구역 — 그쪽으로 천천히 다가간다 */
  enteringZoneId: string | null;
  onImageReady: (img: HTMLImageElement) => void;
  onImageError: () => void;
  onPick: (zone: StageMapDefinition) => void;
}

export function WorldMapLayer({
  imageUrl,
  imgRef,
  zones,
  clearedStages,
  currentZoneId,
  lucidImageUrl,
  enteringZoneId,
  onImageReady,
  onImageError,
  onPick,
}: WorldMapLayerProps) {
  const entering = WORLD_ZONE_SPOTS.find((s) => s.zoneId === enteringZoneId);
  const spots = WORLD_ZONE_SPOTS.flatMap((spot) => {
    const zone = zones.find((z) => z.zoneId === spot.zoneId);
    if (!zone) return [];
    const unlocked = isZoneUnlocked(zone, clearedStages);
    const cleared = zone.nodes.filter((n) => clearedStages.includes(n.stageId)).length;
    const total = zone.nodes.length;
    const state = !unlocked ? 'locked' : cleared >= total ? 'cleared' : 'open';
    // "1구역 · 로그의 영지" → "로그의 영지"
    const name = zone.title.slice(zone.title.indexOf('·') + 1).trim();
    return [{ spot, zone, state, name, count: `${cleared}/${total}` }];
  });

  return (
    <div
      className={`rt-world-map${entering ? ' rt-world-map--entering' : ''}`}
      style={entering && { transformOrigin: `${entering.glow[0]}% ${entering.glow[1]}%` }}
      data-testid="world-map"
    >
      <img
        ref={imgRef}
        src={imageUrl}
        alt={`${WORLD_MAP_TITLE} 월드맵`}
        className="rt-field__map-img"
        draggable={false}
        onLoad={(e) => onImageReady(e.currentTarget)}
        onError={onImageError}
      />
      <MapAmbientLayer zoneId="world" />
      <div className="rt-world-map__core" aria-hidden="true" />
      <div className="rt-field__holo-grid" aria-hidden="true" />
      <div className="rt-field__scanline" aria-hidden="true" />

      {spots.map(({ spot, zone, state, count }) => (
        <Fragment key={zone.zoneId}>
          <button
            type="button"
            className="rt-world-map__area"
            style={{ clipPath: toClipPath(spot.area) }}
            aria-label={`${zone.title} (${state === 'locked' ? '잠김' : count})`}
            data-testid={`world-zone-${zone.zoneId}`}
            data-zone-state={state}
            data-sfx="none"
            onClick={() => onPick(zone)}
          />
          {/* 빛은 누르는 자리 모양에 잘리지 않게 따로 둔다 */}
          <span
            className="rt-world-map__glow"
            style={
              {
                left: `${spot.glow[0]}%`,
                top: `${spot.glow[1]}%`,
                '--glow-rgb': spot.tint,
              } as CSSProperties
            }
            aria-hidden="true"
          />
        </Fragment>
      ))}

      {spots.map(({ spot, zone, state, name, count }) => (
        <div
          key={zone.zoneId}
          className={`rt-world-map__tag rt-world-map__tag--${state}`}
          style={{ left: `${spot.label[0]}%`, top: `${spot.label[1]}%` }}
          aria-hidden="true"
        >
          {zone.zoneId === currentZoneId && state !== 'locked' && (
            <div className="rt-field__lucid-marker" data-testid="world-lucid-marker">
              <div className="rt-step rt-holo rt-field__lucid-frame">
                <div className="rt-step rt-field__lucid-inner">
                  <img src={lucidImageUrl} alt="" className="rt-field__lucid-img" />
                </div>
              </div>
              <span className="rt-field__lucid-pointer" />
            </div>
          )}
          <span className="rt-step rt-world-map__plate">
            <strong>{name}</strong>
            <span className="rt-arcade">{state === 'locked' ? 'LOCK' : count}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
