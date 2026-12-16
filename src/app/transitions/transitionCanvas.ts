import {
  BOOT_MOCKUP_SCALE,
  GRID_CLOSE_MS,
  GRID_OPEN_MS,
  SCAN_MOCKUP_SCALE,
  SLOW_LOADING_MS,
} from './transitionRules';

export interface GridCell {
  i: number;
  x: number;
  y: number;
  close: number;
  open: number;
}

export interface ScanDomFrame {
  lineY: number;
  revealProgress: number;
  fromRgbOffset: number;
  toRgbOffset: number;
  clipPathTo: string;
}

export interface BootDomFrame {
  phase: 'off' | 'text' | 'on';
  scaleX: number;
  scaleY: number;
  rgbOffset: number;
  showNewScreen: boolean;
}

export interface GridRenderParams {
  t: number;
  width: number;
  height: number;
  cells: readonly GridCell[];
  showTitle: boolean;
  title: string;
  subtitle: string;
  /** READY 진입 시각 (null이면 아직 로딩 대기 중) */
  readyAt: number | null;
  /** 셔터 열림 시작 시각 (null이면 아직 닫힘/대기/READY) */
  openAt: number | null;
  /** 외부에서 보고된 로딩 진행률 (0~1, null이면 감속 곡선) */
  explicitProgress: number | null;
  /** 준비 완료 시각 (로딩 바 92%→100% 마무리 기준) */
  loadedAt: number | null;
}

const CELL_SIZE = 64;

export function clamp(v: number, a = 0, b = 1): number {
  return Math.max(a, Math.min(b, v));
}

export function seg(t: number, a: number, b: number): number {
  if (b <= a) return t >= b ? 1 : 0;
  return clamp((t - a) / (b - a));
}

export function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - x, 3);
}

export function easeInCubic(x: number): number {
  return x * x * x;
}

export function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createGridCells(width: number, height: number): GridCell[] {
  const cols = Math.max(1, Math.ceil(width / CELL_SIZE));
  const rows = Math.max(1, Math.ceil(height / CELL_SIZE));
  const ox = (width - cols * CELL_SIZE) / 2;
  const cells: GridCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const dCenter = Math.hypot(c + 0.5 - cols / 2, (r + 0.5 - rows / 2) * 0.7) / (cols * 0.9);
      cells.push({
        i,
        x: ox + c * CELL_SIZE,
        y: r * CELL_SIZE,
        close: hash(i) * 290,
        open: clamp(dCenter, 0, 1) * 260 + hash(i + 99) * 120,
      });
    }
  }
  return cells;
}

function drawScanlines(
  cx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number,
): void {
  if (alpha <= 0.001) return;
  cx.fillStyle = `rgba(61,242,255,${alpha})`;
  for (let y = 0; y < height; y += 3) {
    cx.fillRect(0, y, width, 1);
  }
}

/**
 * ① 스캔 전환 (480ms = 목업 fxScan × 1.6)
 * DOM의 from/to 화면 위에 겹쳐지는 캔버스 이펙트(디밍·가로 띠·스캔라인·불꽃·깜빡임)를 그리고
 * DOM 래퍼에 적용할 clip-path 및 RGB 오프셋 수치를 반환합니다.
 */
