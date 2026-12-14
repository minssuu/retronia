import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  DEFAULT_APPEARANCE_ID,
  getAllAppearances,
  getAppearanceStandingUrl,
  normalizeAppearanceId,
  type SaveData,
} from '@/services';
import { Button, useToast } from '@/ui/components';
import type { RoutePath } from '@/app/router';

export interface WardrobeScreenProps {
  saveData: SaveData | null;
  onSelectAppearance: (appearanceId: string) => void | Promise<void>;
  onNavigate: (route: RoutePath) => void;
}

const SWIPE_THRESHOLD_PX = 40;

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

  // 세이브가 비동기 로드되어 equippedId가 바뀐 직후 아직 사용자가 넘기지 않았으면 현재 착용 외형으로 동기화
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
        // 버튼에 포커스가 있을 때 Enter/Space는 기본 버튼 클릭으로 처리 (중복 실행 방지)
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
      <header className="rt-wardrobe__topbar">
        <button
          type="button"
          className="rt-wardrobe__back rt-glass rt-press"
          aria-label="뒤로"
          onClick={() => onNavigate('/home')}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>

        <h1 className="rt-wardrobe__title">옷장</h1>

        <span className="rt-wardrobe__counter rt-glass rt-mono" aria-live="polite">
          {index + 1}/{count}
        </span>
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
        <div className="rt-wardrobe__glow" aria-hidden="true" />
        <span className="rt-hud-corner rt-hud-corner--tl rt-wardrobe__corner" aria-hidden="true" />
        <span className="rt-hud-corner rt-hud-corner--tr rt-wardrobe__corner" aria-hidden="true" />
        <span className="rt-hud-corner rt-hud-corner--bl rt-wardrobe__corner" aria-hidden="true" />
        <span className="rt-hud-corner rt-hud-corner--br rt-wardrobe__corner" aria-hidden="true" />

        <button
          type="button"
          className="rt-wardrobe__arrow rt-wardrobe__arrow--prev rt-glass rt-press"
          aria-label="이전 외형"
          onClick={goPrev}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>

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
                setFailedImages((prev) => (prev[current.id] ? prev : { ...prev, [current.id]: true }))
              }
            />
          ) : (
            <div
              className="rt-wardrobe__placeholder rt-glass"
              data-testid="wardrobe-standing-placeholder"
            >
              <svg
                width="96"
                height="168"
                viewBox="0 0 96 168"
                fill="currentColor"
                className="rt-wardrobe__silhouette"
                aria-hidden="true"
              >
                <circle cx="48" cy="34" r="24" />
                <path d="M28 66c0-5 9-9 20-9s20 4 20 9l8 46c1 5-3 9-8 9h-6l-2 36c0 4-3 7-7 7h-10c-4 0-7-3-7-7l-2-36h-6c-5 0-9-4-8-9l8-46z" />
              </svg>
              <span className="rt-wardrobe__placeholder-badge rt-glass">그림 준비 중</span>
            </div>
          )}
        </div>

        <button
          type="button"
          className="rt-wardrobe__arrow rt-wardrobe__arrow--next rt-glass rt-press"
          aria-label="다음 외형"
          onClick={goNext}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </section>

      <footer className="rt-wardrobe__footer">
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

        <div className="rt-wardrobe__info">
          <div className="rt-wardrobe__name-row">
            <strong className="rt-wardrobe__name" data-testid="wardrobe-appearance-name">
              {current.name}
            </strong>
            {isEquipped && <span className="rt-wardrobe__equipped-pill rt-glass">착용 중</span>}
          </div>
          {current.description && (
            <p className="rt-wardrobe__desc">{current.description}</p>
          )}
        </div>

        <Button
          variant={isEquipped ? 'default' : 'primary'}
          size="lg"
          fullWidth
          disabled={isEquipped || saving}
          className="rt-press"
          onClick={() => void handleSelectCurrent()}
        >
          {isEquipped ? '착용 중' : '이 외형으로'}
        </Button>
      </footer>
    </main>
  );
}
