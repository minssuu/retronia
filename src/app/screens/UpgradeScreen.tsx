import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CompanionId } from '@/shared/game-interface';
import type { AuthSession, SaveData } from '@/services';
import { ConfirmModal, CyberBackground, useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';
import {
  calculateTotalAp,
  canAddSkillPoint,
  canRemoveSkillPoint,
  COMPANION_TREE_ORDER,
  createEmptyAllocations,
  deserializeSkillTree,
  getBranchPoints,
  getCompanionPoints,
  getTotalSpentAp,
  isCompanionTreeUnlocked,
  isSkillNodeWip,
  serializeSkillTree,
  SKILL_TREE_BRANCH_MAX,
  SKILL_TREE_BRANCHES,
  SKILL_TREE_GATES,
  SKILL_TREE_ICONS,
  SKILL_TREES,
  type SavedSkillTree,
  type SkillEffectPart,
  type SkillIconId,
  type SkillTreeAllocations,
} from '@/app/upgrade/skillTree';
import { AppBottomNavigation } from './PlaceholderScreens';

export const SKILL_TREE_SAVE_DEBOUNCE_MS = 600;

export interface UpgradeScreenProps {
  session: AuthSession | null;
  isGuest?: boolean;
  saveData: SaveData | null;
  onSaveSkillTree?: (tree: SavedSkillTree) => void | Promise<void>;
  onNavigate: (route: RoutePath) => void;
  onUpdateRealName: (realName: string) => void | Promise<void>;
  onToggleFullscreen: (enabled: boolean) => void | Promise<void>;
  onToggleSound?: (enabled: boolean) => void | Promise<void>;
  onPreviewBgmVolume?: (volume: number) => void;
  onCommitBgmVolume?: (volume: number) => void | Promise<void>;
  onPreviewSfxVolume?: (volume: number) => void;
  onCommitSfxVolume?: (volume: number) => void | Promise<void>;
  onSignOut: () => void;
  isDev?: boolean;
}

const TREE_WIDTH = 362;
const TREE_HEIGHT = 446;
const colX = (branch: number) => (TREE_WIDTH * (branch * 2 + 1)) / 6;
const rowY = (tier: number) => 62 + tier * 84;

function SkillPixelIcon({ icon, color }: { icon: SkillIconId; color: string }) {
  const bitmap = SKILL_TREE_ICONS[icon] ?? SKILL_TREE_ICONS.star;
  const rects: Array<{ x: number; y: number }> = [];
  bitmap.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#') rects.push({ x, y });
    }
  });
  return (
    <svg
      className="rt-upgrade-node__icon"
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      fill={color}
      aria-hidden="true"
    >
      {rects.map((pt) => (
        <rect key={`${pt.x}-${pt.y}`} x={pt.x} y={pt.y} width={1} height={1} />
      ))}
    </svg>
  );
}

function EffectParts({ parts }: { parts: readonly SkillEffectPart[] }) {
  return (
    <>
      {parts.map((part, idx) =>
        part.highlight ? (
          <em key={idx}>{part.text}</em>
        ) : (
          <span key={idx}>{part.text}</span>
        ),
      )}
    </>
  );
}