export function renderScanFrame(
  cx: CanvasRenderingContext2D,
  elapsedMs: number,
  width: number,
  height: number,
  dir: 1 | -1,
): ScanDomFrame {
  const m = elapsedMs / SCAN_MOCKUP_SCALE; // 목업 시간축 0~300ms
  const p = easeOutCubic(seg(m, 50, 250));
  const ly = dir > 0 ? p * height : height - p * height;

  cx.clearRect(0, 0, width, height);

  // 기존 화면 영역에만 디밍(0.15 -> 0.55) 및 초기 가로 띠 3개(±10px)
  const dimAlpha = 0.15 + 0.4 * seg(m, 30, 110);
  cx.save();
  cx.beginPath();
  if (dir > 0) {
    cx.rect(0, ly, width, Math.max(0, height - ly));
  } else {
    cx.rect(0, 0, width, Math.max(0, ly));
  }
  cx.clip();
  cx.fillStyle = `rgba(6,8,24,${dimAlpha})`;
  cx.fillRect(0, 0, width, height);

  if (m < 90) {
    const step = Math.floor(m / 34);
    for (let i = 0; i < 3; i++) {
      const y = Math.floor(hash(1 + i * 7.3 + step) * height);
      const h = 4 + hash(1 + i * 3.1) * 18;
      const dx = (hash(1 + i * 9.7 + step) - 0.5) * 20;
      cx.fillStyle = i === 1 ? 'rgba(255,61,168,0.22)' : 'rgba(61,242,255,0.22)';
      cx.fillRect(dx, y, width, h);
    }
  }
  cx.restore();

  // 새 화면 노출 영역에 옅은 시안 스캔라인 무늬
  if (p > 0) {
    const slAlpha = 0.05 * (1 - seg(m, 200, 300));
    if (slAlpha > 0.001) {
      cx.save();
      cx.beginPath();
      if (dir > 0) {
        cx.rect(0, 0, width, ly);
      } else {
        cx.rect(0, ly, width, height - ly);
      }
      cx.clip();
      drawScanlines(cx, width, height, slAlpha);
      cx.restore();
    }
  }

  // 스캔라인 본체 (목업 m 50~262 = 실제 80~419ms)
  if (m >= 50 && m < 262) {
    const trail = dir > 0 ? -1 : 1;
    const g = cx.createLinearGradient(0, ly, 0, ly + trail * 60);
    g.addColorStop(0, 'rgba(61,242,255,0.42)');
    g.addColorStop(1, 'rgba(61,242,255,0)');
    cx.fillStyle = g;
    cx.fillRect(0, Math.min(ly, ly + trail * 60), width, 60);

    cx.fillStyle = '#d8fdff';
    cx.fillRect(0, ly - 1, width, 2);
    cx.fillStyle = 'rgba(61,242,255,0.85)';
    cx.fillRect(0, ly - 3, width, 1);
    cx.fillRect(0, ly + 2, width, 1);

    const sparkStep = Math.floor(m / 17);
    for (let i = 0; i < 14; i++) {
      const x = hash(i + sparkStep) * width;
      cx.fillStyle = i % 4 ? '#3df2ff' : '#ff3da8';
      cx.fillRect(x, ly - 2 + (hash(i * 3 + m) - 0.5) * 10, 3, 3);
    }
  }

  // 끝: 시안 0.10 깜빡임 1회 (목업 m 268~284 = 실제 429~454ms)
  if (m >= 268 && m < 284) {
    cx.fillStyle = 'rgba(61,242,255,0.10)';
    cx.fillRect(0, 0, width, height);
  }

  const fromRgbOffset = m < 50 ? easeOutCubic(seg(m, 0, 40)) * 4 : 4;
  const toRgbOffset = 2.5 * (1 - seg(m, 120, 290));
  const clipPathTo =
    dir > 0
      ? `inset(0px 0px ${Math.max(0, height - ly).toFixed(1)}px 0px)`
      : `inset(${Math.max(0, ly).toFixed(1)}px 0px 0px 0px)`;

  return {
    lineY: ly,
    revealProgress: p,
    fromRgbOffset,
    toRgbOffset,
    clipPathTo,
  };
}

/**
 * ② 그리드 셔터 + 로딩 대기 (목업 fxGrid 충실 이식)
 */
