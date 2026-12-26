import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  HOME_ILLUST_STAGES,
  getHomeIllustrationUrl,
  getShopIconUrl,
  getSpeakerMeta,
  getWeddingIllustrationUrl,
  getWeddingScript,
  hasHomeIllustration,
} from '@/services';
import { DialogBox } from '@/ui/components';
import { COMPANION_NAMES, type CompanionId } from '@/ui/tokens';
import { playUiSfx } from '@/app/audio';
import { WEDDING_ART_WIDTH, WEDDING_SCENES } from './weddingScenes';
import { createPetalSprites, drawWeddingFx, type WeddingPetalSprite } from './weddingFx';
import { createWeddingTimeline, getWeddingStage, type WeddingFrame } from './weddingTimeline';

/** 고백 중(원래 곡 유지) → 암전(소리 끔) → 공개(웨딩 곡) → 끝(원래 곡으로) */
export type WeddingBgmPhase = 'silent' | 'reveal' | 'off';

export interface HomeWeddingCutsceneProps {
  companionId: CompanionId | null;
  /** 카드에 적을 결혼 날짜 (없으면 오늘) */
  marriedAt?: string | null;
  /** 이미 본 장면 다시 보기: 처음부터 건너뛰기를 보여 준다 */
  replay?: boolean;
  /** 기념 카드가 나올 때 1회. 결혼을 저장하고 성공 여부를 돌려준다 */
  onUnlock?: (companionId: CompanionId) => boolean | Promise<boolean>;
  onSetHome: (companionId: CompanionId) => void | Promise<void>;
  onClose: () => void;
  onBgmPhase?: (phase: WeddingBgmPhase) => void;
}

/** 초점이 덜 맞은 듯한 그림: 조금씩 어긋나게 겹쳐 평균을 낸다 (아이폰에서도 되는 방식) */
function paintSoftArt(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  let count = 0;
  for (let y = -2; y <= 2; y++) {
    for (let x = -2; x <= 2; x++) {
      if (x * x + y * y > 5) continue;
      count += 1;
      ctx.globalAlpha = 1 / count;
      ctx.drawImage(image, x, y, canvas.width, canvas.height);
    }
  }
  ctx.globalAlpha = 1;
}

const NO_LINES: string[] = [];

type Stage = 'intro' | 'proposal' | 'cinema' | 'card';

const INTRO_MS = 2400;
const SKIP_HINT_MS = 2600;
const SKIP_OUT_SEC = 0.25;
const SKIP_IN_SEC = 0.6;
/** 그림을 못 받아도 암전에서 영원히 멈추지 않게 하는 한계 */
const ART_WAIT_SEC = 8;

/** 홈 일러스트가 아직 없는 동료의 고백 장면 배경 */
const FALLBACK_BACKDROP: Partial<Record<CompanionId, { file: string; position: string }>> = {
  tilt: { file: 'assets/ui/world/card_tilt.webp', position: '78% center' },
};

/** 고백 장면 배경: 지문(천문대·네온 옥상 등)과 맞는, 그 동료의 가장 높은 호감도 일러스트 */
function getBackdrop(id: CompanionId) {
  const top = [...HOME_ILLUST_STAGES].reverse().find((stage) => hasHomeIllustration(id, stage));
  const url = top ? getHomeIllustrationUrl(id, top) : null;
  if (url) return { url, position: undefined };
  const fallback = FALLBACK_BACKDROP[id];
  if (!fallback) return null;
  const base = import.meta.env.BASE_URL || '/';
  return {
    url: `${base.endsWith('/') ? base : `${base}/`}${fallback.file}`,
    position: fallback.position,
  };
}

