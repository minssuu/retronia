import {
  DEFAULT_SFX_VOLUME,
  SFX_IDS,
  SFX_PRESETS,
  SFX_VARIANTS,
  getVariantDurationMs,
  type SfxCategory,
  type SfxId,
  type SfxToggleState,
  type SfxVariant,
} from '../src/app/audio/sfxPresets';
import { SfxSynth } from '../src/app/audio/sfxSynth';

const BGM_DEFAULT_URL = '../../../public/assets/audio/bgm/home_log.mp3';
const BGM_DEFAULT_GAIN = 0.08;
const SHUTTER_WAIT_MS = 900;

const CATEGORY_TITLES: Record<SfxCategory, { badge: string; title: string; desc: string }> = {
  ui: {
    badge: 'UI INTERACTION',
    title: '기본 조작음 (6종)',
    desc: '자주 듣는 버튼·탭·토글 소리. BGM 위에 가볍게 얹히는 짧은 디지털 신스.',
  },
  event: {
    badge: 'MILESTONE',
    title: '진입 · 축하음 (2종)',
    desc: '로그인 진입과 일러스트 해금·호감도 상승용 상승 아르페지오 & 쉬머.',
  },
  transition: {
    badge: 'TRANSITIONS',
    title: '화면 전환음 (5종 · ④ 페이드는 무음)',
    desc: 'TRANSITIONS.md 실제 길이(480 · 420 · 220 · 520 · 1260ms)와 동기화된 진행 막대로 길이 확인.',
  },
};

const synth = new SfxSynth({ initialVolume: DEFAULT_SFX_VOLUME });

const picks: Record<SfxId, SfxVariant> = {
  tap: 'A',
  back: 'A',
  toggle: 'A',
  nav: 'A',
  deny: 'A',
  select: 'A',
  login_enter: 'A',
  tr_scan: 'A',
  tr_shutter_close: 'A',
  tr_ready: 'A',
  tr_shutter_open: 'A',
  tr_boot: 'A',
  reward: 'A',
};

let bgmAudio: HTMLAudioElement | null = null;
let bgmPlaying = false;
let bgmCustomUrl: string | null = null;

const barRafs = new Map<string, number>();
let rapidTimerIds: number[] = [];
let flowTimerIds: number[] = [];
let flowRafId: number | null = null;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setStatus(text: string): void {
  const statusEl = document.getElementById('status-readout');
  if (statusEl) statusEl.textContent = text;
}

function animateBar(key: string, fillEl: HTMLElement | null, timeEl: HTMLElement | null, durationMs: number): void {
  if (!fillEl) return;
  const prev = barRafs.get(key);
  if (prev !== undefined) cancelAnimationFrame(prev);

  const t0 = performance.now();
  fillEl.style.width = '0%';
  if (timeEl) timeEl.textContent = `0 / ${durationMs}ms`;

  const step = (now: number) => {
    const elapsed = Math.min(durationMs, Math.max(0, now - t0));
    const pct = durationMs > 0 ? (elapsed / durationMs) * 100 : 100;
    fillEl.style.width = `${pct.toFixed(1)}%`;
    if (timeEl) timeEl.textContent = `${Math.round(elapsed)} / ${durationMs}ms`;
    if (elapsed < durationMs) {
      barRafs.set(key, requestAnimationFrame(step));
    } else {
      barRafs.delete(key);
    }
  };
  barRafs.set(key, requestAnimationFrame(step));
}

