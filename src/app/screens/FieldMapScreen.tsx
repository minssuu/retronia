import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_APPEARANCE_ID,
  getAllStageMaps,
  getAppearanceStandingUrl,
  getDefaultActiveZoneId,
  getStageMapImageUrl,
  getStageThumbnailUrl,
  isZoneUnlocked,
  MAP_SVG_REF_SIZE,
  resolveStageMap,
  ZONE1_STAGE_MAP,
  type AuthSession,
  type ResolvedStageMapNode,
  type SaveData,
} from '@/services';
import { BottomSheet, Button, useToast } from '@/ui/components';
import { playUiSfx } from '../audio';
import type { RoutePath } from '../router';
import { getReducedMotionPreferred, useScreenReady } from '../transitions';
import { AppBottomNavigation } from './PlaceholderScreens';
import { MapAmbientLayer } from '../field/MapAmbientLayer';
import { WorldMapLayer } from '../field/WorldMapLayer';
import { WORLD_MAP_IMAGE, WORLD_MAP_SIZE, WORLD_MAP_TITLE } from '../field/worldMap';

export interface FieldMapScreenProps {
  /** 전투에서 돌아왔을 때 그 스테이지가 있는 구역을 먼저 보여 준다. 없으면 대륙 전체 지도부터. */
  returnStageId?: string | null;
  session: AuthSession | null;
  isGuest?: boolean;
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onSelectStage: (stageId: string) => void;
  /** 지금 보이는 지도. 대륙 전체 지도면 'world', 아니면 구역 id */
  onActiveZoneChange?: (zoneId: string) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
  /** 구역 전환 스캔 연출 (테스트에서는 끔) */
  animateZoneSwitch?: boolean;
}

interface ZoneFx {
  key: number;
  dir: 1 | -1;
  title: string;
  phase: 'out' | 'hold' | 'in';
}
const ZONE_FX_OUT_MS = 420;
const ZONE_FX_IN_MS = 480;
const ZONE_FX_MIN_HOLD_MS = 360;

function CastlePixelIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M2 4h3v3h2V4h6v3h2V4h3v14h-5v-5H7v5H2V4zm7 9v5h2v-5H9z"
        fill="currentColor"
      />
    </svg>
  );
}

function LockPixelIcon() {
  return (
    <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
      <path
        d="M5 7V5a3 3 0 0 1 6 0v2h2a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h2zm2 0h2V5a1 1 0 0 0-2 0v2zm0 4v3h2v-3H7z"
        fill="currentColor"
      />
    </svg>
  );
}