function formatWeddingDate(iso: string | null | undefined): string {
  const parsed = iso ? new Date(iso) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

/** 여러 줄로 나뉜 첫 서약이 앞줄부터 차례로 드러나게 한다 */
function getLineReveal(lines: readonly string[], index: number, reveal: number): number {
  const lengths = lines.map((line) => Array.from(line).length);
  const total = lengths.reduce((sum, n) => sum + n, 0) || 1;
  const before = lengths.slice(0, index).reduce((sum, n) => sum + n, 0) / total;
  const span = (lengths[index] ?? 1) / total;
  return Math.max(0, Math.min(1, (reveal - before) / span));
}

/**
 * 결혼 컷씬: 홈 화면이 밤으로 가라앉고(고백, 탭으로 진행)
 * → 암전 → 웨딩 일러스트 공개 → 서약 → 기념 카드로 이어진다.
 */
export function HomeWeddingCutscene(props: HomeWeddingCutsceneProps) {
  if (!props.companionId) return null;
  return <WeddingCutsceneScene key={props.companionId} {...props} companionId={props.companionId} />;
}

function WeddingCutsceneScene({
  companionId,
  marriedAt,
  replay = false,
  onUnlock,
  onSetHome,
  onClose,
  onBgmPhase,
}: HomeWeddingCutsceneProps & { companionId: CompanionId }) {
  const [stage, setStage] = useState<Stage>('intro');
  const [lineIndex, setLineIndex] = useState(0);
  const [skipHint, setSkipHint] = useState(false);
  const [unlocked, setUnlocked] = useState(replay);

  const script = useMemo(() => getWeddingScript(companionId), [companionId]);
  const lines = script?.lines ?? [];
  const vow1 = script?.vow?.[0]?.lines ?? NO_LINES;
  const vow2 = script?.vow?.[1]?.lines.join(' ') ?? '';
  const scene = WEDDING_SCENES[companionId];
  const timeline = useMemo(() => createWeddingTimeline(scene, vow2), [scene, vow2]);
  const [backdrop] = useState(() => getBackdrop(companionId));
  const [dateLabel] = useState(() => formatWeddingDate(marriedAt));
  const name = COMPANION_NAMES[companionId];

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const artBoxRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLImageElement>(null);
  const softRef = useRef<HTMLCanvasElement>(null);
  const blackoutRef = useRef<HTMLDivElement>(null);
  const vignetteRef = useRef<HTMLDivElement>(null);
  const vowRef = useRef<HTMLDivElement>(null);
  const vowShadeRef = useRef<HTMLDivElement>(null);
  const vowLine1Ref = useRef<HTMLParagraphElement>(null);
  const vowLine2Ref = useRef<HTMLParagraphElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const cardUiRef = useRef<HTMLDivElement>(null);

  const artReadyRef = useRef(false);
  const skipAtRef = useRef<number | null>(null);
  const unlockCalledRef = useRef(false);
  const callbacksRef = useRef({ onUnlock, onBgmPhase });
  callbacksRef.current = { onUnlock, onBgmPhase };

  useEffect(() => {
    if (stage !== 'intro') return;
    const timer = setTimeout(() => setStage('proposal'), INTRO_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  useEffect(() => {
    if (!skipHint) return;
    const timer = setTimeout(() => setSkipHint(false), SKIP_HINT_MS);
    return () => clearTimeout(timer);
  }, [skipHint]);

  useEffect(() => () => callbacksRef.current.onBgmPhase?.('off'), []);

  // 화면 크기에 맞춘 단위(--wu = 1080 기준 1px)와 캔버스 해상도
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const spritesRef = useRef<WeddingPetalSprite[]>([]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const width = root.clientWidth || 360;
      const height = root.clientHeight || 640;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      sizeRef.current = { width, height, dpr };
      const { unit, x, y } = getWeddingStage(width, height);
      root.style.setProperty('--wu', `${unit}px`);
      root.style.setProperty('--wed-x', `${x}px`);
      root.style.setProperty('--wed-y', `${y}px`);
      const canvas = canvasRef.current;
      if (canvas) {
        const fxDpr = Math.min(2, dpr);
        canvas.width = Math.round(width * fxDpr);
        canvas.height = Math.round(height * fxDpr);
        spritesRef.current = createPetalSprites(timeline.petals, scene, unit * fxDpr);
      }
      // 그림 원본 화소에 맞춘 크기로 올려 두면, 확대해도 흐려지지 않고 메모리도 원본만큼만 쓴다
      for (const el of [artRef.current, softRef.current]) {
        if (el) el.style.width = `${WEDDING_ART_WIDTH / dpr}px`;
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [scene, timeline]);

  const playing = stage === 'cinema' || stage === 'card';
  useEffect(() => {
    if (!playing) return;
    const ctx = canvasRef.current?.getContext('2d') ?? null;
    const { marks } = timeline;
    let raf = 0;
    let time = 0;
    let waited = 0;
    let last: number | null = null;
    let revealed = false;
    let cardShown = false;
    let skipFrom: number | null = null;
    let shownChars = -1;

    callbacksRef.current.onBgmPhase?.('silent');

    const apply = (f: WeddingFrame, veil: number) => {
      const { width, dpr } = sizeRef.current;
      const show = (el: HTMLElement | null, opacity: number) => {
        if (!el) return;
        el.style.opacity = opacity.toFixed(4);
        el.style.visibility = opacity > 0.001 ? 'visible' : 'hidden';
      };
      show(blackoutRef.current, Math.max(f.blackout, veil));

      const box = artBoxRef.current;
      const art = artRef.current;
      if (box && art) {
        box.style.visibility = f.artVisible ? 'visible' : 'hidden';
        box.style.transform = `translate3d(${f.rect.x}px, ${f.rect.y}px, 0)`;
        box.style.width = `${f.rect.width}px`;
        box.style.height = `${f.rect.height}px`;
        const place = `translate3d(${f.art.x}px, ${f.art.y}px, 0) scale(${f.art.scale * dpr})`;
        art.style.transform = place;
        const soft = softRef.current;
        if (soft) {
          soft.style.display = f.soft > 0.001 ? 'block' : 'none';
          soft.style.opacity = f.soft.toFixed(4);
          soft.style.transform = place;
        }
      }

      show(vignetteRef.current, f.vow.vignette);
      show(vowRef.current, f.vow.shade > 0 ? 1 : 0);
      show(vowShadeRef.current, f.vow.shade);
      const line1 = vowLine1Ref.current;
      if (line1) {
        line1.style.opacity = f.vow.line1Opacity.toFixed(4);
        Array.from(line1.children).forEach((child, i) => {
          const hidden = (1 - getLineReveal(vow1, i, f.vow.line1Reveal)) * 100;
          (child as HTMLElement).style.clipPath = `inset(-20% ${hidden.toFixed(2)}% -20% 0)`;
        });
      }
      const line2 = vowLine2Ref.current;
      if (line2) {
        line2.style.opacity = f.vow.line2Opacity.toFixed(4);
        if (shownChars !== f.vow.line2Chars) {
          shownChars = f.vow.line2Chars;
          line2.textContent = Array.from(vow2).slice(0, shownChars).join('');
        }
      }

      show(backdropRef.current, f.card.active ? f.card.backdrop : 0);
      show(cardRef.current, f.card.active ? f.card.frame : 0);
      show(captionRef.current, f.card.active ? f.card.caption : 0);
      const ui = cardUiRef.current;
      show(ui, f.card.ui);
      if (ui) ui.style.setProperty('--wed-rise', `${((1 - f.card.ui) * width * 0.015).toFixed(2)}px`);

      if (ctx) drawWeddingFx(ctx, scene, f, spritesRef.current, Math.min(2, dpr));
    };

    const tick = (now: number) => {
      const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;

      let veil = 0;
      if (skipAtRef.current !== null) {
        if (skipFrom === null) skipFrom = now;
        const elapsed = (now - skipFrom) / 1000;
        if (elapsed < SKIP_OUT_SEC) {
          veil = elapsed / SKIP_OUT_SEC;
        } else {
          veil = Math.max(0, 1 - (elapsed - SKIP_OUT_SEC) / SKIP_IN_SEC);
          time = Math.max(time, marks.card);
        }
      }

      let next = time + dt;
      if (next >= marks.reveal && time < marks.reveal && !artReadyRef.current && waited < ART_WAIT_SEC) {
        waited += dt;
        next = time;
      }
      time = next;

      if (time >= marks.reveal && !revealed) {
        revealed = true;
        callbacksRef.current.onBgmPhase?.('reveal');
      }
      if (time >= marks.card && !unlockCalledRef.current) {
        unlockCalledRef.current = true;
        const save = callbacksRef.current.onUnlock;
        if (save) {
          void Promise.resolve(save(companionId)).then((ok) => {
            if (ok) setUnlocked(true);
          });
        }
      }
      if (time >= marks.cardUi && !cardShown) {
        cardShown = true;
        setStage('card');
      }

      const { width, height } = sizeRef.current;
      apply(timeline.evaluate(time, width, height), veil);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, timeline, scene, companionId, vow1, vow2]);

  const currentLine = lines[Math.min(lineIndex, lines.length - 1)];
  const meta = currentLine ? getSpeakerMeta(currentLine.speaker) : null;

  const handleAdvance = () => {
    playUiSfx('tap');
    if (lineIndex + 1 >= lines.length) setStage('cinema');
    else setLineIndex((prev) => prev + 1);
  };

  const handleSkip = () => {
    playUiSfx('tap');
    setSkipHint(false);
    skipAtRef.current = 1;
    if (stage !== 'card') setStage('cinema');
  };

  const handleRootClick = () => {
    if (stage === 'intro') setStage('proposal');
    else if (stage === 'cinema' && skipAtRef.current === null) setSkipHint(true);
  };

  const showSkip =
    stage === 'cinema' ? skipHint : replay && (stage === 'intro' || stage === 'proposal');

  return (
    <div
      ref={rootRef}
      className="rt-wed"
      role="dialog"
      aria-modal="true"
      aria-label={`${name} 결혼 이벤트`}
      data-testid="wedding-cutscene"
      data-stage={stage}
      data-line-index={lineIndex}
      data-sfx="none"
      style={{ '--wed-night': scene.night } as CSSProperties}
      onClick={handleRootClick}
    >
      <div className="rt-wed__home" aria-hidden="true">
        {backdrop && (
          <img
            src={backdrop.url}
            alt=""
            className="rt-wed__home-img"
            style={backdrop.position ? { objectPosition: backdrop.position } : undefined}
          />
        )}
        <div className="rt-wed__night" />
      </div>

      <div className="rt-wed__ring" aria-hidden="true">
        <img src={getShopIconUrl('g_ring.png')} alt="" />
      </div>

      {stage === 'proposal' && currentLine && meta && (
        <div className="rt-wed__dialog">
          <DialogBox
            key={`wedding-${companionId}-${lineIndex}`}
            speakerName={meta.name ?? undefined}
            speakerColor={meta.color}
            tone={meta.tone}
            text={currentLine.text}
            speedMs={46}
            onNext={handleAdvance}
          />
        </div>
      )}

      <div ref={blackoutRef} className="rt-wed__blackout" aria-hidden="true" />
      <div ref={backdropRef} className="rt-wed__card-backdrop" aria-hidden="true" />
      <div ref={cardRef} className="rt-wed__card" aria-hidden={!playing}>
        <div className="rt-wed__card-inner">
          <div ref={captionRef} className="rt-wed__caption">
            <span className="rt-wed__pair">{scene.pairLabel}</span>
            <span className="rt-wed__date">{dateLabel}</span>
          </div>
        </div>
      </div>

      <div ref={artBoxRef} className="rt-wed__art">
        <img
          ref={artRef}
          src={getWeddingIllustrationUrl(companionId)}
          alt={playing ? `${name} 웨딩 일러스트` : ''}
          onLoad={(event) => {
            artReadyRef.current = true;
            if (softRef.current) paintSoftArt(softRef.current, event.currentTarget);
          }}
          onError={() => {
            artReadyRef.current = true;
          }}
        />
        <canvas ref={softRef} width={540} height={960} aria-hidden="true" />
      </div>

      <div ref={vignetteRef} className="rt-wed__vignette" aria-hidden="true" />
      <canvas ref={canvasRef} className="rt-wed__fx" aria-hidden="true" />
      <div ref={vowRef} className="rt-wed__vow">
        <div ref={vowShadeRef} className="rt-wed__vow-shade" aria-hidden="true" />
        <p ref={vowLine1Ref} className="rt-wed__vow-line">
          {vow1.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
        <p ref={vowLine2Ref} className="rt-wed__vow-line rt-wed__vow-line--second" />
      </div>

      <div ref={cardUiRef} className="rt-wed__card-ui" inert={stage !== 'card'}>
        <header className="rt-wed__card-head">
          <strong>웨딩 일러스트 해금</strong>
          <span className="rt-wed__card-rule" aria-hidden="true" />
        </header>
        <div className="rt-wed__card-actions">
          <button
            type="button"
            className="rt-wed__btn rt-wed__btn--primary"
            data-testid="wedding-set-home"
            disabled={!unlocked}
            onClick={() => {
              playUiSfx('tap');
              void onSetHome(companionId);
              onClose();
            }}
          >
            <span>홈 화면으로 설정</span>
          </button>
          <button
            type="button"
            className="rt-wed__btn"
            data-testid="wedding-close"
            onClick={() => {
              playUiSfx('tap');
              onClose();
            }}
          >
            <span>닫기</span>
          </button>
        </div>
      </div>

      {showSkip && (
        <button
          type="button"
          className="rt-wed__skip"
          data-testid="wedding-skip"
          onClick={(event) => {
            event.stopPropagation();
            handleSkip();
          }}
        >
          건너뛰기
        </button>
      )}
    </div>
  );
}