function triggerPlay(id: SfxId, variant: SfxVariant, toggleState: SfxToggleState = 'on'): boolean {
  const def = SFX_PRESETS[id];
  const preset = def.variants[variant];
  const durMs = getVariantDurationMs(preset, toggleState);
  const ok = synth.play(id, { variant, toggleState });

  const suffix = def.hasTogglePair ? (toggleState === 'on' ? ' [켜짐 ▲]' : ' [꺼짐 ▼]') : '';
  setStatus(
    ok
      ? `재생: ${id} · 후보 ${variant}${suffix} (${preset.name} · ${durMs}ms)`
      : `재생 불가: AudioContext 미지원 또는 볼륨 0 (${id} ${variant})`,
  );

  // 전환음 진행 막대 동기화
  if (def.bounds.barMs) {
    const fill = document.getElementById(`bar-fill-${id}`);
    const readout = document.getElementById(`bar-time-${id}`);
    animateBar(id, fill, readout, def.bounds.barMs);
  }

  // 버튼 활성 하이라이트
  const row = document.getElementById(`row-${id}`);
  if (row) {
    row.querySelectorAll('.aud-play-btn').forEach((btn) => btn.classList.remove('is-playing'));
    const selector = def.hasTogglePair
      ? `.aud-play-btn[data-variant="${variant}"][data-toggle="${toggleState}"]`
      : `.aud-play-btn[data-variant="${variant}"]`;
    const activeBtn = row.querySelector(selector);
    if (activeBtn) {
      activeBtn.classList.add('is-playing');
      window.setTimeout(() => activeBtn.classList.remove('is-playing'), Math.max(180, durMs));
    }
  }

  return ok;
}

function updateSummary(): void {
  const summaryEl = document.getElementById('summary-text') as HTMLTextAreaElement | null;
  if (!summaryEl) return;
  summaryEl.value = SFX_IDS.map((id) => `${id}=${picks[id]}`).join(', ');
}

function setPick(id: SfxId, variant: SfxVariant): void {
  picks[id] = variant;

  // 요약 라디오 동기화
  const radio = document.querySelector<HTMLInputElement>(
    `input[name="pick-${id}"][value="${variant}"]`,
  );
  if (radio) radio.checked = true;

  // 카드 내 선택 배지 동기화
  const row = document.getElementById(`row-${id}`);
  if (row) {
    row.querySelectorAll('.aud-variant-card').forEach((card) => {
      card.classList.toggle('is-picked', card.getAttribute('data-variant') === variant);
    });
  }

  // 셔터 전체 흐름 셀렉터 동기화
  if (id === 'tr_shutter_close' || id === 'tr_ready' || id === 'tr_shutter_open') {
    const sel = document.querySelector<HTMLSelectElement>(`#flow-sel-${id}`);
    if (sel) sel.value = variant;
  }

  updateSummary();
}

function stopRapidTap(): void {
  for (const tid of rapidTimerIds) clearTimeout(tid);
  rapidTimerIds = [];
  const btn = document.getElementById('btn-rapid-tap');
  if (btn) {
    btn.classList.remove('is-busy');
    btn.textContent = '연타 테스트 (0.12s × 10)';
  }
}

function runRapidTap(): void {
  stopRapidTap();
  const variant = picks.tap;
  const btn = document.getElementById('btn-rapid-tap');
  if (btn) btn.classList.add('is-busy');

  const total = 10;
  for (let i = 0; i < total; i++) {
    const tid = window.setTimeout(() => {
      triggerPlay('tap', variant);
      if (btn) btn.textContent = `연타 중 ${i + 1}/${total} (${variant})`;
      if (i === total - 1) {
        const doneTid = window.setTimeout(() => stopRapidTap(), 180);
        rapidTimerIds.push(doneTid);
      }
    }, i * 120);
    rapidTimerIds.push(tid);
  }
}

function stopShutterFlow(): void {
  for (const tid of flowTimerIds) clearTimeout(tid);
  flowTimerIds = [];
  if (flowRafId !== null) {
    cancelAnimationFrame(flowRafId);
    flowRafId = null;
  }
  const btn = document.getElementById('btn-shutter-flow');
  if (btn) btn.classList.remove('is-busy');
}