function CheckPixelIcon() {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">
      <path
        d="M2 7l4 4L16 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function FieldMapScreen({
  isGuest = false,
  saveData,
  onNavigate,
  onSelectStage,
  onActiveZoneChange,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  animateZoneSwitch = true,
  isDev,
  returnStageId = null,
}: FieldMapScreenProps) {
  const { showToast } = useToast();
  const { markReady } = useScreenReady();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const mapImgRef = useRef<HTMLImageElement | null>(null);
  const markedReadyUrlRef = useRef<string | null>(null);
  const lastCenteredZoneRef = useRef<string | null>(null);
  const hasUserPickedZoneRef = useRef(false);
  const hasSyncedSaveZoneRef = useRef(false);

  const zones = useMemo(() => getAllStageMaps(), []);
  const clearedStages = useMemo(() => saveData?.story.clearedStages ?? [], [saveData]);

  // 처음 열 때 한 번만 정한다 (나가는 연출 중에 값이 지워져도 화면이 바뀌지 않게)
  const [returnZoneId] = useState<string | null>(() =>
    returnStageId
      ? (zones.find((z) => z.nodes.some((n) => n.stageId === returnStageId))?.zoneId ?? null)
      : null,
  );
  const [view, setView] = useState<'world' | 'zone'>(returnZoneId ? 'zone' : 'world');
  const [enteringZoneId, setEnteringZoneId] = useState<string | null>(null);
  const [activeZoneId, setActiveZoneId] = useState<string>(
    () => returnZoneId ?? getDefaultActiveZoneId(clearedStages, zones),
  );

  // 비동기 saveData 로드 직후(사용자가 수동 전환하기 전) 진행 중인 구역으로 자동 맞춤
  useEffect(() => {
    if (!saveData || hasSyncedSaveZoneRef.current || hasUserPickedZoneRef.current || returnZoneId) return;
    hasSyncedSaveZoneRef.current = true;
    setActiveZoneId(getDefaultActiveZoneId(saveData.story.clearedStages, zones));
  }, [saveData, zones, returnZoneId]);
  const [zoneSheetOpen, setZoneSheetOpen] = useState(false);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [lucidHeadMissing, setLucidHeadMissing] = useState(false);

  const worldTotalCount = zones.reduce((sum, z) => sum + z.nodes.length, 0);
  const worldClearedCount = zones.reduce(
    (sum, z) => sum + z.nodes.filter((n) => clearedStages.includes(n.stageId)).length,
    0,
  );
  const activeZoneIndex = Math.max(
    0,
    zones.findIndex((z) => z.zoneId === activeZoneId),
  );
  const activeMap = zones[activeZoneIndex] ?? ZONE1_STAGE_MAP;

  const resolved = useMemo(
    () => resolveStageMap(clearedStages, activeMap),
    [clearedStages, activeMap],
  );

  useEffect(() => {
    onActiveZoneChange?.(view === 'world' ? 'world' : resolved.map.zoneId);
  }, [view, resolved.map.zoneId, onActiveZoneChange]);

  const [imgW, imgH] = resolved.map.imageSize;
  const mapImageUrl = getStageMapImageUrl(view === 'world' ? WORLD_MAP_IMAGE : resolved.map.image);
  // 옷장 삭제(2026-12-18): 루시드는 기본 외형 고정
  const lucidStandingUrl = getAppearanceStandingUrl(DEFAULT_APPEARANCE_ID);

  const notifyMapReady = useCallback(
    (imgEl: HTMLImageElement | null, url: string) => {
      if (markedReadyUrlRef.current === url) return;
      markedReadyUrlRef.current = url;
      if (imgEl && typeof imgEl.decode === 'function') {
        void imgEl
          .decode()
          .catch(() => {})
          .finally(() => {
            markReady();
          });
        return;
      }
      markReady();
    },
    [markReady],
  );

  useEffect(() => {
    const imgEl = mapImgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      notifyMapReady(imgEl, mapImageUrl);
    }
  }, [mapImageUrl, notifyMapReady]);

  const selectedNode: ResolvedStageMapNode | null = useMemo(
    () => resolved.nodes.find((n) => n.stageId === selectedStageId) ?? null,
    [resolved.nodes, selectedStageId],
  );

  // 진입 또는 구역 전환 시 포커스 노드(진행 중 노드 또는 2-1 시작 노드)가 화면 가운데에 오도록 정렬
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (view === 'world') {
      lastCenteredZoneRef.current = null;
      el.scrollTop = Math.round(Math.max(0, el.scrollHeight - el.clientHeight) / 2);
      return;
    }

    const focusNode = resolved.nodes.find((n) => n.stageId === resolved.focusStageId);
    if (!focusNode) return;

    const centerOnFocus = () => {
      const containerWidth = el.clientWidth || 390;
      const containerHeight = el.clientHeight || 844;
      const renderedMapHeight =
        canvasRef.current?.clientHeight || containerWidth * (imgH / imgW);
      const nodeCenterY = (focusNode.y / imgH) * renderedMapHeight;
      const maxScroll = Math.max(0, el.scrollHeight - containerHeight);
      const targetScroll = Math.max(0, Math.min(maxScroll, nodeCenterY - containerHeight * 0.5));
      el.scrollTop = Math.round(targetScroll);
    };

    if (lastCenteredZoneRef.current !== resolved.map.zoneId) {
      lastCenteredZoneRef.current = resolved.map.zoneId;
      centerOnFocus();
      const raf = window.requestAnimationFrame(centerOnFocus);
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [view, resolved.map.zoneId, resolved.focusStageId, resolved.nodes, imgW, imgH]);

  // 구역 전환 연출: 스캔선이 지도를 덮고(out) → 새 지도 로딩 대기(hold, 구역 이름 표시) → 스캔선이 걷히며 새 지도(in)
  const [zoneFx, setZoneFx] = useState<ZoneFx | null>(null);
  const zoneFxBusyRef = useRef(false);
  const zoneFxRunIdRef = useRef(0);
  const zoneFxTimersRef = useRef<number[]>([]);
  const clearZoneFxTimers = useCallback(() => {
    zoneFxTimersRef.current.forEach((id) => window.clearTimeout(id));
    zoneFxTimersRef.current = [];
  }, []);
  useEffect(
    () => () => {
      zoneFxRunIdRef.current += 1;
      clearZoneFxTimers();
      zoneFxBusyRef.current = false;
    },
    [clearZoneFxTimers],
  );

  /** 구역 지도 또는 대륙 전체 지도('world')로 이동 */
  const handleSelectZone = (zoneId: string) => {
    setSelectedStageId(null);
    setZoneSheetOpen(false);
    const toWorld = zoneId === 'world';
    const alreadyThere = toWorld ? view === 'world' : view === 'zone' && zoneId === activeZoneId;
    if (alreadyThere || zoneFxBusyRef.current) return;
    hasUserPickedZoneRef.current = true;
    const targetIndex = zones.findIndex((z) => z.zoneId === zoneId);
    const target = toWorld
      ? { image: WORLD_MAP_IMAGE, title: WORLD_MAP_TITLE }
      : zones[targetIndex];
    const showTarget = () => {
      if (!toWorld) setActiveZoneId(zoneId);
      setView(toWorld ? 'world' : 'zone');
      setEnteringZoneId(null);
    };
    if (!target || !animateZoneSwitch || getReducedMotionPreferred()) {
      showTarget();
      return;
    }
    if (view === 'world') setEnteringZoneId(zoneId);

    const runId = ++zoneFxRunIdRef.current;
    clearZoneFxTimers();
    zoneFxBusyRef.current = true;
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        if (zoneFxRunIdRef.current !== runId) return;
        fn();
      }, ms);
      zoneFxTimersRef.current.push(id);
    };
    // 새 지도 그림 미리 받기 (최대 4초 대기)
    const preload = new Promise<void>((resolve) => {
      const img = new Image();
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      img.onload = done;
      img.onerror = done;
      img.src = getStageMapImageUrl(target.image);
      later(done, 4000);
    });

    const fx: ZoneFx = {
      key: runId,
      dir: view === 'world' || targetIndex > activeZoneIndex ? 1 : -1,
      title: target.title,
      phase: 'out',
    };
    playUiSfx('tr_scan');
    setZoneFx(fx);
    later(() => {
      showTarget();
      setZoneFx({ ...fx, phase: 'hold' });
      // 구역 이름을 최소 시간 보여준 뒤, 새 지도 로딩까지 끝나면 걷힘
      const minHold = new Promise<void>((resolve) => later(resolve, ZONE_FX_MIN_HOLD_MS));
      void Promise.all([preload, minHold]).then(() => {
        if (zoneFxRunIdRef.current !== runId) return;
        playUiSfx('tr_scan');
        setZoneFx({ ...fx, phase: 'in' });
        later(() => {
          setZoneFx(null);
          zoneFxBusyRef.current = false;
          clearZoneFxTimers();
        }, ZONE_FX_IN_MS);
      });
    }, ZONE_FX_OUT_MS);
  };

  const handleStepZone = (delta: -1 | 1) => {
    const nextIndex = activeZoneIndex + delta;
    if (nextIndex < 0 || nextIndex >= zones.length) return;
    handleSelectZone(zones[nextIndex]!.zoneId);
  };

  const handlePickWorldZone = (zone: (typeof zones)[number]) => {
    if (!isZoneUnlocked(zone, clearedStages)) {
      playUiSfx('deny');
      showToast(zone.lockedToast ?? '아직 갈 수 없는 구역이에요');
      return;
    }
    playUiSfx('select');
    handleSelectZone(zone.zoneId);
  };

  const handleNodeClick = (node: ResolvedStageMapNode) => {
    if (node.state === 'locked') {
      playUiSfx('deny');
      showToast(
        resolved.zoneUnlocked ? '이전 스테이지를 먼저 클리어해 주세요' : resolved.lockedToast,
      );
      return;
    }
    playUiSfx('select');
    setSelectedStageId(node.stageId);
  };

  const handleDeploy = () => {
    if (!selectedNode || !selectedNode.playable) return;
    const targetId = selectedNode.stageId;
    setSelectedStageId(null);
    onSelectStage(targetId);
  };

  const selectedThumb = selectedNode ? getStageThumbnailUrl(selectedNode.background) : null;
  const selectedAffectionLog = selectedNode?.stage?.rewards.affection?.log ?? 0;
  const selectedAffectionCrack = selectedNode?.stage?.rewards.affection?.crack ?? 0;
  const selectedAffectionCache = selectedNode?.stage?.rewards.affection?.cache ?? 0;
  const selectedAffectionTilt = selectedNode?.stage?.rewards.affection?.tilt ?? 0;

  return (
    <main
      className="rt-screen rt-field-screen"
      aria-label="필드 지도 화면"
      data-active-zone={view === 'world' ? 'world' : resolved.map.zoneId}
    >
      {/* 지도 위 상단 구역 전환 배지 + 진행도 */}
      <header className="rt-field__header">
        {view === 'world' ? (
          <>
            <h1 className="rt-step rt-glass rt-field__zone-badge" data-testid="world-title">
              <span className="rt-field__zone-dot" aria-hidden="true" />
              <span>{WORLD_MAP_TITLE}</span>
            </h1>
            <span
              className="rt-step rt-glass rt-arcade rt-field__progress-badge"
              data-testid="world-clear-count"
            >
              {worldClearedCount}/{worldTotalCount}
            </span>
          </>
        ) : (
          <>
            <div className="rt-field__zone-switcher" role="group" aria-label="구역 전환">
              <button
                type="button"
                className="rt-step rt-glass rt-press rt-field__zone-arrow"
                aria-label="이전 구역"
                data-testid="field-zone-prev"
                disabled={activeZoneIndex <= 0}
                onClick={() => handleStepZone(-1)}
              >
                ◀
              </button>

              <button
                type="button"
                className={`rt-step rt-glass rt-press rt-field__zone-badge${
                  !resolved.zoneUnlocked ? ' rt-field__zone-badge--locked' : ''
                }`}
                aria-label={`현재 구역: ${resolved.map.title} (탭하여 구역 선택)`}
                data-testid="field-zone-badge"
                onClick={() => setZoneSheetOpen(true)}
              >
                <span
                  className={`rt-field__zone-dot${
                    !resolved.zoneUnlocked ? ' rt-field__zone-dot--locked' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{resolved.map.title}</span>
                <span className="rt-field__zone-caret" aria-hidden="true">
                  ▾
                </span>
              </button>

              <button
                type="button"
                className="rt-step rt-glass rt-press rt-field__zone-arrow"
                aria-label="다음 구역"
                data-testid="field-zone-next"
                disabled={activeZoneIndex >= zones.length - 1}
                onClick={() => handleStepZone(1)}
              >
                ▶
              </button>
            </div>

            <span
              className={`rt-step rt-glass rt-arcade rt-field__progress-badge${
                !resolved.zoneUnlocked ? ' rt-field__progress-badge--locked' : ''
              }`}
              data-testid="field-clear-count"
            >
              {resolved.clearedCount}/{resolved.totalCount}
            </span>

            <button
              type="button"
              className="rt-step rt-glass rt-press rt-field__world-btn"
              data-testid="field-world-btn"
              data-sfx="none"
              onClick={() => {
                playUiSfx('select');
                handleSelectZone('world');
              }}
            >
              ◀ 대륙 지도
            </button>
          </>
        )}
      </header>

      {/* 세로 스크롤 월드맵 */}
      {zoneFx && (
        <div
          key={zoneFx.key}
          className={`rt-zone-fx rt-zone-fx--${zoneFx.phase} rt-zone-fx--${zoneFx.dir > 0 ? 'next' : 'prev'}`}
          aria-hidden="true"
          data-testid="field-zone-fx"
        >
          <div className="rt-zone-fx__veil" />
          <div className="rt-zone-fx__beam" />
          <div className="rt-zone-fx__label">
            <span className="rt-arcade">ZONE LINK</span>
            <strong>{zoneFx.title}</strong>
          </div>
        </div>
      )}

      <div ref={scrollRef} className="rt-field__scroll" data-testid="field-map-scroll">
        <div
          ref={canvasRef}
          className="rt-field__canvas"
          style={{ aspectRatio: (view === 'world' ? WORLD_MAP_SIZE : [imgW, imgH]).join(' / ') }}
          data-testid="field-map-canvas"
        >
          {view === 'world' ? (
            <WorldMapLayer
              imageUrl={mapImageUrl}
              imgRef={mapImgRef}
              zones={zones}
              clearedStages={clearedStages}
              currentZoneId={getDefaultActiveZoneId(clearedStages, zones)}
              lucidImageUrl={lucidStandingUrl}
              enteringZoneId={enteringZoneId}
              onImageReady={(img) => notifyMapReady(img, mapImageUrl)}
              onImageError={() => notifyMapReady(null, mapImageUrl)}
              onPick={handlePickWorldZone}
            />
          ) : (
            <>
              <img
                ref={mapImgRef}
                src={mapImageUrl}
                alt={`${resolved.map.title} 월드맵`}
                className="rt-field__map-img"
                draggable={false}
                onLoad={(e) => notifyMapReady(e.currentTarget, mapImageUrl)}
                onError={() => {
                  markedReadyUrlRef.current = mapImageUrl;
                  markReady();
                }}
              />
              <MapAmbientLayer key={resolved.map.zoneId} zoneId={resolved.map.zoneId} />

              {/* 디자인 톤 v3: 아주 옅은 홀로그램 격자 + 느린 스캔선 */}
              <div className="rt-field__holo-grid" aria-hidden="true" />
              <div className="rt-field__scanline" aria-hidden="true" />

              {/* 노드 사이 곡선 경로 SVG — 1512×2688 등 다른 원본 크기도 기준 1152×2048 좌표계로 정규화해 선 굵기·점선 간격을 통일한다 */}
              <svg
                className="rt-field__paths"
                viewBox={`0 0 ${MAP_SVG_REF_SIZE[0]} ${MAP_SVG_REF_SIZE[1]}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {resolved.paths.map((segment) => {
                  const key = `${resolved.map.zoneId}-${segment.from}-${segment.to}`;
                  const pathD = segment.dNormalized;
                  if (segment.state === 'locked') {
                    return (
                      <path
                        key={key}
                        d={pathD}
                        className="rt-field__path rt-field__path--locked"
                        data-path-state="locked"
                      />
                    );
                  }
                  return (
                    <g key={key} data-path-state={segment.state}>
                      <path d={pathD} className="rt-field__path rt-field__path--glow" />
                      <path
                        d={pathD}
                        className={`rt-field__path ${
                          segment.state === 'cleared'
                            ? 'rt-field__path--cleared'
                            : 'rt-field__path--active'
                        }`}
                      />
                      <path d={pathD} className="rt-field__path rt-field__path--flow" />
                    </g>
                  );
                })}
              </svg>

              {/* 거점 노드 (1구역: 로그의 성 등 — 2구역은 base=null) */}
              {resolved.map.base && (
                <div
                  className="rt-field__node-anchor"
                  style={{
                    left: `${(resolved.map.base.x / imgW) * 100}%`,
                    top: `${(resolved.map.base.y / imgH) * 100}%`,
                  }}
                >
                  <button
                    type="button"
                    className="rt-step rt-glass rt-press rt-field__base-btn"
                    aria-label={`${resolved.map.base.title} (홈으로 이동)`}
                    data-testid={`field-base-${resolved.map.base.id}`}
                    data-sfx="none"
                    onClick={() => {
                      if (getReducedMotionPreferred()) {
                        playUiSfx('select');
                      }
                      onNavigate('/home');
                    }}
                  >
                    <CastlePixelIcon />
                  </button>
                  <span className="rt-step rt-field__node-label rt-field__node-label--base">
                    {resolved.map.base.title}
                  </span>
                </div>
              )}

              {/* 구역 스테이지 노드 */}
              {resolved.nodes.map((node) => {
                const leftPct = (node.x / imgW) * 100;
                const topPct = (node.y / imgH) * 100;
                const ariaState =
                  node.state === 'cleared'
                    ? '클리어'
                    : node.state === 'open'
                      ? node.playable
                        ? '도전 가능'
                        : '준비 중'
                      : '잠김';

                return (
                  <div
                    key={node.stageId}
                    className="rt-field__node-anchor"
                    style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    data-node-id={node.stageId}
                    data-node-state={node.state}
                    data-node-playable={node.playable ? 'true' : 'false'}
                    data-current={node.isCurrent ? 'true' : 'false'}
                  >
                    {/* 현재 진행 노드 위 통통 튀는 루시드 머리 아이콘 */}
                    {node.isCurrent && (
                      <div
                        className="rt-field__lucid-marker"
                        data-testid="field-lucid-marker"
                        aria-hidden="true"
                      >
                        <div className="rt-step rt-holo rt-field__lucid-frame">
                          <div className="rt-step rt-field__lucid-inner">
                            {!lucidHeadMissing ? (
                              <img
                                src={lucidStandingUrl}
                                alt=""
                                className="rt-field__lucid-img"
                                onError={() => setLucidHeadMissing(true)}
                              />
                            ) : (
                              <span className="rt-arcade rt-field__lucid-fallback">L</span>
                            )}
                          </div>
                        </div>
                        <span className="rt-field__lucid-pointer" />
                      </div>
                    )}

                    {node.state === 'open' ? (
                      <div className="rt-field__node-holo-drop">
                        <button
                          type="button"
                          className="rt-step rt-holo rt-press rt-field__node-btn rt-field__node-btn--open"
                          aria-label={`${node.title} (${ariaState})`}
                          data-testid={`field-node-${node.stageId}`}
                          data-sfx="none"
                          onClick={() => handleNodeClick(node)}
                        >
                          <span className="rt-step rt-field__node-btn-core">
                            <span className="rt-arcade rt-field__node-play">▶</span>
                          </span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={`rt-step rt-press rt-field__node-btn rt-field__node-btn--${node.state}`}
                        aria-label={`${node.title} (${ariaState})`}
                        data-testid={`field-node-${node.stageId}`}
                        data-sfx="none"
                        onClick={() => handleNodeClick(node)}
                      >
                        {node.state === 'cleared' ? <CheckPixelIcon /> : <LockPixelIcon />}
                      </button>
                    )}

                    <span
                      className={`rt-step rt-arcade rt-field__node-label rt-field__node-label--${node.state}`}
                    >
                      {node.shortLabel}
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* 구역 선택 하단 시트 */}
      <BottomSheet
        open={zoneSheetOpen}
        title="구역 선택"
        onClose={() => setZoneSheetOpen(false)}
      >
        {zoneSheetOpen && (
          <div className="rt-field-zone-list" data-testid="field-zone-list">
            {zones.map((zone) => {
              const unlocked = isZoneUnlocked(zone, clearedStages);
              const zoneCleared = zone.nodes.filter((n) =>
                clearedStages.includes(n.stageId),
              ).length;
              const isActive = zone.zoneId === resolved.map.zoneId;
              return (
                <button
                  key={zone.zoneId}
                  type="button"
                  className={`rt-step rt-glass rt-press rt-field-zone-item${
                    isActive ? ' rt-field-zone-item--active' : ''
                  }${!unlocked ? ' rt-field-zone-item--locked' : ''}`}
                  data-testid={`field-zone-option-${zone.zoneId}`}
                  onClick={() => handleSelectZone(zone.zoneId)}
                >
                  <span className="rt-field-zone-item__main">
                    <span className="rt-field-zone-item__title">{zone.title}</span>
                    <span className="rt-field-zone-item__sub">
                      {unlocked
                        ? isActive
                          ? '현재 보는 중'
                          : '탐험 가능'
                        : zone.lockedToast ?? '잠김'}
                    </span>
                  </span>
                  <span className="rt-arcade rt-field-zone-item__count">
                    {unlocked ? `${zoneCleared}/${zone.nodes.length}` : 'LOCK'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </BottomSheet>

      {/* 노드 탭 하단 시트: 스테이지 상세 + [출전] (전투 미구현 구역은 "준비 중" + 비활성) */}
      <BottomSheet
        open={selectedNode !== null}
        title={selectedNode ? selectedNode.title : ''}
        onClose={() => setSelectedStageId(null)}
      >
        {selectedNode && (
          <div className="rt-field-sheet" data-testid="field-stage-sheet">
            <div className="rt-step rt-field-sheet__thumb-wrap">
              {selectedThumb ? (
                <img
                  src={selectedThumb}
                  alt={selectedNode.title}
                  className="rt-field-sheet__thumb"
                />
              ) : (
                <div className="rt-field-sheet__thumb-fallback" />
              )}
              <span className="rt-step rt-arcade rt-field-sheet__code">
                {selectedNode.shortLabel}
              </span>
              <span
                className={`rt-step rt-field-sheet__state ${
                  !selectedNode.playable
                    ? 'rt-field-sheet__state--wip'
                    : selectedNode.state === 'cleared'
                      ? 'rt-field-sheet__state--cleared'
                      : 'rt-field-sheet__state--open'
                }`}
              >
                {!selectedNode.playable
                  ? '준비 중'
                  : selectedNode.state === 'cleared'
                    ? '클리어 완료'
                    : '미클리어'}
              </span>
            </div>

            {selectedNode.playable && selectedNode.stage ? (
              <>
                {selectedNode.stage.stageId === 'stage_1_1' ? (
                  // 1-1은 튜토리얼 스테이지 (2026-12-17 인선 결정: 웨이브 구성 대신 '튜토리얼'만 표시)
                  <div className="rt-step rt-glass rt-field-sheet__meta" data-testid="field-sheet-tutorial">
                    <span className="rt-field-sheet__meta-label">구성</span>
                    <strong className="rt-arcade rt-field-sheet__meta-val">튜토리얼</strong>
                  </div>
                ) : selectedNode.stage.waveEnemyCounts.length > 0 && (
                  <div className="rt-step rt-glass rt-field-sheet__meta">
                    <span className="rt-field-sheet__meta-label">웨이브 구성</span>
                    <strong className="rt-arcade rt-field-sheet__meta-val">
                      {selectedNode.stage.waveEnemyCounts.join(' · ')} (총{' '}
                      {selectedNode.stage.waveEnemyCounts.length}웨이브)
                    </strong>
                  </div>
                )}

                <div className="rt-field-sheet__rewards">
                  <div className="rt-step rt-glass rt-field-sheet__reward-box">
                    <div className="rt-field-sheet__reward-head">
                      <span>첫 클리어 보상</span>
                      {selectedNode.state === 'cleared' && (
                        <span className="rt-field-sheet__claimed">수령 완료</span>
                      )}
                    </div>
                    <div className="rt-arcade rt-field-sheet__reward-vals">
                      <span>◆ +{selectedNode.stage.rewards.currency}</span>
                      <span>AP +{selectedNode.stage.rewards.ap}</span>
                      {selectedAffectionLog > 0 && <span>♥ 로그 +{selectedAffectionLog}</span>}
                      {selectedAffectionCrack > 0 && <span>♥ 크랙 +{selectedAffectionCrack}</span>}
                      {selectedAffectionCache > 0 && <span>♥ 캐시 +{selectedAffectionCache}</span>}
                      {selectedAffectionTilt > 0 && <span>♥ 틸트 +{selectedAffectionTilt}</span>}
                    </div>
                  </div>

                  <div className="rt-step rt-glass rt-field-sheet__reward-box rt-field-sheet__reward-box--repeat">
                    <div className="rt-field-sheet__reward-head">
                      <span>재도전 보상</span>
                    </div>
                    <p className="rt-field-sheet__repeat-copy">
                      처치 재화만 지급 (적 1기당 ◆ +3)
                    </p>
                  </div>
                </div>

                <Button
                  variant="primary"
                  accent="pink"
                  size="lg"
                  fullWidth
                  sfx="none"
                  data-testid="field-deploy-btn"
                  onClick={handleDeploy}
                >
                  출전
                </Button>
              </>
            ) : (
              <>
                <div
                  className="rt-step rt-glass rt-field-sheet__wip-box"
                  data-testid="field-stage-wip"
                >
                  <div className="rt-field-sheet__wip-title">전투 콘텐츠 준비 중</div>
                  <p className="rt-field-sheet__wip-copy">
                    {selectedNode.title} 스테이지는 준비 중이에요. 업데이트 후 바로 출전할 수 있어요.
                  </p>
                </div>

                <Button
                  variant="primary"
                  accent="pink"
                  size="lg"
                  fullWidth
                  disabled
                  data-testid="field-deploy-btn"
                >
                  출전
                </Button>
              </>
            )}
          </div>
        )}
      </BottomSheet>

      <AppBottomNavigation
        activeId="field"
        onReselect={() => handleSelectZone('world')}
        isGuest={isGuest}
        saveData={saveData}
        onNavigate={onNavigate}
        onUpdateRealName={onUpdateRealName}
        onToggleFullscreen={onToggleFullscreen}
        onToggleSound={onToggleSound}
        onPreviewBgmVolume={onPreviewBgmVolume}
        onCommitBgmVolume={onCommitBgmVolume}
        onPreviewSfxVolume={onPreviewSfxVolume}
        onCommitSfxVolume={onCommitSfxVolume}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