export function renderGridFrame(
  cx: CanvasRenderingContext2D,
  params: GridRenderParams,
): { finished: boolean; progress: number } {
  const {
    t,
    width,
    height,
    cells,
    showTitle,
    title,
    subtitle,
    readyAt,
    openAt,
    explicitProgress,
    loadedAt,
  } = params;

  cx.clearRect(0, 0, width, height);

  const CE = GRID_CLOSE_MS;
  const isReady = readyAt !== null && t >= readyAt;
  const isOpening = openAt !== null && t >= openAt;

  // 닫힘 초반 가로 띠 글리치 힌트 (0~260ms)
  if (t < 260 && !isOpening) {
    const step = Math.floor(t / 34);
    for (let i = 0; i < 2; i++) {
      const y = Math.floor(hash(5 + i * 7.3 + step) * height);
      const h = 4 + hash(5 + i * 3.1) * 16;
      const dx = (hash(5 + i * 9.7 + step) - 0.5) * 12;
      cx.fillStyle = 'rgba(61,242,255,0.14)';
      cx.fillRect(dx, y, width, h);
    }
  }

  for (const c of cells) {
    let s: number;
    if (!isOpening || openAt === null) {
      s = easeOutCubic(seg(t, c.close, c.close + 120));
    } else {
      s = 1 - easeInCubic(seg(t, openAt + c.open, openAt + c.open + 110));
    }
    if (s <= 0) continue;

    const sz = CELL_SIZE * s;
    const x = c.x + (CELL_SIZE - sz) / 2;
    const y = c.y + (CELL_SIZE - sz) / 2;
    cx.fillStyle = '#0a1030';
    cx.fillRect(x, y, sz, sz);

    // 대기 중 불규칙 미세 점등 (140ms 주기, 시안 0.07)
    if (t > CE && !isReady) {
      const ph = Math.floor(t / 140);
      if (hash(c.i * 1.7 + ph) > 0.93) {
        cx.fillStyle = 'rgba(61,242,255,0.07)';
        cx.fillRect(x, y, sz, sz);
      }
    }

    const flashClose = t >= CE && t < CE + 17;
    const flashReady = readyAt !== null && t >= readyAt && t < readyAt + 34;
    const edge = flashClose || flashReady ? 0.95 : 0.3;
    cx.strokeStyle = `rgba(61,242,255,${edge * s})`;
    cx.lineWidth = 1;
    cx.strokeRect(x + 0.5, y + 0.5, sz - 1, sz - 1);
  }

  // 로딩 진행률 계산: 실제 진행률이 있으면 그 값, 없으면 0->92% 감속 곡선 후 대기, 준비 완료 시 120ms에 100%
  let pr = 0;
  if (t >= CE) {
    if (loadedAt !== null && t >= loadedAt) {
      const baseAtLoad =
        explicitProgress !== null
          ? clamp(explicitProgress, 0, 1)
          : Math.min(0.92, 0.92 * easeOutCubic(seg(loadedAt, CE, CE + 1600)));
      pr = Math.min(1, baseAtLoad + seg(t, loadedAt, loadedAt + 120) * (1 - baseAtLoad));
    } else if (explicitProgress !== null) {
      pr = clamp(explicitProgress, 0, 0.92);
    } else {
      pr = 0.92 * easeOutCubic(seg(t, CE, CE + 1600));
    }
    if (isReady) {
      pr = 1;
    }
  }

  // 가운데 STAGE/ZONE 표시 + 로딩 바 (제목 있는 셔터만)
  if (showTitle) {
    const fadeIn = seg(t, 300, 380);
    const fadeOut = openAt !== null ? 1 - seg(t, openAt + 60, openAt + 180) : 1;
    const ta = fadeIn * fadeOut;

    if (ta > 0) {
      cx.save();
      cx.globalAlpha = ta;
      cx.textAlign = 'center';

      const jit = Math.floor(t / 50) % 23 === 0 ? 3 : 0;
      cx.fillStyle = '#ff3da8';
      cx.font = '700 13px "JetBrains Mono", monospace';
      cx.fillText('▶ ENTER', width / 2, height / 2 - 46);

      cx.font = '900 40px "JetBrains Mono", monospace';
      cx.fillStyle = 'rgba(255,61,168,0.7)';
      cx.fillText(title, width / 2 + 2 + jit, height / 2);
      cx.fillStyle = 'rgba(61,242,255,0.8)';
      cx.fillText(title, width / 2 - 2 - jit, height / 2);
      cx.fillStyle = '#edebf5';
      cx.fillText(title, width / 2, height / 2);

      const n = Math.floor(seg(t, 360, 620) * subtitle.length);
      cx.font = '600 15px "Noto Sans KR", "Malgun Gothic", sans-serif';
      cx.fillStyle = '#b9c1e0';
      const cursor = Math.floor(t / 90) % 2 && n < subtitle.length ? '_' : '';
      cx.fillText(subtitle.slice(0, n) + cursor, width / 2, height / 2 + 34);

      // 170×3px 로딩 바
      const bw = 170;
      const bx = width / 2 - bw / 2;
      const by = height / 2 + 62;
      cx.fillStyle = '#1b2347';
      cx.fillRect(bx, by, bw, 3);
      cx.fillStyle = isReady ? '#edebf5' : '#3df2ff';
      cx.fillRect(bx, by, bw * pr, 3);

      if (!isReady) {
        const sx = bx + ((t / 6) % (bw + 40)) - 20;
        const barRight = bx + bw * pr;
        const glowX = Math.max(bx, sx);
        const glowW = Math.min(14, barRight - glowX);
        if (glowW > 0) {
          cx.fillStyle = 'rgba(216,253,255,0.6)';
          cx.fillRect(glowX, by, glowW, 3);
        }
      }

      cx.font = '700 11px "JetBrains Mono", monospace';
      cx.fillStyle = isReady ? '#ff3da8' : '#7c86ad';
      const dots = '.'.repeat(1 + (Math.floor(t / 260) % 3));
      cx.fillText(
        isReady ? 'READY' : `LOADING${dots.padEnd(3, ' ')}  ${Math.floor(pr * 100)}%`,
        width / 2,
        by + 22,
      );

      // 8초 넘게 대기 중이면 "연결이 느려요…" 한 줄 추가
      if (!isReady && t - CE >= SLOW_LOADING_MS) {
        cx.font = '600 12px "Noto Sans KR", "Malgun Gothic", sans-serif';
        cx.fillStyle = '#b9c1e0';
        cx.fillText('연결이 느려요…', width / 2, by + 46);
      }

      cx.restore();
    }
  }

  const finished = openAt !== null && t >= openAt + GRID_OPEN_MS;
  return { finished, progress: pr };
}

