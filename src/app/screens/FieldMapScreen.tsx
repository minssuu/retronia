import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getAppearanceStandingUrl,
  getStageMapImageUrl,
  getStageThumbnailUrl,
  normalizeAppearanceId,
  resolveStageMap,
  ZONE1_STAGE_MAP,
  type AuthSession,
  type ResolvedStageMapNode,
  type SaveData,
} from '@/services';
import { BottomSheet, Button, useToast } from '@/ui/components';
import type { RoutePath } from '../router';
import { AppBottomNavigation } from './PlaceholderScreens';

export interface FieldMapScreenProps {
  session: AuthSession | null;
  saveData: SaveData | null;
  onNavigate: (route: RoutePath) => void;
  onSelectStage: (stageId: string) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
}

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
      <path d="M2 7l4 4L16 2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />
    </svg>
  );
}

export function FieldMapScreen({
  saveData,
  onNavigate,
  onSelectStage,
  onUpdateRealName,
  onToggleFullscreen,
  onSignOut,
  isDev,
}: FieldMapScreenProps) {
  const { showToast } = useToast();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const hasCenteredRef = useRef(false);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [lucidHeadMissing, setLucidHeadMissing] = useState(false);

  const clearedStages = saveData?.story.clearedStages ?? [];
  const resolved = useMemo(
    () => resolveStageMap(clearedStages, ZONE1_STAGE_MAP),
    [clearedStages],
  );

  const [imgW, imgH] = resolved.map.imageSize;
  const mapImageUrl = getStageMapImageUrl(resolved.map.image);
  const appearanceId = normalizeAppearanceId(saveData?.wardrobe.appearanceId);
  const lucidStandingUrl = getAppearanceStandingUrl(appearanceId);

  const selectedNode: ResolvedStageMapNode | null = useMemo(
    () => resolved.nodes.find((n) => n.stageId === selectedStageId) ?? null,
    [resolved.nodes, selectedStageId],
  );

  // 처음 열면 현재 진행 노드가 화면 가운데에 오도록 스크롤 정렬
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const currentNode = resolved.nodes.find((n) => n.stageId === resolved.currentStageId);
    if (!currentNode) return;

    const centerOnCurrent = () => {
      const containerWidth = el.clientWidth || 390;
      const containerHeight = el.clientHeight || 844;
      const renderedMapHeight =
        canvasRef.current?.clientHeight || containerWidth * (imgH / imgW);
      const nodeCenterY = (currentNode.y / imgH) * renderedMapHeight;
      const maxScroll = Math.max(0, el.scrollHeight - containerHeight);
      const targetScroll = Math.max(0, Math.min(maxScroll, nodeCenterY - containerHeight * 0.5));
      el.scrollTop = Math.round(targetScroll);
    };

    if (!hasCenteredRef.current) {
      hasCenteredRef.current = true;
      centerOnCurrent();
      const raf = window.requestAnimationFrame(centerOnCurrent);
      return () => window.cancelAnimationFrame(raf);
    }
    return undefined;
  }, [resolved.currentStageId, resolved.nodes, imgW, imgH]);

  const handleNodeClick = (node: ResolvedStageMapNode) => {
    if (node.state === 'locked') {
      showToast('이전 스테이지를 먼저 클리어해 주세요');
      return;
    }
    setSelectedStageId(node.stageId);
  };

  const handleDeploy = () => {
    if (!selectedNode) return;
    const targetId = selectedNode.stageId;
    setSelectedStageId(null);
    onSelectStage(targetId);
  };

  const selectedThumb = selectedNode
    ? getStageThumbnailUrl(selectedNode.stage.background)
    : null;
  const selectedAffectionLog = selectedNode?.stage.rewards.affection?.log ?? 0;

  return (
    <main className="rt-screen rt-field-screen" aria-label="필드 지도 화면">
      {/* 지도 위 왼쪽 상단 구역 배지 + 진행도 */}
      <header className="rt-field__header">
        <div className="rt-step rt-glass rt-field__zone-badge" data-testid="field-zone-badge">
          <span className="rt-field__zone-dot" aria-hidden="true" />
          <span>1구역 · 로그의 영지</span>
        </div>
        <span
          className="rt-step rt-glass rt-arcade rt-field__progress-badge"
          data-testid="field-clear-count"
        >
          {resolved.clearedCount}/{resolved.totalCount}
        </span>
      </header>

      {/* 세로 스크롤 월드맵 */}
      <div
        ref={scrollRef}
        className="rt-field__scroll"
        data-testid="field-map-scroll"
      >
        <div
          ref={canvasRef}
          className="rt-field__canvas"
          style={{ aspectRatio: `${imgW} / ${imgH}` }}
          data-testid="field-map-canvas"
        >
          <img
            src={mapImageUrl}
            alt="1구역 로그의 영지 월드맵"
            className="rt-field__map-img"
            draggable={false}
          />

          {/* 디자인 톤 v3: 아주 옅은 홀로그램 격자 + 느린 스캔선 */}
          <div className="rt-field__holo-grid" aria-hidden="true" />
          <div className="rt-field__scanline" aria-hidden="true" />

          {/* 노드 사이 곡선 경로 SVG */}
          <svg
            className="rt-field__paths"
            viewBox={`0 0 ${imgW} ${imgH}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {resolved.paths.map((segment) => {
              const key = `${segment.from}-${segment.to}`;
              if (segment.state === 'locked') {
                return (
                  <path
                    key={key}
                    d={segment.d}
                    className="rt-field__path rt-field__path--locked"
                    data-path-state="locked"
                  />
                );
              }
              return (
                <g key={key} data-path-state={segment.state}>
                  <path d={segment.d} className="rt-field__path rt-field__path--glow" />
                  <path
                    d={segment.d}
                    className={`rt-field__path ${
                      segment.state === 'cleared'
                        ? 'rt-field__path--cleared'
                        : 'rt-field__path--active'
                    }`}
                  />
                  <path
                    d={segment.d}
                    className="rt-field__path rt-field__path--flow"
                  />
                </g>
              );
            })}
          </svg>

          {/* 거점 노드: 로그의 성 (탭 → 홈 이동) */}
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
              data-testid="field-base-castle"
              onClick={() => onNavigate('/home')}
            >
              <CastlePixelIcon />
            </button>
            <span className="rt-step rt-field__node-label rt-field__node-label--base">
              {resolved.map.base.title}
            </span>
          </div>

          {/* 스테이지 1-1 ~ 1-5 노드 */}
          {resolved.nodes.map((node) => {
            const leftPct = (node.x / imgW) * 100;
            const topPct = (node.y / imgH) * 100;
            const ariaState =
              node.state === 'cleared' ? '클리어' : node.state === 'open' ? '도전 가능' : '잠김';

            return (
              <div
                key={node.stageId}
                className="rt-field__node-anchor"
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                data-node-id={node.stageId}
                data-node-state={node.state}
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
                      aria-label={`${node.stage.title} (${ariaState})`}
                      data-testid={`field-node-${node.stageId}`}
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
                    aria-label={`${node.stage.title} (${ariaState})`}
                    data-testid={`field-node-${node.stageId}`}
                    onClick={() => handleNodeClick(node)}
                  >
                    {node.state === 'cleared' ? <CheckPixelIcon /> : <LockPixelIcon />}
                  </button>
                )}

                <span
                  className={`rt-step rt-arcade rt-field__node-label rt-field__node-label--${node.state}`}
                >
                  {node.stage.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 노드 탭 하단 시트: 스테이지 상세 + [출전] */}
      <BottomSheet
        open={selectedNode !== null}
        title={selectedNode ? selectedNode.stage.title : ''}
        onClose={() => setSelectedStageId(null)}
      >
        {selectedNode && (
          <div className="rt-field-sheet" data-testid="field-stage-sheet">
            <div className="rt-step rt-field-sheet__thumb-wrap">
              {selectedThumb ? (
                <img
                  src={selectedThumb}
                  alt={selectedNode.stage.title}
                  className="rt-field-sheet__thumb"
                />
              ) : (
                <div className="rt-field-sheet__thumb-fallback" />
              )}
              <span className="rt-step rt-arcade rt-field-sheet__code">
                {selectedNode.stage.shortLabel}
              </span>
              <span
                className={`rt-step rt-field-sheet__state ${
                  selectedNode.state === 'cleared'
                    ? 'rt-field-sheet__state--cleared'
                    : 'rt-field-sheet__state--open'
                }`}
              >
                {selectedNode.state === 'cleared' ? '클리어 완료' : '미클리어'}
              </span>
            </div>

            {selectedNode.stage.waveEnemyCounts.length > 0 && (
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
              data-testid="field-deploy-btn"
              onClick={handleDeploy}
            >
              출전
            </Button>
          </div>
        )}
      </BottomSheet>

      <AppBottomNavigation
        activeId="field"
        saveData={saveData}
        onNavigate={onNavigate}
        onUpdateRealName={onUpdateRealName}
        onToggleFullscreen={onToggleFullscreen}
        onSignOut={onSignOut}
        isDev={isDev}
      />
    </main>
  );
}
