import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  DEFAULT_APPEARANCE_ID,
  getAllAppearances,
  getAppearanceStandingUrl,
  normalizeAppearanceId,
  type SaveData,
} from '@/services';
import { CyberBackground, useToast } from '@/ui/components';
import { playUiSfx } from '@/app/audio';
import { getReducedMotionPreferred } from '@/app/transitions';
import type { RoutePath } from '@/app/router';

export interface WardrobeScreenProps {
  saveData: SaveData | null;
  onSelectAppearance: (appearanceId: string) => void | Promise<void>;
  onNavigate: (route: RoutePath) => void;
}

const SWIPE_THRESHOLD_PX = 40;

const PIXEL_CHEVRON = (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M8 1h2v2H8v2H6v2H4V5h2V3h2zM4 7h2v2h2v2h2v2H8v-2H6V9H4z" fill="#3DF2FF" />
  </svg>
);

export function WardrobeScreen({
  saveData,
  onSelectAppearance,
  onNavigate,
}: WardrobeScreenProps) {
  const { showToast } = useToast();
  const appearances = getAllAppearances();
  const equippedId = normalizeAppearanceId(saveData?.wardrobe.appearanceId ?? DEFAULT_APPEARANCE_ID);

  const [index, setIndex] = useState<number>(() => {
    const found = appearances.findIndex((item) => item.id === equippedId);
    return found >= 0 ? found : 0;
  });
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const swipeStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const syncedEquippedRef = useRef<string>(equippedId);

  useEffect(() => {
    if (syncedEquippedRef.current === equippedId) return;
    syncedEquippedRef.current = equippedId;
    const found = appearances.findIndex((item) => item.id === equippedId);
    if (found >= 0) {
      setIndex(found);
    }
  }, [appearances, equippedId]);

  const count = appearances.length;
  const current = appearances[index] ?? appearances[0]!;
  const isEquipped = current.id === equippedId;
  const standingUrl = getAppearanceStandingUrl(current.id);
  const imageMissing = Boolean(failedImages[current.id]);
  const counterLabel = `${String(index + 1).padStart(2, '0')}/${String(count).padStart(2, '0')}`;

  const goPrev = useCallback(() => {
    setIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    setIndex((prev) => (prev + 1) % count);
  }, [count]);

  const handleSelectCurrent = useCallback(async () => {
    if (isEquipped || saving) return;
    setSaving(true);
    try {
      await onSelectAppearance(current.id);
      showToast('외형을 바꿨어요', 'success');
    } finally {
      setSaving(false);
    }
  }, [current.id, isEquipped, onSelectAppearance, saving, showToast]);

  // PC 키보드: ←/→ 넘김, Space/Enter 선택
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
        return;
      }
      if (event.code === 'Space' || event.key === 'Enter') {
        if (target && target.tagName === 'BUTTON') return;
        event.preventDefault();
        void handleSelectCurrent();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext, handleSelectCurrent]);

  const handleStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeStartRef.current !== null) return;
    swipeStartRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  };

  const handleStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    swipeStartRef.current = null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
  };

  const handleStagePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeStartRef.current?.pointerId === event.pointerId) {
      swipeStartRef.current = null;
    }
  };

  return (
    <main className="rt-wardrobe" aria-label="옷장 화면">
      <CyberBackground />

      <header className="rt-wardrobe__topbar">
        <button
          type="button"
          className="rt-step rt-glass rt-press rt-wardrobe__back"
          aria-label="뒤로"
          data-sfx="none"
          onClick={() => {
            if (getReducedMotionPreferred()) {
              playUiSfx('back');
            }
            onNavigate('/home');
          }}
        >
          {PIXEL_CHEVRON}
        </button>

        <h1 className="rt-wardrobe__title rt-glitch-text">옷장</h1>

        <span className="rt-arcade rt-wardrobe__eyebrow">SELECT SKIN</span>
      </header>

      <section
        className="rt-wardrobe__stage"
        aria-label="루시드 외형 미리보기"
        data-testid="wardrobe-stage"
        data-appearance-id={current.id}
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
      >
        <button
          type="button"
          className="rt-step rt-glass rt-press rt-wardrobe__arrow rt-wardrobe__arrow--prev"
          aria-label="이전 외형"
          onClick={goPrev}
        >
          {PIXEL_CHEVRON}
        </button>

        <div className="rt-wardrobe__chamber-drop">
          <div className="rt-step rt-holo rt-wardrobe__chamber-holo">
            <div className="rt-step rt-wardrobe__chamber">
              <div className="rt-wardrobe__beam" aria-hidden="true" />
              <div className="rt-wardrobe__pad" aria-hidden="true" />

              <div className="rt-wardrobe__figure-wrap">
                {!imageMissing ? (
                  <img
                    key={current.id}
                    src={standingUrl}
                    alt={`루시드 ${current.name} 스탠딩`}
                    className="rt-wardrobe__standing"
                    data-testid="wardrobe-standing-img"
                    draggable={false}
                    onError={() =>
                      setFailedImages((prev) =>
                        prev[current.id] ? prev : { ...prev, [current.id]: true },
                      )
                    }
                  />
                ) : (
                  <div
                    className="rt-wardrobe__placeholder"
                    data-testid="wardrobe-standing-placeholder"
                  >
                    <svg
                      width="88"
                      height="156"
                      viewBox="0 0 96 168"
                      fill="currentColor"
                      className="rt-wardrobe__silhouette"
                      aria-hidden="true"
                    >
                      <circle cx="48" cy="34" r="24" />
                      <path d="M28 66c0-5 9-9 20-9s20 4 20 9l8 46c1 5-3 9-8 9h-6l-2 36c0 4-3 7-7 7h-10c-4 0-7-3-7-7l-2-36h-6c-5 0-9-4-8-9l8-46z" />
                    </svg>
                    <span className="rt-step rt-glass rt-wardrobe__placeholder-badge">
                      그림 준비 중
                    </span>
                  </div>
                )}
              </div>

              <div className="rt-wardrobe__crt" aria-hidden="true" />

              <span className="rt-arcade rt-wardrobe__counter" aria-live="polite">
                {counterLabel}
              </span>

              {isEquipped && <span className="rt-step rt-wardrobe__equipped-tag">착용 중</span>}

              <span className="rt-arcade rt-wardrobe__skin-id" aria-hidden="true">
                SKIN_ID
                <br />
                {current.id.toUpperCase()}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="rt-step rt-glass rt-press rt-wardrobe__arrow rt-wardrobe__arrow--next"
          aria-label="다음 외형"
          onClick={goNext}
        >
          <span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>{PIXEL_CHEVRON}</span>
        </button>
      </section>

      <footer className="rt-wardrobe__footer">
        <div className="rt-wardrobe__info">
          <strong className="rt-wardrobe__name" data-testid="wardrobe-appearance-name">
            {current.name}
          </strong>
          {current.description && <p className="rt-wardrobe__desc">{current.description}</p>}
          <div className="rt-wardrobe__dots" role="tablist" aria-label="외형 순서">
            {appearances.map((item, idx) => {
              const active = idx === index;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`${idx + 1}번 ${item.name}`}
                  className={`rt-wardrobe__dot ${active ? 'rt-wardrobe__dot--active' : ''}`.trim()}
                  onClick={() => setIndex(idx)}
                />
              );
            })}
          </div>
        </div>

        <div className={`rt-wardrobe__cta-wrap ${!isEquipped ? 'rt-wardrobe__cta-wrap--active' : ''}`.trim()}>
          <button
            type="button"
            className={`rt-step rt-press rt-wardrobe__cta ${isEquipped ? 'rt-wardrobe__cta--equipped rt-glass' : ''}`.trim()}
            disabled={isEquipped || saving}
            onClick={() => void handleSelectCurrent()}
          >
            {!isEquipped && (
              <span className="rt-arcade rt-wardrobe__cta-play" aria-hidden="true">
                ▶
              </span>
            )}
            <span>{isEquipped ? '착용 중' : '이 외형으로'}</span>
          </button>
        </div>
      </footer>
    </main>
  );
}
