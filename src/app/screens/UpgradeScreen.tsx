import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CompanionId } from '@/shared/game-interface';
import type { AuthSession, SaveData } from '@/services';
import { ConfirmModal, useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';
import {
  calculateTotalAp,
  canAddSkillPoint,
  canRemoveSkillPoint,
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
const PATCH_OK_DURATION_MS = 900;

/** 튜닝 랩 카트리지 표시 순서 (1구역 로그 -> 2구역 크랙 -> 3구역 캐시 -> 4구역 틸트) */
const LAB_CARTRIDGE_ORDER: readonly CompanionId[] = ['log', 'crack', 'cache', 'tilt'];

const COMPANION_JOIN_ZONE: Record<CompanionId, number> = {
  log: 1,
  crack: 2,
  cache: 3,
  tilt: 4,
};

const LAB_CARTRIDGE_COLORS: Record<CompanionId, string> = {
  log: '#f2cf6a',
  crack: '#8cff4f',
  cache: '#5ff2e0',
  tilt: '#b98cff',
};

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

function resolveDotAsset(companion: CompanionId): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/dots/${companion}.png`;
}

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
      className="rt-lab-node__icon"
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
        part.highlight ? <em key={idx}>{part.text}</em> : <span key={idx}>{part.text}</span>,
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
  const patchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [patchFxKey, setPatchFxKey] = useState(0);
  const [patchOkVisible, setPatchOkVisible] = useState(false);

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

  const scheduleSave = useCallback((nextAlloc: SkillTreeAllocations) => {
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
  }, []);

  // 화면을 떠날 때 아직 전송되지 않은 디바운스 저장을 즉시 반영
  useEffect(() => {
    return () => {
      flushPendingSave();
      if (patchTimerRef.current !== null) {
        clearTimeout(patchTimerRef.current);
        patchTimerRef.current = null;
      }
    };
  }, [flushPendingSave]);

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
  const activeColor = LAB_CARTRIDGE_COLORS[safeCompanion] ?? activeTree.color;
  const branches = activeTree.branches!;
  const dotUrl = resolveDotAsset(safeCompanion);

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

  const triggerPatchSuccessFx = useCallback(() => {
    setPatchFxKey((prev) => prev + 1);
    setPatchOkVisible(true);
    if (patchTimerRef.current !== null) {
      clearTimeout(patchTimerRef.current);
    }
    patchTimerRef.current = setTimeout(() => {
      patchTimerRef.current = null;
      setPatchOkVisible(false);
    }, PATCH_OK_DURATION_MS);
  }, []);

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
    triggerPatchSuccessFx();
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
      className="rt-screen rt-lab"
      aria-label="강화 화면"
      data-testid="upgrade-tuning-lab"
      style={{ '--rt-upgrade-color': activeColor } as CSSProperties}
    >
      {/* 회로기판 배선 SVG */}
      <svg className="rt-lab__pcb" viewBox="0 0 390 844" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="#1a6b44" strokeWidth="2">
          <path d="M0 120h60l20 20v80" />
          <path d="M390 300h-40l-20-20v-60" />
          <path d="M20 844v-80l30-30h60" />
          <path d="M390 640h-50l-20 20v80" />
          <path d="M200 0v40l-20 20h-60" />
        </g>
        <g fill="#1a6b44">
          <circle cx="80" cy="220" r="4" />
          <circle cx="330" cy="220" r="4" />
          <circle cx="110" cy="734" r="4" />
          <circle cx="320" cy="740" r="4" />
        </g>
      </svg>

      {/* 패치 성공 시 스캔 빛 + PATCH OK */}
      {patchOkVisible && (
        <div
          key={patchFxKey}
          className="rt-lab__patch-fx"
          role="status"
          aria-live="polite"
          data-testid="upgrade-patch-ok"
        >
          <div className="rt-lab__patch-beam" aria-hidden="true" />
          <div className="rt-lab__patch-badge">PATCH OK</div>
        </div>
      )}

      {/* 상단 헤더 */}
      <header className="rt-lab__top">
        <div className="rt-lab__title">
          <div className="rt-lab__kicker">RETRONiA // TUNING LAB</div>
          <h1>튜닝 랩</h1>
        </div>
        <div className="rt-lab__seg" data-testid="upgrade-ap-box">
          <small>AP</small>
          <strong data-testid="upgrade-ap-value">
            {String(remainingAp).padStart(2, '0')}/{String(totalAp).padStart(2, '0')}
          </strong>
        </div>
      </header>

      {/* 저장 안내 한 줄 */}
      <div className="rt-lab__status" role="status" data-testid="upgrade-trial-banner">
        <span className="rt-lab__status-dot" aria-hidden="true" />
        <span>저장됨 · 전투에 반영돼요 (강화·핵심 칸은 준비 중)</span>
      </div>

      {/* 본문: 모듈 3칸 */}
      <div className="rt-lab__modules">
        {/* MODULE 01 · 대상 선택 */}
        <section className="rt-lab-mod rt-lab-mod--01" aria-label="MODULE 01 대상 선택">
          <div className="rt-lab-mod__label">MODULE 01 · 대상 선택</div>

          <div className="rt-lab-cart" role="tablist" aria-label="동료 선택">
            {LAB_CARTRIDGE_ORDER.map((id) => {
              const def = SKILL_TREES[id];
              const unlocked = isCompanionTreeUnlocked(id, joinedCompanions);
              const selected = id === safeCompanion;
              const compPts = getCompanionPoints(allocations, id);
              const cartColor = LAB_CARTRIDGE_COLORS[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`upgrade-tab-${id}`}
                  data-locked={unlocked ? 'false' : 'true'}
                  data-sfx="none"
                  className={`rt-lab-cart__item ${selected ? 'is-on' : ''} ${
                    unlocked ? '' : 'is-locked'
                  }`.trim()}
                  style={{ '--c': cartColor } as CSSProperties}
                  onClick={() => handleSelectCompanion(id)}
                >
                  <span className="rt-lab-cart__name">{unlocked ? def.name : '🔒'}</span>
                  <small>{unlocked ? `${compPts} AP` : `${COMPANION_JOIN_ZONE[id]}구역`}</small>
                </button>
              );
            })}
          </div>

          <div className="rt-lab-m01__body">
            <div className="rt-lab-bay" data-testid="upgrade-holo-bay">
              <div className="rt-lab-bay__beam" aria-hidden="true" />
              <div className="rt-lab-bay__ring" aria-hidden="true" />
              <div className="rt-lab-holo">
                <img
                  className="rt-lab-holo__ghost"
                  src={dotUrl}
                  alt=""
                  aria-hidden="true"
                />
                <img
                  className="rt-lab-holo__base"
                  src={dotUrl}
                  alt={`${activeTree.name} 홀로그램 도트`}
                />
                <div
                  className="rt-lab-holo__lines"
                  aria-hidden="true"
                  style={
                    {
                      WebkitMaskImage: `url("${dotUrl}")`,
                      maskImage: `url("${dotUrl}")`,
                    } as CSSProperties
                  }
                />
              </div>
            </div>

            <div className="rt-lab-stats">
              <div
                className="rt-lab-stats__name"
                style={{ color: activeColor }}
                data-testid="upgrade-summary"
              >
                {activeTree.name} · LV.SCAN
              </div>
              {SKILL_TREE_BRANCHES.map((branchName, bIdx) => {
                const pts = getBranchPoints(allocations, safeCompanion, bIdx);
                const filled = Math.min(6, pts);
                return (
                  <div key={branchName} className="rt-lab-stats__row">
                    <span>{branchName}</span>
                    <div className="rt-lab-bar" aria-hidden="true">
                      {Array.from({ length: 6 }, (_, segIdx) => (
                        <i key={segIdx} className={segIdx < filled ? 'is-f' : undefined} />
                      ))}
                    </div>
                    <strong className="rt-lab-stats__val">{pts}</strong>
                  </div>
                );
              })}
              <button
                type="button"
                className="rt-lab-stats__reset"
                data-testid="upgrade-reset-btn"
                disabled={spentAp === 0}
                onClick={() => setResetConfirmOpen(true)}
              >
                ⟲ 초기화 FREE
              </button>
            </div>
          </div>
        </section>

        {/* MODULE 02 · 스킬 회로 */}
        <section className="rt-lab-mod rt-lab-mod--02" aria-label="MODULE 02 스킬 회로">
          <div className="rt-lab-mod__label">MODULE 02 · 스킬 회로</div>

          <div className="rt-lab-mx__heads">
            {SKILL_TREE_BRANCHES.map((branchName, bIdx) => (
              <div key={branchName} className="rt-lab-mx__hd" style={{ color: activeColor }}>
                <span>{branchName}</span>
                <small>
                  {getBranchPoints(allocations, safeCompanion, bIdx)}/{SKILL_TREE_BRANCH_MAX}
                </small>
              </div>
            ))}
          </div>

          <div className="rt-lab-mx__scroll" data-testid="upgrade-tree-scroll">
            <div className="rt-lab-mx__grid">
              {SKILL_TREE_GATES.map((gate, tIdx) =>
                branches.map((branchNodes, bIdx) => {
                  const node = branchNodes[tIdx]!;
                  const rank = allocations[safeCompanion][bIdx]![tIdx] ?? 0;
                  const open = getBranchPoints(allocations, safeCompanion, bIdx) >= gate;
                  const isWip = isSkillNodeWip(node);
                  const isSelected = bIdx === selectedBranch && tIdx === selectedTier;
                  const iconColor = isSelected
                    ? '#7dffb5'
                    : rank > 0
                      ? activeColor
                      : open && !isWip
                        ? '#4dff9a'
                        : '#2f6d4f';

                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-testid={`upgrade-node-${bIdx}-${tIdx}`}
                      data-wip={isWip ? 'true' : 'false'}
                      data-l={`Lv${gate}`}
                      data-sfx="none"
                      aria-label={
                        isWip
                          ? `${node.name} (준비 중)`
                          : `${node.name} (${rank}/${node.maxRank})`
                      }
                      aria-pressed={isSelected}
                      className={[
                        'rt-lab-node',
                        rank > 0 ? 'is-got' : '',
                        isSelected ? 'is-sel' : '',
                        !open ? 'is-lk' : '',
                        isWip ? 'is-wip' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => {
                        playUiSfx('tap');
                        setSelectedBranch(bIdx);
                        setSelectedTier(tIdx);
                      }}
                    >
                      <SkillPixelIcon icon={node.icon} color={iconColor} />
                      {isWip ? (
                        <span
                          className="rt-lab-node__wip"
                          data-testid={`upgrade-node-wip-${bIdx}-${tIdx}`}
                        >
                          준비 중
                        </span>
                      ) : (
                        <span className="rt-lab-node__pips" aria-hidden="true">
                          {Array.from({ length: node.maxRank }, (_, i) => (
                            <i key={i} className={i < rank ? 'on' : undefined} />
                          ))}
                        </span>
                      )}
                      <span className="rt-lab-node__lv" aria-hidden="true">
                        Lv{gate}
                      </span>
                    </button>
                  );
                }),
              )}
            </div>
          </div>
        </section>

        {/* MODULE 03 · 패치 */}
        <section
          className="rt-lab-mod rt-lab-mod--03"
          aria-label="선택한 스킬 정보"
          data-testid="upgrade-detail-panel"
        >
          <div className="rt-lab-mod__label">MODULE 03 · 패치</div>

          <div className="rt-lab-term">
            <div className="rt-lab-term__ttl">
              <strong>{selectedNode.name}</strong>
              <small style={{ background: activeColor }}>{selectedNode.kind}</small>
              <span className="rt-lab-term__rank" data-testid="upgrade-detail-rank">
                {selectedRank}/{selectedNode.maxRank}
              </span>
            </div>

            <div className="rt-lab-term__lines">
              {selectedNode.kind === '패시브' ? (
                <div className="rt-lab-term__line">
                  <span className="rt-lab-term__p">&gt;</span>{' '}
                  {selectedRank < selectedNode.maxRank ? (
                    <>
                      다음: <EffectParts parts={selectedNode.describe(selectedRank + 1)} />
                      {selectedRank > 0 && (
                        <span className="rt-lab-term__dim">
                          {' '}
                          (지금 <EffectParts parts={selectedNode.describe(selectedRank)} />)
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      지금: <EffectParts parts={selectedNode.describe(selectedRank)} />{' '}
                      <span style={{ color: activeColor }}>MAX</span>
                    </>
                  )}
                </div>
              ) : (
                <div className="rt-lab-term__line">
                  <span className="rt-lab-term__p">&gt;</span>{' '}
                  <EffectParts parts={selectedNode.describe(1)} />
                </div>
              )}

              <div
                className={`rt-lab-term__line ${
                  isSelectedOpen ? '' : 'rt-lab-term__line--bad'
                }`.trim()}
              >
                <span className="rt-lab-term__p">&gt;</span> 조건:{' '}
                {selectedTier === 0
                  ? '처음부터 찍을 수 있음 ✓'
                  : `${SKILL_TREE_BRANCHES[selectedBranch]} ${selectedGate}점 이상 ${
                      isSelectedOpen ? '✓' : `(지금 ${selectedBranchPts}점)`
                    }`}{' '}
                <span className="rt-lab-cursor" aria-hidden="true" />
              </div>
            </div>

            <div className="rt-lab-tb">
              <button
                type="button"
                data-testid="upgrade-minus-btn"
                data-sfx="none"
                disabled={!canRemove}
                className={`rt-lab-tb__btn rt-lab-tb__btn--minus ${
                  canRemove ? '' : 'is-dis'
                }`.trim()}
                onClick={handleRemovePoint}
              >
                <span>빼기</span>
                <small>AP +1</small>
              </button>

              {isSelectedWip ? (
                <button
                  type="button"
                  data-testid="upgrade-plus-btn"
                  data-wip="true"
                  data-sfx="none"
                  disabled
                  className="rt-lab-tb__btn rt-lab-tb__btn--wip"
                >
                  <span>준비 중</span>
                  <small>NEXT UPDATE</small>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="upgrade-plus-btn"
                  data-sfx="none"
                  disabled={!canAdd}
                  className={`rt-lab-tb__btn rt-lab-tb__btn--go ${canAdd ? '' : 'is-dis'}`.trim()}
                  onClick={handleAddPoint}
                >
                  <span>찍기</span>
                  <small>AP −1</small>
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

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