function runShutterFlow(): void {
  stopShutterFlow();
  const vClose =
    (document.querySelector<HTMLSelectElement>('#flow-sel-tr_shutter_close')?.value as SfxVariant) ||
    picks.tr_shutter_close;
  const vReady =
    (document.querySelector<HTMLSelectElement>('#flow-sel-tr_ready')?.value as SfxVariant) ||
    picks.tr_ready;
  const vOpen =
    (document.querySelector<HTMLSelectElement>('#flow-sel-tr_shutter_open')?.value as SfxVariant) ||
    picks.tr_shutter_open;

  const closeMs = SFX_PRESETS.tr_shutter_close.bounds.barMs ?? 420;
  const readyMs = SFX_PRESETS.tr_ready.bounds.barMs ?? 220;
  const openMs = SFX_PRESETS.tr_shutter_open.bounds.barMs ?? 520;
  const totalMs = closeMs + SHUTTER_WAIT_MS + readyMs + openMs;

  const btn = document.getElementById('btn-shutter-flow');
  const fill = document.getElementById('flow-bar-fill');
  const phaseLabel = document.getElementById('flow-phase-label');
  if (btn) btn.classList.add('is-busy');

  const t0 = performance.now();

  // 1) 닫힘 (0ms)
  triggerPlay('tr_shutter_close', vClose);
  if (phaseLabel) phaseLabel.textContent = `1/4 닫힘 (${vClose} · ${closeMs}ms)`;

  // 2) 로딩 대기 (420ms)
  flowTimerIds.push(
    window.setTimeout(() => {
      if (phaseLabel) phaseLabel.textContent = `2/4 로딩 대기 (${SHUTTER_WAIT_MS}ms · 무음)`;
    }, closeMs),
  );

  // 3) READY (420 + 900 = 1320ms)
  flowTimerIds.push(
    window.setTimeout(() => {
      triggerPlay('tr_ready', vReady);
      if (phaseLabel) phaseLabel.textContent = `3/4 READY (${vReady} · ${readyMs}ms)`;
    }, closeMs + SHUTTER_WAIT_MS),
  );

  // 4) 열림 (1320 + 220 = 1540ms)
  flowTimerIds.push(
    window.setTimeout(() => {
      triggerPlay('tr_shutter_open', vOpen);
      if (phaseLabel) phaseLabel.textContent = `4/4 열림 (${vOpen} · ${openMs}ms)`;
    }, closeMs + SHUTTER_WAIT_MS + readyMs),
  );

  // 종료
  flowTimerIds.push(
    window.setTimeout(() => {
      if (phaseLabel) phaseLabel.textContent = `완료 (총 ${totalMs}ms · 닫힘 ${vClose} / READY ${vReady} / 열림 ${vOpen})`;
      if (btn) btn.classList.remove('is-busy');
    }, totalMs + 30),
  );

  const tick = (now: number) => {
    const elapsed = Math.min(totalMs, Math.max(0, now - t0));
    if (fill) fill.style.width = `${((elapsed / totalMs) * 100).toFixed(1)}%`;
    if (elapsed < totalMs) {
      flowRafId = requestAnimationFrame(tick);
    } else {
      flowRafId = null;
    }
  };
  flowRafId = requestAnimationFrame(tick);
}

function updateBgmUi(note?: string): void {
  const btn = document.getElementById('btn-bgm-toggle');
  const noteEl = document.getElementById('bgm-note');
  if (btn) {
    btn.classList.toggle('is-on', bgmPlaying);
    btn.textContent = bgmPlaying ? 'BGM 끄기 (0.08 재생 중)' : 'BGM 같이 틀기 (0.08)';
  }
  if (noteEl && note !== undefined) {
    noteEl.textContent = note;
  }
}

function toggleBgm(): void {
  if (bgmPlaying && bgmAudio) {
    bgmAudio.pause();
    bgmPlaying = false;
    updateBgmUi('BGM 정지됨');
    return;
  }

  const src = bgmCustomUrl ?? BGM_DEFAULT_URL;
  if (!bgmAudio || bgmAudio.dataset.src !== src) {
    if (bgmAudio) bgmAudio.pause();
    bgmAudio = new Audio(src);
    bgmAudio.dataset.src = src;
    bgmAudio.loop = true;
    bgmAudio.volume = BGM_DEFAULT_GAIN;
    bgmAudio.addEventListener('error', () => {
      bgmPlaying = false;
      updateBgmUi('기본 경로 MP3를 찾지 못했어요. 오른쪽 "MP3 선택"으로 골라 주세요.');
    });
  }

  bgmAudio.volume = BGM_DEFAULT_GAIN;
  const p = bgmAudio.play();
  bgmPlaying = true;
  updateBgmUi(bgmCustomUrl ? '선택한 MP3 재생 중 (볼륨 0.08)' : 'home_log.mp3 재생 중 (볼륨 0.08)');
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      bgmPlaying = false;
      updateBgmUi('BGM 로드 실패 — 오른쪽 "MP3 선택"으로 home_log.mp3를 선택해 주세요.');
    });
  }
}