export function UpgradeScreen({
  isGuest = false,
  saveData,
  onSaveSkillTree,
  onNavigate,
  onUpdateRealName,
  onToggleFullscreen,
  onToggleSound,
  onPreviewBgmVolume,
  onCommitBgmVolume,
  onPreviewSfxVolume,
  onCommitSfxVolume,
  onSignOut,
  isDev = import.meta.env.DEV,
}: UpgradeScreenProps) {
  const { showToast } = useToast();
  const joinedCompanions = useMemo(() => saveData?.party.joined ?? [], [saveData]);
  const totalAp = useMemo(
    () => calculateTotalAp(saveData?.story.clearedStages ?? [], saveData?.story.stars),
    [saveData?.story.clearedStages, saveData?.story.stars],
  );

  const [allocations, setAllocations] = useState<SkillTreeAllocations>(
    () => deserializeSkillTree(saveData?.skills.tree, totalAp).allocations,
  );
  const allocationsRef = useRef(allocations);
  allocationsRef.current = allocations;
  const onSaveSkillTreeRef = useRef(onSaveSkillTree);
  onSaveSkillTreeRef.current = onSaveSkillTree;
  const pendingTreeRef = useRef<SavedSkillTree | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingTreeRef.current;
    if (pending !== null) {
      pendingTreeRef.current = null;
      void onSaveSkillTreeRef.current?.(pending);
    }
  }, []);

  const scheduleSave = useCallback(
    (nextAlloc: SkillTreeAllocations) => {
      pendingTreeRef.current = serializeSkillTree(nextAlloc);
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        const pending = pendingTreeRef.current;
        if (pending !== null) {
          pendingTreeRef.current = null;
          void onSaveSkillTreeRef.current?.(pending);
        }
      }, SKILL_TREE_SAVE_DEBOUNCE_MS);
    },
    [],
  );

  // 화면을 떠날 때 아직 전송되지 않은 디바운스 저장을 즉시 반영
  useEffect(() => () => flushPendingSave(), [flushPendingSave]);

  const savedTreeKey = useMemo(
    () => JSON.stringify(saveData?.skills.tree ?? {}),
    [saveData?.skills.tree],
  );
  useEffect(() => {
    if (pendingTreeRef.current !== null) return;
    const { allocations: hydrated, trimmed } = deserializeSkillTree(
      saveData?.skills.tree,
      totalAp,
    );
    allocationsRef.current = hydrated;
    setAllocations(hydrated);
    if (trimmed && saveData) {
      const cleaned = serializeSkillTree(hydrated);
      if (JSON.stringify(cleaned) !== savedTreeKey) {
        void onSaveSkillTreeRef.current?.(cleaned);
      }
    }
  }, [savedTreeKey, totalAp, saveData]);

  const [activeCompanion, setActiveCompanion] = useState<CompanionId>(() => {
    const featured = saveData?.party.featuredCompanion;
    if (featured && isCompanionTreeUnlocked(featured, joinedCompanions)) {
      return featured;
    }
    return 'log';
  });
  const [selectedBranch, setSelectedBranch] = useState(0);
  const [selectedTier, setSelectedTier] = useState(0);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const safeCompanion: CompanionId = isCompanionTreeUnlocked(activeCompanion, joinedCompanions)
    ? activeCompanion
    : 'log';
  const activeTree = SKILL_TREES[safeCompanion];
  const activeColor = activeTree.color;
  const branches = activeTree.branches!;

  const spentAp = getTotalSpentAp(allocations);
  const remainingAp = Math.max(0, totalAp - spentAp);

  const selectedNode = branches[selectedBranch]![selectedTier]!;
  const isSelectedWip = isSkillNodeWip(selectedNode);
  const selectedRank = allocations[safeCompanion][selectedBranch]![selectedTier] ?? 0;
  const selectedBranchPts = getBranchPoints(allocations, safeCompanion, selectedBranch);
  const selectedGate = SKILL_TREE_GATES[selectedTier]!;
  const isSelectedOpen = selectedBranchPts >= selectedGate;

  const canAdd = canAddSkillPoint(
    allocations,
    totalAp,
    safeCompanion,
    selectedBranch,
    selectedTier,
  );
  const canRemove = canRemoveSkillPoint(
    allocations,
    safeCompanion,
    selectedBranch,
    selectedTier,
  );

  const handleSelectCompanion = (id: CompanionId) => {
    if (!isCompanionTreeUnlocked(id, joinedCompanions)) {
      playUiSfx('deny');
      showToast(`${SKILL_TREES[id].name}은(는) 아직 합류하지 않았어요.`);
      return;
    }
    if (id === safeCompanion) return;
    playUiSfx('select');
    setActiveCompanion(id);
    setSelectedBranch(0);
    setSelectedTier(0);
  };

  const handleAddPoint = () => {
    const cur = allocationsRef.current;
    if (!canAddSkillPoint(cur, totalAp, safeCompanion, selectedBranch, selectedTier)) {
      playUiSfx('deny');
      return;
    }
    playUiSfx('select');
    const next: SkillTreeAllocations = {
      ...cur,
      [safeCompanion]: cur[safeCompanion].map((branch, bIdx) =>
        bIdx === selectedBranch
          ? branch.map((val, tIdx) => (tIdx === selectedTier ? val + 1 : val))
          : branch,
      ),
    };
    allocationsRef.current = next;
    setAllocations(next);
    scheduleSave(next);
  };

  const handleRemovePoint = () => {
    const cur = allocationsRef.current;
    if (!canRemoveSkillPoint(cur, safeCompanion, selectedBranch, selectedTier)) {
      playUiSfx('deny');
      return;
    }
    playUiSfx('back');
    const next: SkillTreeAllocations = {
      ...cur,
      [safeCompanion]: cur[safeCompanion].map((branch, bIdx) =>
        bIdx === selectedBranch
          ? branch.map((val, tIdx) => (tIdx === selectedTier ? Math.max(0, val - 1) : val))
          : branch,
      ),
    };
    allocationsRef.current = next;
    setAllocations(next);
    scheduleSave(next);
  };

  const handleResetConfirm = () => {
    setResetConfirmOpen(false);
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingTreeRef.current = null;
    const empty = createEmptyAllocations();
    allocationsRef.current = empty;
    setAllocations(empty);
    void onSaveSkillTreeRef.current?.({});
    playUiSfx('back');
    showToast('찍은 AP를 모두 돌려받았어요.', 'success');
  };

  return (
    <main
      className="rt-screen rt-upgrade"
      aria-label="강화 화면"
      style={{ '--rt-upgrade-color': activeColor } as CSSProperties}
    >
      <CyberBackground />

      {/* 상단 바 */}
      <header className="rt-upgrade__top">
        <div className="rt-upgrade__title">
          <small className="rt-arcade">RETRONiA // SKILL TREE</small>
          <h1>AP 스킬트리</h1>
        </div>
        <div className="rt-step rt-holo rt-upgrade__apbox" data-testid="upgrade-ap-box">
          <div className="rt-step rt-glass rt-upgrade__apbox-inner">
            <span className="rt-arcade rt-upgrade__ap-label">AP</span>
            <strong className="rt-arcade rt-upgrade__ap-num" data-testid="upgrade-ap-value">
              {String(remainingAp).padStart(2, '0')}/{String(totalAp).padStart(2, '0')}
            </strong>
          </div>
        </div>
      </header>

      {/* 저장 안내 띠 */}
      <div className="rt-upgrade__trial-strip" role="status" data-testid="upgrade-trial-banner">
        <span className="rt-upgrade__trial-dot" aria-hidden="true" />
        <span>저장됨 · 전투에 반영돼요 (강화·핵심 칸은 준비 중)</span>
      </div>

      {/* 동료 탭 4종 */}
      <div className="rt-upgrade__tabs" role="tablist" aria-label="동료 선택">
        {COMPANION_TREE_ORDER.map((id) => {
          const def = SKILL_TREES[id];
          const unlocked = isCompanionTreeUnlocked(id, joinedCompanions);
          const selected = id === safeCompanion;
          const compPts = getCompanionPoints(allocations, id);
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-testid={`upgrade-tab-${id}`}
              data-locked={unlocked ? 'false' : 'true'}
              data-sfx="none"
              className={`rt-step rt-upgrade-tab${selected ? ' rt-holo rt-upgrade-tab--sel' : ''}${
                unlocked ? '' : ' rt-upgrade-tab--locked'
              }`}
              style={{ '--rt-upgrade-color': def.color } as CSSProperties}
              onClick={() => handleSelectCompanion(id)}
            >
              <span className="rt-step rt-glass rt-upgrade-tab__inner">
                <span className="rt-upgrade-tab__name" style={{ color: def.color }}>
                  {def.name}
                  {!unlocked && ' 🔒'}
                </span>
                <span className="rt-arcade rt-upgrade-tab__pts">
                  {unlocked ? `${compPts} AP` : '합류 전'}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* 요약 바 + 무료 초기화 */}
      <div className="rt-step rt-glass rt-upgrade__summary">
        <div className="rt-upgrade__who" data-testid="upgrade-summary">
          <strong>{activeTree.name}</strong> · 공격 {getBranchPoints(allocations, safeCompanion, 0)} ·
          기술 {getBranchPoints(allocations, safeCompanion, 1)} · 수호{' '}
          {getBranchPoints(allocations, safeCompanion, 2)}
        </div>
        <button
          type="button"
          className="rt-step rt-arcade rt-press rt-upgrade__reset"
          data-testid="upgrade-reset-btn"
          disabled={spentAp === 0}
          onClick={() => setResetConfirmOpen(true)}
        >
          초기화 FREE
        </button>
      </div>

      {/* 스크롤 가능한 트리 영역 (9점 줄이 설명창·탭바에 가려지지 않음) */}
      <div className="rt-upgrade__tree-scroll" data-testid="upgrade-tree-scroll">
        <div className="rt-upgrade__tree-canvas">
          <svg
            className="rt-upgrade__lines"
            viewBox={`0 0 ${TREE_WIDTH} ${TREE_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {branches.map((branchNodes, bIdx) =>
              [0, 1, 2, 3].map((tIdx) => {
                const nodeHere = branchNodes[tIdx]!;
                const ptsHere = allocations[safeCompanion][bIdx]![tIdx] ?? 0;
                const lit =
                  (ptsHere > 0 || isSkillNodeWip(nodeHere)) &&
                  getBranchPoints(allocations, safeCompanion, bIdx) >=
                    SKILL_TREE_GATES[tIdx + 1]!;
                return (
                  <line
                    key={`${bIdx}-${tIdx}`}
                    x1={colX(bIdx)}
                    y1={rowY(tIdx) + 30}
                    x2={colX(bIdx)}
                    y2={rowY(tIdx + 1) - 34}
                    stroke={lit ? activeColor : '#3DF2FF33'}
                    strokeWidth={lit ? 3 : 2}
                    strokeDasharray={lit ? undefined : '4 4'}
                    style={lit ? { filter: `drop-shadow(0 0 4px ${activeColor})` } : undefined}
                  />
                );
              }),
            )}
          </svg>

          {SKILL_TREE_BRANCHES.map((branchName, bIdx) => (
            <div
              key={branchName}
              className="rt-upgrade__colhead"
              style={{ left: `${bIdx * 33.333}%` }}
            >
              <div className="rt-upgrade__col-name" style={{ color: activeColor }}>
                {branchName}
              </div>
              <div className="rt-arcade rt-upgrade__col-pts">
                {getBranchPoints(allocations, safeCompanion, bIdx)}/{SKILL_TREE_BRANCH_MAX}
              </div>
            </div>
          ))}

          {SKILL_TREE_GATES.map((gate, tIdx) => (
            <div
              key={gate}
              className="rt-arcade rt-upgrade__gate"
              style={{ top: `${rowY(tIdx) - 4}px` }}
              aria-hidden="true"
            >
              {gate}
            </div>
          ))}

          {branches.map((branchNodes, bIdx) =>
            branchNodes.map((node, tIdx) => {
              const rank = allocations[safeCompanion][bIdx]![tIdx] ?? 0;
              const open = getBranchPoints(allocations, safeCompanion, bIdx) >= SKILL_TREE_GATES[tIdx]!;
              const isSpecial = node.kind !== '패시브';
              const isWip = isSkillNodeWip(node);
              const isSelected = bIdx === selectedBranch && tIdx === selectedTier;
              return (
                <button
                  key={node.id}
                  type="button"
                  data-testid={`upgrade-node-${bIdx}-${tIdx}`}
                  data-wip={isWip ? 'true' : 'false'}
                  data-sfx="none"
                  aria-label={
                    isWip
                      ? `${node.name} (준비 중)`
                      : `${node.name} (${rank}/${node.maxRank})`
                  }
                  aria-pressed={isSelected}
                  className={[
                    'rt-step',
                    'rt-upgrade-node',
                    isSpecial ? 'rt-holo rt-upgrade-node--key' : '',
                    isWip ? 'rt-upgrade-node--wip' : '',
                    rank > 0 ? 'rt-upgrade-node--has' : '',
                    open && !isWip && rank === 0 ? 'rt-upgrade-node--avail' : '',
                    !open ? 'rt-upgrade-node--locked' : '',
                    isSelected ? 'rt-upgrade-node--sel' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{
                    left: `${(colX(bIdx) / TREE_WIDTH) * 100}%`,
                    top: `${rowY(tIdx)}px`,
                  }}
                  onClick={() => {
                    playUiSfx('tap');
                    setSelectedBranch(bIdx);
                    setSelectedTier(tIdx);
                  }}
                >
                  <span className="rt-step rt-upgrade-node__in">
                    <SkillPixelIcon icon={node.icon} color={open && !isWip ? activeColor : '#7C86AD'} />
                    {isWip ? (
                      <span className="rt-upgrade-node__wip" data-testid={`upgrade-node-wip-${bIdx}-${tIdx}`}>
                        준비 중
                      </span>
                    ) : isSpecial ? (
                      <span className="rt-arcade rt-upgrade-node__tag">
                        {node.kind === '강화' ? 'UPGRADE' : 'CORE'}
                      </span>
                    ) : (
                      <span className="rt-upgrade-node__pips" aria-hidden="true">
                        {Array.from({ length: node.maxRank }, (_, i) => (
                          <i key={i} className={i < rank ? 'on' : undefined} />
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              );
            }),
          )}
        </div>
      </div>

      {/* 하단 노드 설명창 (탭바 바로 위, 트리와 겹치지 않음) */}
      <section className="rt-step rt-holo rt-upgrade__detail-wrap" aria-label="선택한 스킬 정보">
        <div className="rt-step rt-glass rt-upgrade__detail" data-testid="upgrade-detail-panel">
          <div className="rt-upgrade__detail-hd">
            <strong style={{ color: activeColor }}>{selectedNode.name}</strong>
            <span className="rt-arcade rt-upgrade__detail-kind">{selectedNode.kind}</span>
            <span className="rt-arcade rt-upgrade__detail-rank" data-testid="upgrade-detail-rank">
              {selectedRank}/{selectedNode.maxRank}
            </span>
          </div>

          <div className="rt-upgrade__detail-eff">
            {selectedNode.kind === '패시브' ? (
              <>
                <div>
                  지금:{' '}
                  {selectedRank > 0 ? (
                    <EffectParts parts={selectedNode.describe(selectedRank)} />
                  ) : (
                    '아직 안 찍음'
                  )}
                </div>
                <div>
                  {selectedRank < selectedNode.maxRank ? (
                    <>
                      다음: <EffectParts parts={selectedNode.describe(selectedRank + 1)} />
                    </>
                  ) : (
                    <span style={{ color: activeColor }}>최대</span>
                  )}
                </div>
              </>
            ) : (
              <div>
                <EffectParts parts={selectedNode.describe(1)} />
              </div>
            )}
          </div>

          <div className={`rt-upgrade__detail-req${isSelectedOpen ? '' : ' rt-upgrade__detail-req--bad'}`}>
            {selectedTier === 0
              ? '처음부터 찍을 수 있음'
              : `${SKILL_TREE_BRANCHES[selectedBranch]} 가지에 ${selectedGate}점 이상 필요 (지금 ${selectedBranchPts}점)`}
          </div>

          <div className="rt-upgrade__detail-btns">
            <button
              type="button"
              data-testid="upgrade-minus-btn"
              data-sfx="none"
              disabled={!canRemove}
              className={`rt-step rt-press rt-upgrade__action rt-upgrade__action--minus${
                canRemove ? '' : ' rt-upgrade__action--dis'
              }`}
              onClick={handleRemovePoint}
            >
              <span>빼기</span>
              <span className="rt-arcade">AP +1</span>
            </button>
            {isSelectedWip ? (
              <button
                type="button"
                data-testid="upgrade-plus-btn"
                data-wip="true"
                data-sfx="none"
                disabled
                className="rt-step rt-upgrade__action rt-upgrade__action--wip"
              >
                <span>준비 중</span>
                <span className="rt-arcade">NEXT UPDATE</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="upgrade-plus-btn"
                data-sfx="none"
                disabled={!canAdd}
                className={`rt-step rt-press rt-upgrade__action rt-upgrade__action--plus${
                  canAdd ? '' : ' rt-upgrade__action--dis'
                }`}
                onClick={handleAddPoint}
              >
                <span>찍기</span>
                <span className="rt-arcade">AP -1</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <AppBottomNavigation
        activeId="upgrade"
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

      <ConfirmModal
        open={resetConfirmOpen}
        title="AP 초기화"
        description="찍은 AP를 모두 돌려받을까요? (무료)"
        confirmLabel="초기화"
        cancelLabel="취소"
        danger
        onConfirm={handleResetConfirm}
        onCancel={() => setResetConfirmOpen(false)}
      />
    </main>
  );
}
