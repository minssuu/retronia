import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  GIFT_DAILY_LIMIT,
  RING_ITEM_ID,
  SHOP_GIFTS,
  getDailyGiftRemaining,
  getGiftNotebookProgress,
  getGiftStampUrl,
  getHomeIllustrationUrl,
  getKnownGiftReaction,
  getShopIconUrl,
  getSpeakerMeta,
  getWeddingScript,
  isCompanionMarried,
  normalizeInventoryCount,
  type GiftReactionTier,
  type GiveGiftOutcome,
  type SaveData,
} from '@/services';
import { DialogBox } from '@/ui/components';
import { COMPANION_COLORS, COMPANION_NAMES, type CompanionId } from '@/ui/tokens';
import { playUiSfx } from '@/app/audio';

const COMPANION_ORDER: readonly CompanionId[] = ['log', 'crack', 'cache', 'tilt'];

function getCompanionDotUrl(id: CompanionId): string {
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/ui/dots/${id}.png`;
}

/** 32x32 도트 화풍의 결혼 도장 (수첩·선물 시트 반지 칸용) */
export function WeddingRingStamp({
  className = '',
  testId,
}: {
  className?: string;
  testId?: string;
}) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      className={`rt-shop-pixel-icon ${className}`.trim()}
      data-testid={testId}
      data-reaction-tier="married"
      aria-label="결혼 도장"
    >
      {/* 반짝이 */}
      <rect x="2" y="2" width="1" height="1" fill="#FFF4A3" />
      <rect x="13" y="2" width="1" height="1" fill="#FFF4A3" />
      {/* 핑크 다이아몬드 외곽 + 면 */}
      <rect x="6" y="1" width="4" height="1" fill="#181224" />
      <rect x="5" y="2" width="1" height="2" fill="#181224" />
      <rect x="10" y="2" width="1" height="2" fill="#181224" />
      <rect x="6" y="2" width="4" height="2" fill="#FF3DA8" />
      <rect x="6" y="2" width="2" height="1" fill="#FFC4E8" />
      {/* 금반지 고리 외곽 */}
      <rect x="5" y="4" width="6" height="1" fill="#181224" />
      <rect x="3" y="5" width="2" height="1" fill="#181224" />
      <rect x="11" y="5" width="2" height="1" fill="#181224" />
      <rect x="2" y="6" width="1" height="5" fill="#181224" />
      <rect x="13" y="6" width="1" height="5" fill="#181224" />
      <rect x="3" y="11" width="1" height="2" fill="#181224" />
      <rect x="12" y="11" width="1" height="2" fill="#181224" />
      <rect x="4" y="13" width="8" height="1" fill="#181224" />
      {/* 금반지 본체 */}
      <rect x="5" y="5" width="6" height="1" fill="#FFD23F" />
      <rect x="4" y="6" width="2" height="1" fill="#FFF2A6" />
      <rect x="10" y="6" width="2" height="1" fill="#FFD23F" />
      <rect x="3" y="7" width="2" height="4" fill="#FFD23F" />
      <rect x="11" y="7" width="2" height="4" fill="#D99316" />
      <rect x="4" y="11" width="2" height="1" fill="#FFD23F" />
      <rect x="10" y="11" width="2" height="1" fill="#D99316" />
      <rect x="5" y="12" width="6" height="1" fill="#E6A822" />
      {/* 안쪽 빈 테두리 */}
      <rect x="6" y="6" width="4" height="1" fill="#181224" />
      <rect x="5" y="7" width="1" height="4" fill="#181224" />
      <rect x="10" y="7" width="1" height="4" fill="#181224" />
      <rect x="6" y="11" width="4" height="1" fill="#181224" />
    </svg>
  );
}

export interface HomeGiftSheetProps {
  open: boolean;
  companionId: CompanionId;
  saveData: SaveData | null;
  onClose: () => void;
  onOpenNotebook: () => void;
  onGoToShop: () => void;
  onGiveGift: (giftId: string) => void | Promise<void>;
}

export function HomeGiftSheet({
  open,
  companionId,
  saveData,
  onClose,
  onOpenNotebook,
  onGoToShop,
  onGiveGift,
}: HomeGiftSheetProps) {
  const companionName = COMPANION_NAMES[companionId];
  const remainingToday = getDailyGiftRemaining(saveData?.giftLog, companionId);
  const married = isCompanionMarried(saveData?.marriage, companionId);

  const ownedGifts = useMemo(() => {
    return SHOP_GIFTS.map((gift) => ({
      gift,
      owned: normalizeInventoryCount(saveData?.inventory?.[gift.id]),
    })).filter((entry) => entry.owned > 0);
  }, [saveData?.inventory]);

  const [selectedGiftId, setSelectedGiftId] = useState<string | null>(
    () => ownedGifts[0]?.gift.id ?? null,
  );

  useEffect(() => {
    if (!open) return;
    if (ownedGifts.length === 0) {
      setSelectedGiftId(null);
      return;
    }
    if (!selectedGiftId || !ownedGifts.some((entry) => entry.gift.id === selectedGiftId)) {
      setSelectedGiftId(ownedGifts[0]!.gift.id);
    }
  }, [open, ownedGifts, selectedGiftId]);

  if (!open) return null;

  const selectedEntry = ownedGifts.find((entry) => entry.gift.id === selectedGiftId) ?? ownedGifts[0];
  const isRingSelected = selectedEntry?.gift.id === RING_ITEM_ID;
  const ringAlreadyMarried = isRingSelected && married;

  return (
    <div
      className="rt-hg-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playUiSfx('tap');
          onClose();
        }
      }}
    >
      <section
        className="rt-step rt-hg-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${companionName}에게 선물하기`}
        data-testid="home-gift-sheet"
      >
        <div className="rt-step rt-hg-sheet__in">
          <div className="rt-hg-sheet__grab" aria-hidden="true" />

          <header className="rt-hg-sheet__head">
            <div className="rt-hg-sheet__title-group">
              <h2>{companionName}에게 선물하기</h2>
              <div
                className="rt-step rt-hg-hearts"
                aria-label={`오늘 남은 호감도 변동 ${remainingToday} / ${GIFT_DAILY_LIMIT}`}
                data-testid="home-gift-remaining-hearts"
              >
                {Array.from({ length: GIFT_DAILY_LIMIT }, (_, idx) => (
                  <span
                    key={`h-${idx}`}
                    className={`rt-hg-heart ${idx < remainingToday ? 'is-on' : 'is-off'}`}
                    aria-hidden="true"
                  >
                    {idx < remainingToday ? '♥' : '♡'}
                  </span>
                ))}
              </div>
            </div>

            <div className="rt-hg-sheet__actions">
              <button
                type="button"
                className="rt-step rt-hg-nb-btn"
                data-testid="home-gift-notebook-btn"
                data-sfx="none"
                onClick={() => {
                  playUiSfx('tap');
                  onOpenNotebook();
                }}
              >
                수첩
              </button>
              <button
                type="button"
                className="rt-step rt-hg-close-btn"
                aria-label="선물 창 닫기"
                data-testid="home-gift-close-btn"
                data-sfx="none"
                onClick={() => {
                  playUiSfx('tap');
                  onClose();
                }}
              >
                ×
              </button>
            </div>
          </header>

          {ownedGifts.length === 0 ? (
            <div className="rt-step rt-hg-empty" data-testid="home-gift-empty">
              <p>상점 선물 코너에서 사 올 수 있어요.</p>
              <button
                type="button"
                className="rt-step rt-hg-shop-cta"
                data-testid="home-gift-go-shop-btn"
                data-sfx="none"
                onClick={() => {
                  playUiSfx('tap');
                  onClose();
                  onGoToShop();
                }}
              >
                상점 선물 코너 가기
              </button>
            </div>
          ) : (
            <>
              <div className="rt-hg-grid" data-testid="home-gift-grid">
                {ownedGifts.map(({ gift, owned }) => {
                  const isSelected = selectedEntry?.gift.id === gift.id;
                  const isRing = gift.id === RING_ITEM_ID;
                  const knownTier = getKnownGiftReaction(saveData?.giftLog, companionId, gift.id);
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      data-testid={`home-gift-item-${gift.id}`}
                      data-sfx="none"
                      aria-pressed={isSelected}
                      className={`rt-step rt-hg-card ${isRing ? 'rt-hg-card--ring' : ''} ${
                        isSelected ? 'is-sel' : ''
                      }`.trim()}
                      onClick={() => {
                        playUiSfx('tap');
                        setSelectedGiftId(gift.id);
                      }}
                    >
                      <span className="rt-hg-card__cnt">×{owned}</span>
                      {isRing && married ? (
                        <WeddingRingStamp
                          className="rt-hg-card__stamp"
                          testId="home-gift-stamp-g_ring"
                        />
                      ) : knownTier ? (
                        <img
                          src={getGiftStampUrl(knownTier)}
                          alt=""
                          className="rt-shop-pixel-icon rt-hg-card__stamp"
                          data-testid={`home-gift-stamp-${gift.id}`}
                          data-reaction-tier={knownTier}
                        />
                      ) : (
                        <span
                          className="rt-hg-card__q"
                          aria-label="반응 미확인"
                          data-testid={`home-gift-unknown-${gift.id}`}
                        >
                          ?
                        </span>
                      )}
                      <img
                        src={getShopIconUrl(gift.iconFile)}
                        alt=""
                        className="rt-shop-pixel-icon rt-hg-card__img"
                      />
                      <span className="rt-hg-card__name">{gift.name}</span>
                    </button>
                  );
                })}
              </div>

              {selectedEntry && (
                <div className="rt-hg-foot">
                  <div className="rt-hg-foot__info">
                    <strong>{selectedEntry.gift.name}</strong>
                    <span>{selectedEntry.gift.description}</span>
                  </div>
                  <button
                    type="button"
                    disabled={ringAlreadyMarried}
                    className={`rt-step rt-hg-give-btn ${
                      ringAlreadyMarried
                        ? 'is-limit'
                        : isRingSelected
                          ? 'is-ring'
                          : remainingToday <= 0
                            ? 'is-limit'
                            : ''
                    }`.trim()}
                    data-testid="home-gift-give-btn"
                    data-already-married={ringAlreadyMarried ? 'true' : undefined}
                    data-sfx="none"
                    onClick={() => void onGiveGift(selectedEntry.gift.id)}
                  >
                    {ringAlreadyMarried ? '결혼 완료 ♥' : '주기 ♥'}
                  </button>
                </div>
              )}

              <p className="rt-hg-subnote" data-testid="home-gift-subnote">
                {ringAlreadyMarried
                  ? '이미 결혼한 동료에게는 다시 줄 수 없어요.'
                  : isRingSelected
                    ? '결혼반지는 하루 횟수 제한과 무관해요.'
                    : `오늘 남은 호감도 변동 ${remainingToday} / ${GIFT_DAILY_LIMIT} · 자정에 초기화됩니다`}
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export interface HomeGiftNotebookModalProps {
  open: boolean;
  initialCompanionId: CompanionId;
  unlockedCompanions: readonly CompanionId[];
  saveData: SaveData | null;
  onClose: () => void;
}

export function HomeGiftNotebookModal({
  open,
  initialCompanionId,
  unlockedCompanions,
  saveData,
  onClose,
}: HomeGiftNotebookModalProps) {
  const visibleCompanions = useMemo(() => {
    const set = new Set<CompanionId>(unlockedCompanions);
    set.add(initialCompanionId);
    return COMPANION_ORDER.filter((id) => set.has(id));
  }, [unlockedCompanions, initialCompanionId]);

  const [activeCompId, setActiveCompId] = useState<CompanionId>(initialCompanionId);

  useEffect(() => {
    if (open) {
      setActiveCompId(initialCompanionId);
    }
  }, [open, initialCompanionId]);

  if (!open) return null;

  const married = isCompanionMarried(saveData?.marriage, activeCompId);
  const progress = getGiftNotebookProgress(saveData?.giftLog, activeCompId, saveData?.marriage);

  return (
    <div
      className="rt-hg-backdrop rt-hg-backdrop--center"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playUiSfx('tap');
          onClose();
        }
      }}
    >
      <section
        className="rt-step rt-hg-diary"
        role="dialog"
        aria-modal="true"
        aria-label="선물 수첩"
        data-testid="home-gift-notebook"
      >
        <div className="rt-step rt-hg-diary__body">
          <div className="rt-hg-diary__rings" aria-hidden="true">
            {Array.from({ length: 10 }, (_, idx) => (
              <i key={`ring-${idx}`} />
            ))}
          </div>

          <header className="rt-hg-diary__head">
            <div>
              <small>GIFT NOTEBOOK</small>
              <h2>선물 수첩</h2>
            </div>
            <button
              type="button"
              className="rt-step rt-hg-close-btn"
              aria-label="선물 수첩 닫기"
              data-testid="home-notebook-close-btn"
              data-sfx="none"
              onClick={() => {
                playUiSfx('tap');
                onClose();
              }}
            >
              ×
            </button>
          </header>

          <div
            className="rt-hg-ctabs"
            role="tablist"
            aria-label="동료 선택"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, visibleCompanions.length)}, 1fr)` }}
          >
            {visibleCompanions.map((id) => {
              const isActive = id === activeCompId;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`home-notebook-tab-${id}`}
                  data-sfx="none"
                  className={`rt-step rt-hg-ctab ${isActive ? 'is-active' : ''}`.trim()}
                  style={{ '--cc': COMPANION_COLORS[id] } as CSSProperties}
                  onClick={() => {
                    playUiSfx('tap');
                    setActiveCompId(id);
                  }}
                >
                  <img
                    src={getCompanionDotUrl(id)}
                    alt=""
                    className="rt-shop-pixel-icon rt-hg-ctab__dot"
                  />
                  <span>{COMPANION_NAMES[id]}</span>
                </button>
              );
            })}
          </div>

          <div className="rt-hg-nb-grid" data-testid="home-notebook-grid">
            {SHOP_GIFTS.map((gift) => {
              const isRing = gift.id === RING_ITEM_ID;
              const knownTier = getKnownGiftReaction(saveData?.giftLog, activeCompId, gift.id);
              const known = isRing ? married : knownTier !== null;
              return (
                <div
                  key={gift.id}
                  className={`rt-step rt-hg-ncell ${isRing ? 'rt-hg-ncell--ring' : ''} ${
                    known ? '' : 'is-unknown'
                  }`.trim()}
                  data-testid={`home-notebook-cell-${gift.id}`}
                  data-known={known ? 'true' : 'false'}
                >
                  {isRing && married ? (
                    <WeddingRingStamp
                      className="rt-hg-ncell__stamp"
                      testId="home-notebook-ring-stamp"
                    />
                  ) : known && knownTier ? (
                    <img
                      src={getGiftStampUrl(knownTier)}
                      alt=""
                      className="rt-shop-pixel-icon rt-hg-ncell__stamp"
                      data-reaction-tier={knownTier}
                    />
                  ) : (
                    <span className="rt-hg-ncell__q" aria-hidden="true">
                      ?
                    </span>
                  )}
                  <img
                    src={getShopIconUrl(gift.iconFile)}
                    alt={known ? gift.name : '미발견 선물'}
                    className="rt-shop-pixel-icon rt-hg-ncell__img"
                  />
                  <span className="rt-hg-ncell__name">{known ? gift.name : '???'}</span>
                </div>
              );
            })}
          </div>

          <p className="rt-hg-diary__hint">직접 건네 본 선물의 반응이 수첩에 도장으로 남습니다.</p>

          <footer className="rt-hg-diary__foot">
            <div className="rt-hg-diary__prog" data-testid="home-notebook-progress">
              알아낸 취향 <em>{progress.discovered} / {progress.total}</em>
            </div>
            {progress.complete ? (
              <span className="rt-step rt-hg-complete-seal" data-testid="home-notebook-complete">
                ★ COMPLETE
              </span>
            ) : (
              <div className="rt-hg-legend" aria-hidden="true">
                <img src={getGiftStampUrl('love')} alt="" className="rt-shop-pixel-icon" />
                <img src={getGiftStampUrl('like')} alt="" className="rt-shop-pixel-icon" />
                <img src={getGiftStampUrl('neutral')} alt="" className="rt-shop-pixel-icon" />
                <img src={getGiftStampUrl('dislike')} alt="" className="rt-shop-pixel-icon" />
              </div>
            )}
          </footer>
        </div>
      </section>
    </div>
  );
}

export interface HomeWeddingCutsceneProps {
  companionId: CompanionId | null;
  onComplete: (companionId: CompanionId) => void | Promise<void>;
}

/** 결혼반지 이벤트 컷씬 재생기 (data/story/wedding_<id>.json + 기존 DialogBox 사용) */
export function HomeWeddingCutscene({ companionId, onComplete }: HomeWeddingCutsceneProps) {
  const [lineIndex, setLineIndex] = useState(0);

  useEffect(() => {
    setLineIndex(0);
  }, [companionId]);

  if (!companionId) return null;

  const script = getWeddingScript(companionId);
  const lines = script?.lines ?? [];
  const currentLine = lines[lineIndex] ?? lines[lines.length - 1];
  const companionName = COMPANION_NAMES[companionId];
  const companionColor = COMPANION_COLORS[companionId];
  const bgUrl = getHomeIllustrationUrl(companionId, 1);

  if (!currentLine) {
    return null;
  }

  const meta = getSpeakerMeta(currentLine.speaker);

  const handleAdvance = () => {
    playUiSfx('tap');
    if (lineIndex + 1 >= lines.length) {
      void onComplete(companionId);
      return;
    }
    setLineIndex((prev) => prev + 1);
  };

  return (
    <div
      className="rt-hg-wedding"
      role="dialog"
      aria-modal="true"
      aria-label={`${companionName} 결혼 이벤트`}
      data-testid="wedding-cutscene"
      data-line-index={lineIndex}
      style={{ '--rt-wedding-accent': companionColor } as CSSProperties}
    >
      {bgUrl && <img src={bgUrl} alt="" className="rt-hg-wedding__bg" aria-hidden="true" />}
      <div className="rt-hg-wedding__veil" aria-hidden="true" />
      <div className="rt-hg-wedding__glow" aria-hidden="true" />

      <header className="rt-hg-wedding__top">
        <span className="rt-step rt-arcade rt-hg-wedding__badge">♥ WEDDING</span>
        <span className="rt-step rt-arcade rt-hg-wedding__count" data-testid="wedding-cutscene-count">
          {lineIndex + 1}/{lines.length}
        </span>
      </header>

      <div className="rt-hg-wedding__ring-stage" aria-hidden="true">
        <div className="rt-step rt-hg-wedding__ring-orb">
          <img src={getShopIconUrl('g_ring.png')} alt="" className="rt-shop-pixel-icon" />
        </div>
      </div>

      <div className="rt-hg-wedding__bottom">
        <DialogBox
          key={`wedding-${companionId}-${lineIndex}`}
          speakerName={meta.name ?? undefined}
          speakerColor={meta.color}
          tone={meta.tone}
          metaLabel={`PROMISE · ${companionId.toUpperCase()}`}
          text={currentLine.text}
          onNext={handleAdvance}
        />
      </div>
    </div>
  );
}

export interface ActiveGiftReaction {
  id: number;
  giftId: string;
  giftIconUrl: string;
  limited: boolean;
  refused?: boolean;
  tier?: GiftReactionTier;
  delta: number;
  newlyRecorded: boolean;
}

export function buildActiveGiftReaction(
  outcome: Extract<GiveGiftOutcome, { ok: true }>,
): ActiveGiftReaction {
  const tier =
    outcome.limited || outcome.refused ? undefined : outcome.married ? 'love' : outcome.tier;
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    giftId: outcome.giftId,
    giftIconUrl: getShopIconUrl(`${outcome.giftId}.png`),
    limited: outcome.limited,
    refused: Boolean(outcome.refused),
    tier,
    delta: outcome.delta,
    newlyRecorded: outcome.newlyRecorded,
  };
}

export function HomeGiftReactionOverlay({
  reaction,
}: {
  reaction: ActiveGiftReaction | null;
}) {
  if (!reaction || reaction.refused) return null;

  const tier = reaction.tier;
  return (
    <div
      key={reaction.id}
      className={`rt-hg-rx ${tier ? `rt-hg-rx--${tier}` : 'rt-hg-rx--limit'}`}
      aria-live="polite"
      data-testid="home-gift-reaction"
      data-reaction-tier={tier ?? 'limit'}
    >
      {reaction.newlyRecorded && tier && (
        <div className="rt-step rt-hg-rx__toast" data-testid="gift-notebook-recorded-toast">
          <img src={getGiftStampUrl(tier)} alt="" className="rt-shop-pixel-icon" />
          <span>수첩에 기록됨</span>
        </div>
      )}

      {tier && (
        <div className="rt-hg-rx__burst" aria-hidden="true">
          <img
            src={getGiftStampUrl(tier)}
            alt=""
            className="rt-shop-pixel-icon rt-hg-rx__main-stamp"
          />
          {tier === 'love' && (
            <>
              <img
                src={getGiftStampUrl('like')}
                alt=""
                className="rt-shop-pixel-icon rt-hg-rx__mini rt-hg-rx__mini--tl"
              />
              <img
                src={getGiftStampUrl('like')}
                alt=""
                className="rt-shop-pixel-icon rt-hg-rx__mini rt-hg-rx__mini--tr"
              />
              <img
                src={getGiftStampUrl('neutral')}
                alt=""
                className="rt-shop-pixel-icon rt-hg-rx__mini rt-hg-rx__mini--bl"
              />
              <img
                src={getGiftStampUrl('neutral')}
                alt=""
                className="rt-shop-pixel-icon rt-hg-rx__mini rt-hg-rx__mini--br"
              />
            </>
          )}
        </div>
      )}

      <div className="rt-hg-rx__trail" aria-hidden="true" />
      <div className="rt-step rt-hg-rx__gift-orb" aria-hidden="true">
        <img src={reaction.giftIconUrl} alt="" className="rt-shop-pixel-icon" />
      </div>
    </div>
  );
}