function buildAuditionPage(): void {
  const root = document.getElementById('audition-root');
  if (!root) return;

  // 1) 상단 컨트롤 바 이벤트 연결
  const volSlider = document.getElementById('master-vol') as HTMLInputElement | null;
  const volVal = document.getElementById('master-vol-val');
  if (volSlider) {
    volSlider.value = String(DEFAULT_SFX_VOLUME);
    volSlider.style.setProperty('--pct', `${DEFAULT_SFX_VOLUME}%`);
    if (volVal) volVal.textContent = String(DEFAULT_SFX_VOLUME);
    volSlider.addEventListener('input', () => {
      const v = Number(volSlider.value);
      synth.setMasterVolume(v);
      volSlider.style.setProperty('--pct', `${v}%`);
      if (volVal) volVal.textContent = String(v);
    });
  }

  document.getElementById('btn-bgm-toggle')?.addEventListener('click', toggleBgm);
  const bgmFileInput = document.getElementById('bgm-file-input') as HTMLInputElement | null;
  document.getElementById('btn-bgm-file')?.addEventListener('click', () => bgmFileInput?.click());
  bgmFileInput?.addEventListener('change', () => {
    const file = bgmFileInput.files?.[0];
    if (!file) return;
    if (bgmCustomUrl) URL.revokeObjectURL(bgmCustomUrl);
    bgmCustomUrl = URL.createObjectURL(file);
    if (bgmAudio) {
      bgmAudio.pause();
      bgmAudio = null;
    }
    bgmPlaying = false;
    toggleBgm();
  });

  // 2) 카테고리별 사운드 카드 렌더
  const categories: SfxCategory[] = ['ui', 'event', 'transition'];
  for (const cat of categories) {
    const meta = CATEGORY_TITLES[cat];
    const section = el('section', 'aud-section');
    const head = el('div', 'aud-section__head');
    head.append(
      el('span', 'aud-arcade aud-badge', meta.badge),
      el('h2', 'aud-section__title', meta.title),
      el('p', 'aud-section__desc', meta.desc),
    );
    section.append(head);

    const list = el('div', 'aud-list');
    for (const id of SFX_IDS) {
      const def = SFX_PRESETS[id];
      if (def.category !== cat) continue;

      const row = el('article', 'aud-step aud-card');
      row.id = `row-${id}`;
      row.dataset.sfxId = id;

      const rowTop = el('div', 'aud-card__top');
      const info = el('div', 'aud-card__info');
      const titleLine = el('div', 'aud-card__title-line');
      titleLine.append(
        el('code', 'aud-arcade aud-id-chip', id),
        el('strong', 'aud-card__title', def.title),
      );
      info.append(titleLine, el('p', 'aud-card__situation', def.situation));

      const rightMeta = el('div', 'aud-card__meta');
      rightMeta.append(el('span', 'aud-arcade aud-dur-pill', def.durationLabel));

      if (id === 'tap') {
        const rapidBtn = el('button', 'aud-step aud-action-btn', '연타 테스트 (0.12s × 10)');
        rapidBtn.id = 'btn-rapid-tap';
        rapidBtn.type = 'button';
        rapidBtn.addEventListener('click', runRapidTap);
        rightMeta.append(rapidBtn);
      }

      rowTop.append(info, rightMeta);
      row.append(rowTop);

      // 후보 A/B/C 그리드
      const vGrid = el('div', 'aud-variants');
      for (const v of SFX_VARIANTS) {
        const preset = def.variants[v];
        const durMs = getVariantDurationMs(preset, 'on');
        const vCard = el('div', `aud-step aud-variant-card ${picks[id] === v ? 'is-picked' : ''}`);
        vCard.dataset.variant = v;

        const vHead = el('div', 'aud-variant-card__head');
        vHead.append(
          el('span', 'aud-arcade aud-variant-tag', `후보 ${v}`),
          el('span', 'aud-variant-ms', `${durMs}ms`),
        );

        const vName = el('div', 'aud-variant-name', preset.name);
        const vSum = el('p', 'aud-variant-sum', preset.summary);

        const btnRow = el('div', 'aud-variant-btns');
        if (def.hasTogglePair) {
          const onBtn = el('button', 'aud-step aud-play-btn aud-play-btn--half', '▶ 켜짐 ▲');
          onBtn.type = 'button';
          onBtn.dataset.variant = v;
          onBtn.dataset.toggle = 'on';
          onBtn.addEventListener('click', () => {
            setPick(id, v);
            triggerPlay(id, v, 'on');
          });

          const offBtn = el('button', 'aud-step aud-play-btn aud-play-btn--half aud-play-btn--alt', '▶ 꺼짐 ▼');
          offBtn.type = 'button';
          offBtn.dataset.variant = v;
          offBtn.dataset.toggle = 'off';
          offBtn.addEventListener('click', () => {
            setPick(id, v);
            triggerPlay(id, v, 'off');
          });
          btnRow.append(onBtn, offBtn);
        } else {
          const playBtn = el('button', 'aud-step aud-play-btn', `▶ ${v} 듣기`);
          playBtn.type = 'button';
          playBtn.dataset.variant = v;
          playBtn.addEventListener('click', () => {
            setPick(id, v);
            triggerPlay(id, v);
          });
          btnRow.append(playBtn);
        }

        vCard.append(vHead, vName, vSum, btnRow);
        vGrid.append(vCard);
      }
      row.append(vGrid);

      // 전환음 진행 막대
      if (def.bounds.barMs) {
        const barWrap = el('div', 'aud-tr-bar');
        const barMeta = el('div', 'aud-tr-bar__meta');
        const barTime = el('span', 'aud-arcade aud-tr-bar__time', `0 / ${def.bounds.barMs}ms`);
        barTime.id = `bar-time-${id}`;
        barMeta.append(el('span', 'aud-tr-bar__label', '전환 길이 동기화 막대'), barTime);
        const track = el('div', 'aud-tr-bar__track');
        const fill = el('div', 'aud-tr-bar__fill');
        fill.id = `bar-fill-${id}`;
        track.append(fill);
        barWrap.append(barMeta, track);
        row.append(barWrap);
      }

      list.append(row);
    }
    section.append(list);

    // 전환 섹션 바로 아래에 ② 셔터 전체 흐름 패널 배치
    if (cat === 'transition') {
      const flowCard = el('div', 'aud-step aud-flow-card');
      flowCard.id = 'shutter-flow-card';

      const flowHead = el('div', 'aud-flow-card__head');
      flowHead.append(
        el('span', 'aud-arcade aud-badge aud-badge--pink', 'SHUTTER SEQUENCE'),
        el('strong', 'aud-card__title', '② 셔터 전체 흐름 (닫힘 420ms → 대기 900ms → READY 220ms → 열림 520ms)'),
      );

      const selRow = el('div', 'aud-flow-sels');
      const flowStages: Array<{ id: SfxId; label: string }> = [
        { id: 'tr_shutter_close', label: '닫힘' },
        { id: 'tr_ready', label: 'READY' },
        { id: 'tr_shutter_open', label: '열림' },
      ];
      for (const st of flowStages) {
        const grp = el('label', 'aud-flow-sel');
        grp.append(el('span', '', st.label));
        const select = el('select', 'aud-step aud-select');
        select.id = `flow-sel-${st.id}`;
        for (const v of SFX_VARIANTS) {
          const opt = el('option', '', `후보 ${v}`);
          opt.value = v;
          if (picks[st.id] === v) opt.selected = true;
          select.append(opt);
        }
        select.addEventListener('change', () => {
          setPick(st.id, select.value as SfxVariant);
        });
        grp.append(select);
        selRow.append(grp);
      }

      const flowBtn = el('button', 'aud-step aud-flow-btn', '▶ ② 셔터 전체 흐름 재생');
      flowBtn.id = 'btn-shutter-flow';
      flowBtn.type = 'button';
      flowBtn.addEventListener('click', runShutterFlow);

      const flowBarWrap = el('div', 'aud-tr-bar');
      const flowMeta = el('div', 'aud-tr-bar__meta');
      const flowPhase = el('span', 'aud-tr-bar__label', '대기 중 (총 2060ms)');
      flowPhase.id = 'flow-phase-label';
      flowMeta.append(flowPhase, el('span', 'aud-arcade aud-tr-bar__time', '420 + 900 + 220 + 520ms'));
      const flowTrack = el('div', 'aud-tr-bar__track aud-tr-bar__track--pink');
      const flowFill = el('div', 'aud-tr-bar__fill aud-tr-bar__fill--pink');
      flowFill.id = 'flow-bar-fill';
      flowTrack.append(flowFill);
      flowBarWrap.append(flowMeta, flowTrack);

      flowCard.append(flowHead, selRow, flowBtn, flowBarWrap);
      section.append(flowCard);
    }

    root.append(section);
  }

  // 3) 맨 아래 "고른 후보 요약" 패널
  const summarySection = el('section', 'aud-section');
  summarySection.id = 'summary-section';
  const sumCard = el('div', 'aud-step aud-summary-card');
  const sumHead = el('div', 'aud-section__head');
  sumHead.append(
    el('span', 'aud-arcade aud-badge aud-badge--yellow', 'SELECTION SUMMARY'),
    el('h2', 'aud-section__title', '고른 후보 요약'),
    el('p', 'aud-section__desc', '각 소리의 A·B·C를 고른 뒤 한 줄 요약을 복사해 전달해 주세요.'),
  );
  sumCard.append(sumHead);

  const radioGrid = el('div', 'aud-radio-grid');
  for (const id of SFX_IDS) {
    const def = SFX_PRESETS[id];
    const item = el('div', 'aud-radio-row');
    const lbl = el('div', 'aud-radio-row__label');
    lbl.append(el('code', 'aud-id-mini', id), el('span', '', def.title));

    const opts = el('div', 'aud-radio-opts');
    for (const v of SFX_VARIANTS) {
      const optLabel = el('label', 'aud-radio-opt');
      const input = el('input');
      input.type = 'radio';
      input.name = `pick-${id}`;
      input.value = v;
      input.checked = picks[id] === v;
      input.addEventListener('change', () => setPick(id, v));
      optLabel.append(input, el('span', 'aud-arcade', v));
      opts.append(optLabel);
    }
    item.append(lbl, opts);
    radioGrid.append(item);
  }
  sumCard.append(radioGrid);

  const outWrap = el('div', 'aud-summary-out');
  const textarea = el('textarea', 'aud-step aud-summary-text');
  textarea.id = 'summary-text';
  textarea.readOnly = true;
  textarea.rows = 2;

  const copyBtn = el('button', 'aud-step aud-copy-btn', '요약 복사');
  copyBtn.id = 'btn-copy-summary';
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', () => {
    const text = textarea.value;
    const markCopied = () => {
      copyBtn.textContent = '복사 완료!';
      copyBtn.classList.add('is-copied');
      window.setTimeout(() => {
        copyBtn.textContent = '요약 복사';
        copyBtn.classList.remove('is-copied');
      }, 1500);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard
        .writeText(text)
        .then(markCopied)
        .catch(() => {
          textarea.select();
          document.execCommand('copy');
          markCopied();
        });
    } else {
      textarea.select();
      document.execCommand('copy');
      markCopied();
    }
  });

  outWrap.append(textarea, copyBtn);
  sumCard.append(outWrap);
  summarySection.append(sumCard);
  root.append(summarySection);

  updateSummary();

  // 자동화·검증용 읽기 전용 핸들 노출
  (window as unknown as { __sfxAudition?: unknown }).__sfxAudition = {
    ids: SFX_IDS,
    variants: SFX_VARIANTS,
    play: triggerPlay,
    getPicks: () => ({ ...picks }),
    getMasterVolume: () => synth.getMasterVolume(),
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', buildAuditionPage);
} else {
  buildAuditionPage();
}
