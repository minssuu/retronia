import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const entryPath = path.join(repoRoot, 'tools', 'sfx_audition_entry.ts');
const outHtmlPath = path.join(repoRoot, 'docs', '03_ui', 'mockups', 'sfx_audition.html');

const bundled = buildSync({
  entryPoints: [entryPath],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2020'],
  minify: false,
  legalComments: 'none',
});

const jsCode = bundled.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');

const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>RETRONiA UI 효과음 1단계 시청(試聽) 페이지</title>
  <style>
    :root {
      color-scheme: dark;
      --bg-deep: #060818;
      --bg-base: #0a0e26;
      --bg-glow: #22185a;
      --panel: linear-gradient(180deg, #16244cd0, #0a1030ee);
      --panel-solid: #0a1030;
      --track: #1b2347;
      --text: #edebf5;
      --text-sub: #b9c1e0;
      --text-muted: #7c86ad;
      --cyan: #3df2ff;
      --violet: #8a6bff;
      --pink: #ff3da8;
      --yellow: #ffd23f;
      --step-clip: polygon(
        0 4px, 4px 4px, 4px 0,
        calc(100% - 4px) 0, calc(100% - 4px) 4px, 100% 4px,
        100% calc(100% - 4px), calc(100% - 4px) calc(100% - 4px), calc(100% - 4px) 100%,
        4px 100%, 4px calc(100% - 4px), 0 calc(100% - 4px)
      );
      --font-sans: "Noto Sans KR", "Pretendard Variable", Pretendard, "Malgun Gothic", system-ui, sans-serif;
      --font-arcade: "Press Start 2P", "JetBrains Mono", ui-monospace, Consolas, monospace;
    }

    * { box-sizing: border-box; }

    html, body {
      margin: 0;
      min-height: 100%;
      background: radial-gradient(ellipse at 50% 75%, var(--bg-glow), var(--bg-base) 55%, var(--bg-deep));
      background-attachment: fixed;
      color: var(--text);
      font-family: var(--font-sans);
      overflow-x: hidden;
    }

    body::before {
      content: "";
      position: fixed;
      inset: 0;
      background-image:
        linear-gradient(to right, rgba(61, 242, 255, 0.08) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(61, 242, 255, 0.08) 1px, transparent 1px);
      background-size: 20px 20px;
      pointer-events: none;
      z-index: 0;
    }

    .aud-shell {
      position: relative;
      z-index: 1;
      max-width: 1120px;
      margin: 0 auto;
      padding: 18px 14px 48px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .aud-step { clip-path: var(--step-clip); }
    .aud-arcade { font-family: var(--font-arcade); }

    .aud-header {
      padding: 16px;
      background: var(--panel);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.55);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .aud-header__top {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .aud-header__eyebrow {
      font-size: 9px;
      letter-spacing: 0.1em;
      color: var(--cyan);
    }

    .aud-header__title {
      margin: 4px 0 0;
      font-size: clamp(18px, 4.4vw, 24px);
      font-weight: 900;
      color: var(--text);
      text-shadow: 1px 0 0 #ff3da8aa, -1px 0 0 #3df2ffaa;
    }

    .aud-header__sub {
      margin: 4px 0 0;
      font-size: 12.5px;
      color: var(--text-sub);
      line-height: 1.5;
    }

    .aud-toolbar {
      position: sticky;
      top: 8px;
      z-index: 10;
      padding: 12px 14px;
      background: linear-gradient(180deg, #16244cf2, #0a1030fa);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.65);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 18px;
    }

    .aud-vol-box {
      flex: 1 1 210px;
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .aud-vol-box label {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text-sub);
      white-space: nowrap;
    }

    .aud-slider {
      -webkit-appearance: none;
      appearance: none;
      flex: 1;
      min-width: 90px;
      height: 10px;
      margin: 0;
      background: linear-gradient(
        90deg,
        var(--cyan) 0%,
        var(--cyan) var(--pct, 50%),
        var(--track) var(--pct, 50%),
        var(--track) 100%
      );
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.45);
      cursor: pointer;
    }

    .aud-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 14px;
      height: 18px;
      background: var(--text);
      border: 2px solid var(--cyan);
      box-shadow: 0 0 8px rgba(61, 242, 255, 0.65);
      cursor: pointer;
    }

    .aud-slider::-moz-range-thumb {
      width: 14px;
      height: 18px;
      border-radius: 0;
      background: var(--text);
      border: 2px solid var(--cyan);
      box-shadow: 0 0 8px rgba(61, 242, 255, 0.65);
      cursor: pointer;
    }

    .aud-vol-num {
      min-width: 34px;
      text-align: right;
      font-size: 11px;
      color: var(--cyan);
      text-shadow: 0 0 6px rgba(61, 242, 255, 0.55);
    }

    .aud-bgm-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .aud-bgm-btn,
    .aud-file-btn,
    .aud-action-btn,
    .aud-play-btn,
    .aud-flow-btn,
    .aud-copy-btn {
      border: 0;
      font-family: var(--font-sans);
      font-weight: 700;
      cursor: pointer;
      transition: transform 80ms ease, filter 120ms ease;
    }

    .aud-bgm-btn:active,
    .aud-file-btn:active,
    .aud-action-btn:active,
    .aud-play-btn:active,
    .aud-flow-btn:active,
    .aud-copy-btn:active {
      transform: scale(0.96);
    }

    .aud-bgm-btn {
      padding: 8px 12px;
      font-size: 12px;
      background: var(--panel-solid);
      color: var(--cyan);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.6);
    }

    .aud-bgm-btn.is-on {
      background: linear-gradient(90deg, var(--cyan), var(--violet));
      color: #060818;
      filter: drop-shadow(0 0 8px rgba(61, 242, 255, 0.55));
    }

    .aud-file-btn {
      padding: 8px 10px;
      font-size: 11.5px;
      background: var(--panel-solid);
      color: var(--text-sub);
      box-shadow: inset 0 0 0 1px rgba(138, 107, 255, 0.55);
    }

    .aud-status-bar {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 6px;
      padding-top: 8px;
      border-top: 1px solid rgba(61, 242, 255, 0.22);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    #status-readout { color: var(--cyan); font-weight: 700; }

    .aud-section {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .aud-section__head {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .aud-badge {
      align-self: flex-start;
      padding: 4px 8px;
      font-size: 8px;
      letter-spacing: 0.08em;
      background: var(--panel-solid);
      color: var(--cyan);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.55);
    }

    .aud-badge--pink {
      color: var(--pink);
      box-shadow: inset 0 0 0 1px rgba(255, 61, 168, 0.65);
    }

    .aud-badge--yellow {
      color: var(--yellow);
      box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.65);
    }

    .aud-section__title {
      margin: 2px 0 0;
      font-size: 16px;
      font-weight: 900;
      color: var(--text);
    }

    .aud-section__desc {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.45;
    }

    .aud-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .aud-card {
      padding: 14px;
      background: var(--panel);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.35);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .aud-card__top {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }

    .aud-card__info {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .aud-card__title-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .aud-id-chip {
      padding: 4px 7px;
      font-size: 9px;
      background: #060818;
      color: var(--cyan);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.5);
    }

    .aud-card__title {
      font-size: 15px;
      font-weight: 900;
      color: var(--text);
    }

    .aud-card__situation {
      margin: 0;
      font-size: 12px;
      color: var(--text-sub);
      line-height: 1.45;
    }

    .aud-card__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .aud-dur-pill {
      padding: 5px 8px;
      font-size: 8.5px;
      background: var(--track);
      color: var(--yellow);
      box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.45);
    }

    .aud-action-btn {
      padding: 6px 10px;
      font-size: 11.5px;
      background: linear-gradient(90deg, var(--pink), var(--violet));
      color: var(--text);
    }

    .aud-action-btn.is-busy {
      filter: drop-shadow(0 0 8px rgba(255, 61, 168, 0.65));
    }

    .aud-variants {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .aud-variant-card {
      padding: 10px;
      background: var(--panel-solid);
      box-shadow: inset 0 0 0 1px rgba(124, 134, 173, 0.35);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .aud-variant-card.is-picked {
      box-shadow: inset 0 0 0 1.5px var(--cyan);
    }

    .aud-variant-card__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .aud-variant-tag {
      font-size: 8.5px;
      color: var(--cyan);
    }

    .aud-variant-ms {
      font-family: var(--font-arcade);
      font-size: 8px;
      color: var(--text-muted);
    }

    .aud-variant-name {
      font-size: 13px;
      font-weight: 800;
      color: var(--text);
    }

    .aud-variant-sum {
      margin: 0;
      font-size: 11.5px;
      color: var(--text-muted);
      line-height: 1.4;
      flex: 1;
    }

    .aud-variant-btns {
      display: flex;
      gap: 6px;
      margin-top: 4px;
    }

    .aud-play-btn {
      flex: 1;
      padding: 8px 6px;
      font-size: 12px;
      background: var(--track);
      color: var(--text);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.45);
    }

    .aud-play-btn--alt {
      box-shadow: inset 0 0 0 1px rgba(138, 107, 255, 0.55);
      color: var(--text-sub);
    }

    .aud-play-btn:hover {
      box-shadow: inset 0 0 0 1px var(--cyan);
      color: var(--cyan);
    }

    .aud-play-btn.is-playing {
      background: linear-gradient(90deg, var(--cyan), var(--violet));
      color: #060818;
      filter: drop-shadow(0 0 8px rgba(61, 242, 255, 0.6));
    }

    .aud-tr-bar {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding-top: 6px;
      border-top: 1px solid rgba(61, 242, 255, 0.16);
    }

    .aud-tr-bar__meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: 11px;
      color: var(--text-muted);
    }

    .aud-tr-bar__time {
      font-size: 8.5px;
      color: var(--cyan);
    }

    .aud-tr-bar__track {
      height: 8px;
      background: var(--track);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.35);
      overflow: hidden;
    }

    .aud-tr-bar__fill {
      width: 0%;
      height: 100%;
      background: linear-gradient(90deg, var(--cyan), var(--violet));
      box-shadow: 0 0 8px rgba(61, 242, 255, 0.65);
    }

    .aud-tr-bar__track--pink {
      box-shadow: inset 0 0 0 1px rgba(255, 61, 168, 0.45);
    }

    .aud-tr-bar__fill--pink {
      background: linear-gradient(90deg, var(--pink), var(--cyan));
    }

    .aud-flow-card {
      padding: 14px;
      background: var(--panel);
      box-shadow: inset 0 0 0 1px rgba(255, 61, 168, 0.55);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .aud-flow-card__head {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .aud-flow-sels {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .aud-flow-sel {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12px;
      font-weight: 700;
      color: var(--text-sub);
    }

    .aud-select {
      padding: 8px 10px;
      border: 0;
      background: var(--panel-solid);
      color: var(--cyan);
      font-family: var(--font-sans);
      font-weight: 700;
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.45);
    }

    .aud-flow-btn {
      padding: 11px 14px;
      font-size: 13.5px;
      background: linear-gradient(90deg, var(--pink), var(--violet));
      color: var(--text);
      filter: drop-shadow(0 0 8px rgba(255, 61, 168, 0.45));
    }

    .aud-summary-card {
      padding: 16px;
      background: var(--panel);
      box-shadow: inset 0 0 0 1px rgba(255, 210, 63, 0.5);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .aud-radio-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 16px;
    }

    .aud-radio-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      background: var(--panel-solid);
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.22);
    }

    .aud-radio-row__label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-sub);
      min-width: 0;
      overflow: hidden;
    }

    .aud-radio-row__label span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .aud-id-mini {
      flex: none;
      font-family: var(--font-arcade);
      font-size: 8px;
      color: var(--cyan);
    }

    .aud-radio-opts {
      flex: none;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .aud-radio-opt {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 9px;
      color: var(--text);
      cursor: pointer;
    }

    .aud-radio-opt input {
      accent-color: var(--cyan);
      margin: 0;
      cursor: pointer;
    }

    .aud-summary-out {
      display: flex;
      gap: 10px;
      align-items: stretch;
    }

    .aud-summary-text {
      flex: 1;
      padding: 10px 12px;
      border: 0;
      resize: none;
      background: #060818;
      color: var(--cyan);
      font-family: var(--font-arcade);
      font-size: 10px;
      line-height: 1.65;
      box-shadow: inset 0 0 0 1px rgba(61, 242, 255, 0.45);
    }

    .aud-copy-btn {
      flex: none;
      padding: 10px 16px;
      font-size: 12.5px;
      background: linear-gradient(90deg, var(--cyan), var(--violet));
      color: #060818;
    }

    .aud-copy-btn.is-copied {
      background: var(--yellow);
      color: #060818;
    }

    @media (max-width: 760px) {
      .aud-variants { grid-template-columns: 1fr; }
      .aud-radio-grid { grid-template-columns: 1fr; }
      .aud-summary-out { flex-direction: column; }
    }

    @media (max-width: 440px) {
      .aud-shell { padding: 12px 10px 36px; gap: 14px; }
      .aud-toolbar { padding: 10px 12px; }
      .aud-flow-sels { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="aud-shell">
    <header class="aud-step aud-header">
      <div class="aud-header__top">
        <div>
          <div class="aud-arcade aud-header__eyebrow">RETRONiA // UI SFX AUDITION STAGE 1</div>
          <h1 class="aud-header__title">UI 효과음 1단계 시청(試聽) 페이지</h1>
          <p class="aud-header__sub">
            Web Audio API 즉석 합성(음원 파일 없음) · 홀로그램 아케이드 톤 · 13종 × A/B/C 후보 비교.
            오프라인에서 더블클릭으로 바로 재생됩니다.
          </p>
        </div>
      </div>
    </header>

    <div class="aud-step aud-toolbar" role="region" aria-label="효과음 및 배경음악 컨트롤">
      <div class="aud-vol-box">
        <label for="master-vol">효과음 마스터</label>
        <input id="master-vol" class="aud-slider" type="range" min="0" max="100" step="1" value="50" aria-label="효과음 마스터 볼륨" />
        <span id="master-vol-val" class="aud-arcade aud-vol-num">50</span>
      </div>
      <div class="aud-bgm-box">
        <button id="btn-bgm-toggle" class="aud-step aud-bgm-btn" type="button">BGM 같이 틀기 (0.08)</button>
        <button id="btn-bgm-file" class="aud-step aud-file-btn" type="button">MP3 선택</button>
        <input id="bgm-file-input" type="file" accept="audio/*" hidden />
      </div>
      <div class="aud-status-bar">
        <span id="status-readout">버튼을 눌러 후보 A/B/C를 들어보세요.</span>
        <span id="bgm-note">BGM: home_log.mp3 (기본 0.08) 대기</span>
      </div>
    </div>

    <main id="audition-root"></main>
  </div>

  <script>
${jsCode}
  </script>
</body>
</html>
`;

fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
fs.writeFileSync(outHtmlPath, html, 'utf8');
console.log(`Built ${outHtmlPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
