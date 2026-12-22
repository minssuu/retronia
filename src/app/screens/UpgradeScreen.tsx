import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CompanionId } from '@/shared/game-interface';
import { getAppearanceStandingUrl, type AuthSession, type SaveData } from '@/services';
import { ConfirmModal, useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import type { RoutePath } from '@/app/router';
import {
  calculateTotalAp,
  canAddSkillPoint,
  canRemoveSkillPoint,
  createEmptyAllocations,
  deserializeSkillTree,
  getBranchMax,
  getBranchPoints,
  getRolePoints,
  getRoleSummary,
  getTotalSpentAp,
  isBranchUnlocked,
  ROLE_TREE_ORDER,
  serializeSkillTree,
  SKILL_TREE_GATES,
  SKILL_TREE_ICONS,
  SKILL_TREES,
  type HoloFigureId,
  type SavedSkillTree,
  type SkillEffectPart,
  type SkillIconId,
  type SkillRoleId,
  type SkillTreeAllocations,
} from '@/app/upgrade/skillTree';
import { AppBottomNavigation } from './PlaceholderScreens';

export const SKILL_TREE_SAVE_DEBOUNCE_MS = 600;
const PATCH_OK_DURATION_MS = 900;
export const SKILL_TREE_REFUND_TOAST = '튜닝 랩이 개편되어 AP를 돌려드렸어요';

const COMPANION_JOIN_ZONE: Record<CompanionId, number> = {
  log: 1,
  crack: 2,
  cache: 3,
  tilt: 4,
};

const FIGURE_NAMES: Record<HoloFigureId, string> = {
  log: '로그',
  crack: '크랙',
  cache: '캐시',
  tilt: '틸트',
  lucid: '루시드',
};

/**
 * 도트 그림마다 몸 중심이 이미지 가운데와 달라서 받침 원 중심에 맞추는 보정값(가로).
 * 로그는 오른쪽으로 뻗은 검, 크랙은 왼쪽으로 뻗은 총 때문에 중심을 살짝 보정한다.
 */
const FIGURE_SHIFT: Partial<Record<HoloFigureId, string>> = {
  crack: '-2%',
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

function resolveFigureAsset(figure: HoloFigureId, appearanceId?: string): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  if (figure === 'lucid') return getAppearanceStandingUrl(appearanceId);
  if (figure === 'log' || figure === 'crack') {
    return `${normalizedBase}assets/ui/dots/${figure}_lab.png`;
  }
  return `${normalizedBase}assets/ui/dots/${figure}.png`;
}

function HoloFigure({
  figure,
  locked,
  slot,
  appearanceId,
}: {
  figure: HoloFigureId;
  locked: boolean;
  slot: number;
  appearanceId?: string;
}) {
  const url = resolveFigureAsset(figure, appearanceId);
  const name = FIGURE_NAMES[figure];
  return (
    <div
      className={`rt-lab-holo rt-lab-holo--${slot} rt-lab-holo--${figure} ${locked ? 'is-locked' : ''}`.trim()}
      data-testid={`upgrade-holo-${figure}`}
      data-locked={locked ? 'true' : 'false'}
      style={{ '--shift': FIGURE_SHIFT[figure] ?? '0%' } as CSSProperties}
    >
      {!locked && <img className="rt-lab-holo__ghost" src={url} alt="" aria-hidden="true" />}
      <img
        className="rt-lab-holo__base"
        src={url}
        alt={locked ? `${name} (아직 합류 전)` : `${name} 홀로그램 도트`}
      />
      {!locked && (
        <div
          className="rt-lab-holo__lines"
          aria-hidden="true"
          style={{ WebkitMaskImage: `url("${url}")`, maskImage: `url("${url}")` } as CSSProperties}
        />
      )}
      {locked && figure !== 'lucid' && (
        <span className="rt-lab-holo__lock">{COMPANION_JOIN_ZONE[figure]}구역 합류</span>
      )}
    </div>
  );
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
  const refundToastShownRef = useRef(false);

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
    const {
      allocations: hydrated,
      trimmed,
      legacyRefund,
    } = deserializeSkillTree(saveData?.skills.tree, totalAp);
    allocationsRef.current = hydrated;
    setAllocations(hydrated);
    if (trimmed && saveData) {
      const cleaned = serializeSkillTree(hydrated);
      if (JSON.stringify(cleaned) !== savedTreeKey) {
        void onSaveSkillTreeRef.current?.(cleaned);
      }
    }
    if (legacyRefund && !refundToastShownRef.current) {
      refundToastShownRef.current = true;
      showToast(SKILL_TREE_REFUND_TOAST, 'success');
    }
  }, [savedTreeKey, totalAp, saveData, showToast]);

  const [activeRole, setActiveRole] = useState<SkillRoleId>('attack');
  const [selectedBranch, setSelectedBranch] = useState(0);
  const [selectedTier, setSelectedTier] = useState(0);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const activeTree = SKILL_TREES[activeRole];
  const activeColor = activeTree.color;
  const branches = activeTree.branches;
  const tierCount = Math.max(...branches.map((b) => b.nodes.length));
  const summary = getRoleSummary(allocations, activeRole);

  const spentAp = getTotalSpentAp(allocations);
  const remainingAp = Math.max(0, totalAp - spentAp);

  const selectedBranchDef = branches[selectedBranch]!;
  const selectedNode = selectedBranchDef.nodes[selectedTier]!;
  const selectedRank = allocations[activeRole][selectedBranch]![selectedTier] ?? 0;
  const selectedBranchPts = getBranchPoints(allocations, activeRole, selectedBranch);
  const selectedGate = SKILL_TREE_GATES[selectedTier]!;
  const isSelectedOpen = selectedBranchPts >= selectedGate;
  const selectedBranchUnlocked = isBranchUnlocked(activeRole, selectedBranch, joinedCompanions);

  const canAdd = canAddSkillPoint(
    allocations,
    totalAp,
    activeRole,
    selectedBranch,
    selectedTier,
    joinedCompanions,
  );
  const canRemove = canRemoveSkillPoint(allocations, activeRole, selectedBranch, selectedTier);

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

  const handleSelectRole = (id: SkillRoleId) => {
    if (id === activeRole) return;
    playUiSfx('select');
    setActiveRole(id);
    setSelectedBranch(0);
    setSelectedTier(0);
  };

  const updateSelected = (delta: 1 | -1) => {
    const cur = allocationsRef.current;
    const next: SkillTreeAllocations = {
      ...cur,
      [activeRole]: cur[activeRole].map((branch, bIdx) =>
        bIdx === selectedBranch
          ? branch.map((val, tIdx) => (tIdx === selectedTier ? Math.max(0, val + delta) : val))
          : branch,
      ),
    };
    allocationsRef.current = next;
    setAllocations(next);
    scheduleSave(next);
  };

  const handleAddPoint = () => {
    if (
      !canAddSkillPoint(
        allocationsRef.current,
        totalAp,
        activeRole,
        selectedBranch,
        selectedTier,
        joinedCompanions,
      )
    ) {
      playUiSfx('deny');
      return;
    }
    playUiSfx('select');
    updateSelected(1);
    triggerPatchSuccessFx();
  };

  const handleRemovePoint = () => {
    if (!canRemoveSkillPoint(allocationsRef.current, activeRole, selectedBranch, selectedTier)) {
      playUiSfx('deny');
      return;
    }
    playUiSfx('back');
    updateSelected(-1);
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

  const conditionText = (() => {
    if (!selectedBranchUnlocked) {
      const req = selectedBranchDef.requires!;
      return `${FIGURE_NAMES[req]} 합류 후 (${COMPANION_JOIN_ZONE[req]}구역)`;
    }
    if (selectedTier === 0) return '처음부터 찍을 수 있음 ✓';
    return `${selectedBranchDef.name} ${selectedGate}점 이상 ${
      isSelectedOpen ? '✓' : `(지금 ${selectedBranchPts}점)`
    }`;
  })();

  return (
    <main
      className="rt-screen rt-lab"
      aria-label="강화 화면"
      data-testid="upgrade-tuning-lab"
      data-role={activeRole}
      style={
        {
          '--rt-upgrade-color': activeColor,
          '--rt-lab-tone': activeColor,
          '--rt-lab-tone-rgb': activeTree.toneRgb,
        } as CSSProperties
      }
    >
      {/* 회로기판 배선 SVG */}
      <svg className="rt-lab__pcb" viewBox="0 0 390 844" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M0 120h60l20 20v80" />
          <path d="M390 300h-40l-20-20v-60" />
          <path d="M20 844v-80l30-30h60" />
          <path d="M390 640h-50l-20 20v80" />
          <path d="M200 0v40l-20 20h-60" />
        </g>
        <g fill="currentColor">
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
        <span>저장됨 · 전투에 바로 반영돼요</span>
      </div>

      {/* 본문: 모듈 3칸 */}
      <div className="rt-lab__modules">
        {/* MODULE 01 · 대상 선택 */}
        <section className="rt-lab-mod rt-lab-mod--01" aria-label="MODULE 01 대상 선택">
          <div className="rt-lab-mod__label">MODULE 01 · 대상 선택</div>

          <div className="rt-lab-cart" role="tablist" aria-label="역할 선택">
            {ROLE_TREE_ORDER.map((id) => {
              const def = SKILL_TREES[id];
              const selected = id === activeRole;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`upgrade-tab-${id}`}
                  data-sfx="none"
                  className={`rt-lab-cart__item ${selected ? 'is-on' : ''}`.trim()}
                  style={{ '--c': def.color } as CSSProperties}
                  onClick={() => handleSelectRole(id)}
                >
                  <span className="rt-lab-cart__name">{def.name}</span>
                  <small>{getRolePoints(allocations, id)} AP</small>
                </button>
              );
            })}
          </div>

          <div className="rt-lab-m01__body">
            <div
              className={`rt-lab-bay ${activeTree.figures.length > 1 ? 'rt-lab-bay--duo' : ''}`.trim()}
              data-testid="upgrade-holo-bay"
            >
              <div className="rt-lab-bay__beam" aria-hidden="true" />
              <div className="rt-lab-bay__ring" aria-hidden="true" />
              {activeTree.figures.map((figure, slot) => (
                <HoloFigure
                  key={figure}
                  slot={slot}
                  figure={figure}
                  appearanceId={saveData?.wardrobe?.appearanceId}
                  locked={figure !== 'lucid' && activeRole === 'support' && !joinedCompanions.includes(figure)}
                />
              ))}
            </div>

            <div className="rt-lab-stats">
              <div
                className="rt-lab-stats__name"
                style={{ color: activeColor }}
                data-testid="upgrade-summary"
              >
                {activeTree.figures.map((f) => FIGURE_NAMES[f]).join(' · ')}
              </div>
              {summary.map((row, bIdx) => {
                const pts = getBranchPoints(allocations, activeRole, bIdx);
                const max = getBranchMax(activeRole, bIdx);
                const filled = max > 0 ? Math.round((pts / max) * 6) : 0;
                return (
                  <div key={row.label} className="rt-lab-stats__row">
                    <span>{row.label}</span>
                    <div className="rt-lab-bar" aria-hidden="true">
                      {Array.from({ length: 6 }, (_, segIdx) => (
                        <i key={segIdx} className={segIdx < filled ? 'is-f' : undefined} />
                      ))}
                    </div>
                    <strong className="rt-lab-stats__val">{row.value}</strong>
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
            {branches.map((branch, bIdx) => {
              const unlocked = isBranchUnlocked(activeRole, bIdx, joinedCompanions);
              return (
                <div key={branch.name} className="rt-lab-mx__hd" style={{ color: activeColor }}>
                  <span>
                    {branch.requires ? `${FIGURE_NAMES[branch.requires]} · ` : ''}
                    {branch.name}
                  </span>
                  <small>
                    {unlocked
                      ? `${getBranchPoints(allocations, activeRole, bIdx)}/${getBranchMax(activeRole, bIdx)}`
                      : `🔒 ${COMPANION_JOIN_ZONE[branch.requires!]}구역 합류`}
                  </small>
                </div>
              );
            })}
          </div>

          <div className="rt-lab-mx__scroll" data-testid="upgrade-tree-scroll">
            <div className="rt-lab-mx__grid">
              {Array.from({ length: tierCount }, (_, tIdx) =>
                branches.map((branch, bIdx) => {
                  const node = branch.nodes[tIdx];
                  if (!node) {
                    return (
                      <div
                        key={`empty-${bIdx}-${tIdx}`}
                        className="rt-lab-node rt-lab-node--empty"
                        aria-hidden="true"
                      />
                    );
                  }
                  const gate = SKILL_TREE_GATES[tIdx]!;
                  const rank = allocations[activeRole][bIdx]![tIdx] ?? 0;
                  const unlocked = isBranchUnlocked(activeRole, bIdx, joinedCompanions);
                  const open = unlocked && getBranchPoints(allocations, activeRole, bIdx) >= gate;
                  const isCore = node.kind === '핵심';
                  const isSelected = bIdx === selectedBranch && tIdx === selectedTier;
                  const iconColor = isSelected
                    ? 'var(--rt-lab-bright)'
                    : rank > 0
                      ? activeColor
                      : open
                        ? activeColor
                        : '#64707d';

                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-testid={`upgrade-node-${bIdx}-${tIdx}`}
                      data-node-id={node.id}
                      data-l={`Lv${gate}`}
                      data-sfx="none"
                      aria-label={`${node.name} (${rank}/${node.maxRank})`}
                      aria-pressed={isSelected}
                      className={[
                        'rt-lab-node',
                        rank > 0 ? 'is-got' : '',
                        isSelected ? 'is-sel' : '',
                        !open ? 'is-lk' : '',
                        isCore ? 'is-core' : '',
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
                      <span className="rt-lab-node__pips" aria-hidden="true">
                        {Array.from({ length: node.maxRank }, (_, i) => (
                          <i key={i} className={i < rank ? 'on' : undefined} />
                        ))}
                      </span>
                      <span className="rt-lab-node__lv" aria-hidden="true">
                        {isCore ? '★' : `Lv${gate}`}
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

              <div
                className={`rt-lab-term__line ${
                  isSelectedOpen && selectedBranchUnlocked ? '' : 'rt-lab-term__line--bad'
                }`.trim()}
              >
                <span className="rt-lab-term__p">&gt;</span> 조건: {conditionText}{' '}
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