/**
 * ③ 부팅 시퀀스 (1260ms = 목업 fxBoot × 1.4)
 * 0~364ms CRT 끄기 → 364~868ms 암전 위 터미널 텍스트 → 868~1260ms CRT 켜기 + 스캔라인/깜빡임.
 */
export function renderBootFrame(
  cx: CanvasRenderingContext2D,
  elapsedMs: number,
  width: number,
  height: number,
  fromBlack: boolean,
): BootDomFrame {
  const m = elapsedMs / BOOT_MOCKUP_SCALE; // 목업 시간축 0~900ms
  cx.clearRect(0, 0, width, height);

  if (m < 260 && !fromBlack) {
    // CRT 끄기: DOM 화면이 세로→가로선으로 접히고, 캔버스가 밝아짐 덮개 + 가로 빛선 렌더
    const sy = m < 170 ? 1 - easeInCubic(seg(m, 0, 170)) * 0.995 : 0.005;
    const sx = m < 170 ? 1 : 1 - easeInCubic(seg(m, 170, 250));
    const safeSx = Math.max(sx, 0.002);

    // 밝아지며 접히는 덮개 (접힌 DOM 영역에 맞춤)
    const flashAlpha = seg(m, 60, 170) * 0.85;
    if (flashAlpha > 0.001) {
      cx.save();
      cx.translate(width / 2, height / 2);
      cx.scale(safeSx, sy);
      cx.translate(-width / 2, -height / 2);
      cx.fillStyle = `rgba(216,253,255,${flashAlpha})`;
      cx.fillRect(0, 0, width, height);
      cx.restore();
    }

    if (m > 150) {
      cx.save();
      cx.fillStyle = '#d8fdff';
      cx.shadowColor = '#3df2ff';
      cx.shadowBlur = 18;
      const lw = width * Math.max(sx, 0.01);
      cx.fillRect(width / 2 - lw / 2, height / 2 - 1, lw, 2);
      cx.restore();
    }

    return {
      phase: 'off',
      scaleX: safeSx,
      scaleY: sy,
      rgbOffset: 0,
      showNewScreen: false,
    };
  }

  if (m < 620) {
    // 암전 위 터미널 텍스트 (364~868ms)
    cx.fillStyle = '#060818';
    cx.fillRect(0, 0, width, height);

    const a = m < 580 ? 1 : Math.floor(m / 20) % 2 ? 0.2 : 1;
    cx.save();
    cx.globalAlpha = a;
    cx.textAlign = 'left';

    const leftX = Math.max(24, Math.round(width / 2 - 125));
    const lines = ['> RETRONiA LINK', '> AUTH ........ OK', '> SYNC'];
    cx.font = '700 16px "JetBrains Mono", monospace';
    for (let i = 0; i < lines.length; i++) {
      const st = 280 + i * 70;
      if (m < st) break;
      const s = lines[i]!;
      const n = Math.floor(seg(m, st, st + 60) * s.length);
      cx.fillStyle = i === 0 ? '#3df2ff' : '#b9c1e0';
      cx.fillText(s.slice(0, n), leftX, height / 2 - 40 + i * 28);
    }

    if (m > 420) {
      const pct = Math.floor(easeOutCubic(seg(m, 420, 560)) * 98);
      const barX = leftX + 70;
      const barY = height / 2 + 5;
      cx.fillStyle = '#1b2347';
      cx.fillRect(barX, barY, 150, 10);
      cx.fillStyle = '#ff3da8';
      cx.fillRect(barX, barY, (150 * pct) / 98, 10);
      cx.fillStyle = '#edebf5';
      cx.fillText(`${pct}%`, barX + 158, height / 2 + 16);
    }

    if (Math.floor(m / 110) % 2) {
      cx.fillStyle = '#3df2ff';
      cx.fillRect(leftX, height / 2 + 40, 10, 16);
    }
    cx.restore();

    return {
      phase: 'text',
      scaleX: 0.01,
      scaleY: 0.005,
      rgbOffset: 0,
      showNewScreen: true,
    };
  }

  // CRT 켜기: 가로선 펼침 → 세로 펼침 (868~1260ms)
  const sx = easeOutCubic(seg(m, 620, 680));
  const sy = m < 680 ? 0.005 : 0.005 + easeOutCubic(seg(m, 680, 800)) * 0.995;
  const safeSx = Math.max(sx, 0.01);

  const whiteAlpha = 0.9 * (1 - seg(m, 680, 790));
  if (whiteAlpha > 0.001) {
    cx.save();
    cx.translate(width / 2, height / 2);
    cx.scale(safeSx, sy);
    cx.translate(-width / 2, -height / 2);
    cx.fillStyle = `rgba(216,253,255,${whiteAlpha})`;
    cx.fillRect(0, 0, width, height);
    cx.restore();
  }

  if (m < 690) {
    cx.save();
    cx.fillStyle = '#d8fdff';
    cx.shadowColor = '#3df2ff';
    cx.shadowBlur = 18;
    cx.fillRect(width / 2 - (width * sx) / 2, height / 2 - 1, width * sx, 2);
    cx.restore();
  }

  if (m >= 800) {
    drawScanlines(cx, width, height, 0.06 * (1 - seg(m, 800, 900)));
  }

  if ((m >= 815 && m < 832) || (m >= 865 && m < 875)) {
    cx.fillStyle = 'rgba(6,8,24,0.25)';
    cx.fillRect(0, 0, width, height);
  }

  return {
    phase: 'on',
    scaleX: safeSx,
    scaleY: sy,
    rgbOffset: 6 * (1 - seg(m, 690, 860)),
    showNewScreen: true,
  };
}

/**
 * 동작 줄이기(prefers-reduced-motion: reduce)용 차분한 네이비 페이드 (240ms)
 */
export function renderFadeFrame(
  cx: CanvasRenderingContext2D,
  alpha: number,
  width: number,
  height: number,
  showSlowNotice: boolean,
): void {
  cx.clearRect(0, 0, width, height);
  const clamped = clamp(alpha, 0, 1);
  if (clamped > 0.001) {
    cx.fillStyle = `rgba(6,8,24,${clamped})`;
    cx.fillRect(0, 0, width, height);
  }
  if (showSlowNotice && clamped > 0.5) {
    cx.save();
    cx.textAlign = 'center';
    cx.font = '600 13px "Noto Sans KR", "Malgun Gothic", sans-serif';
    cx.fillStyle = '#b9c1e0';
    cx.fillText('연결이 느려요…', width / 2, height / 2);
    cx.restore();
  }
}
