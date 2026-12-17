import {
  DEFAULT_SFX_VOLUME,
  SELECTED_SFX,
  SFX_MAX_GAIN,
  SFX_PRESETS,
  getVariantDurationMs,
  type SfxFilterSpec,
  type SfxId,
  type SfxLayerSpec,
  type SfxNoiseLayer,
  type SfxToggleState,
  type SfxToneLayer,
  type SfxVariant,
} from './sfxPresets';

export const SFX_MIN_REPEAT_MS = 40;
export const SFX_MAX_CONCURRENT = 4;

export interface SfxPlayOptions {
  variant?: SfxVariant;
  /** 0~100 스케일. 생략 시 마스터 볼륨 사용 */
  volume?: number;
  /** toggle 사운드 전용: 'on'(위로) / 'off'(아래로) */
  toggleState?: SfxToggleState;
}

export interface SfxSynthOptions {
  /** 테스트·커스텀 환경용 AudioContext 팩토리 주입 */
  createContext?: () => AudioContext | null;
  /** 생략 시 SELECTED_SFX[id] 사용 */
  defaultVariant?: SfxVariant;
  initialVolume?: number;
  /** true이면 첫 사용자 입력(pointerdown/keydown/touchstart/click) 전에는 무음 */
  requireUserGesture?: boolean;
  /** 같은 소리 연타 무시 간격(ms). 기본 40ms */
  minRepeatMs?: number;
  /** 동시 재생 허용 최대 효과음 개수. 기본 4개 */
  maxConcurrent?: number;
  /** 테스트용 시계 주입 */
  now?: () => number;
}

export interface SfxPlayRecord {
  id: SfxId;
  variant: SfxVariant;
  toggleState: SfxToggleState;
  timeMs: number;
}

function clampVolume(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_SFX_VOLUME;
  }
  return Math.max(0, Math.min(100, Math.round(raw)));
}

/**
 * 효과음 출력 곡선: (volume / 100)^2 × 0.45
 * - 기본 50 → 마스터 게인 0.1125 (각 레이어 0.14~0.25와 곱해져 BGM 0.08 위에 은은하게 얹힘)
 */
export function computeSfxGain(volume: number = DEFAULT_SFX_VOLUME, muted = false): number {
  if (muted) return 0;
  const clamped = clampVolume(volume);
  const norm = clamped / 100;
  return norm * norm * SFX_MAX_GAIN;
}

function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Web Audio API 즉석 합성 UI 효과음 엔진.
 * - 공용 AudioContext 하나를 지연 생성·재사용하며 HTMLAudioElement 기반 BGM 플레이어와 충돌하지 않습니다.
 * - 첫 사용자 입력 전 무음, 같은 소리 40ms 연타 무시, 동시 최대 4개 제한, 탭 숨김 시 무음.
 * - AudioContext가 없는 환경(테스트·구형 브라우저)에서는 오류 없이 조용히 false를 반환합니다.
 */
export class SfxSynth {
  private createContext: () => AudioContext | null;
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private defaultVariant?: SfxVariant;
  private masterVolume: number;
  private muted = false;
  private destroyed = false;

  private requireUserGesture: boolean;
  private unlocked: boolean;
  private minRepeatMs: number;
  private maxConcurrent: number;
  private now: () => number;

  private lastPlayedAt = new Map<SfxId, number>();
  private activeVoiceEnds: Array<{ id: SfxId; endMs: number }> = [];
  private activeVoiceGains = new Map<SfxId, Array<{ gainNode: GainNode; endAtCtxTime: number }>>();
  private listenersBound = false;
  private playListeners = new Set<(record: SfxPlayRecord) => void>();

  constructor(options?: SfxSynthOptions) {
    this.createContext = options?.createContext ?? defaultCreateAudioContext;
    this.defaultVariant = options?.defaultVariant;
    this.masterVolume = clampVolume(options?.initialVolume ?? DEFAULT_SFX_VOLUME);
    this.requireUserGesture = options?.requireUserGesture ?? false;
    this.unlocked = !this.requireUserGesture;
    this.minRepeatMs = options?.minRepeatMs ?? SFX_MIN_REPEAT_MS;
    this.maxConcurrent = options?.maxConcurrent ?? SFX_MAX_CONCURRENT;
    this.now =
      options?.now ??
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

    if (this.requireUserGesture) {
      this.bindGestureListeners();
    }
  }

  private handleUserGesture = (): void => {
    if (this.destroyed) return;
    this.unlocked = true;
    this.unbindGestureListeners();
  };

  private bindGestureListeners(): void {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;
    window.addEventListener('pointerdown', this.handleUserGesture, { capture: true, passive: true });
    window.addEventListener('keydown', this.handleUserGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', this.handleUserGesture, { capture: true, passive: true });
    window.addEventListener('click', this.handleUserGesture, { capture: true, passive: true });
  }

  private unbindGestureListeners(): void {
    if (!this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = false;
    window.removeEventListener('pointerdown', this.handleUserGesture, true);
    window.removeEventListener('keydown', this.handleUserGesture, true);
    window.removeEventListener('touchstart', this.handleUserGesture, true);
    window.removeEventListener('click', this.handleUserGesture, true);
  }

  private ensureContext(): AudioContext | null {
    if (this.destroyed) return null;
    if (!this.ctx) {
      this.ctx = this.createContext();
    }
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      try {
        void this.ctx.resume().catch(() => {});
      } catch {
        // ignore
      }
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 0x51a7c3d9;
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 0xffffffff) * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private createFilter(
    ctx: AudioContext,
    spec: SfxFilterSpec,
    t0: number,
    durSec: number,
  ): BiquadFilterNode {
    const filter = ctx.createBiquadFilter();
    filter.type = spec.type;
    const fStart = Math.max(40, spec.freqStart);
    filter.frequency.setValueAtTime(fStart, t0);
    if (typeof spec.freqEnd === 'number' && spec.freqEnd > 0 && spec.freqEnd !== spec.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, spec.freqEnd), t0 + durSec);
    }
    if (typeof spec.q === 'number') {
      filter.Q.setValueAtTime(spec.q, t0);
    }
    return filter;
  }

  private scheduleEnvelope(
    gainNode: GainNode,
    t0: number,
    durSec: number,
    peakGain: number,
    attackMs: number,
    releaseMs: number,
  ): void {
    const safePeak = Math.max(0.0001, peakGain);
    const atkSec = Math.min(durSec * 0.5, Math.max(0.003, attackMs / 1000));
    const relSec = Math.min(durSec - atkSec, Math.max(0.004, releaseMs / 1000));
    const tPeak = t0 + atkSec;
    const tRelStart = Math.max(tPeak, t0 + durSec - relSec);
    const tEnd = t0 + durSec;

    gainNode.gain.setValueAtTime(0.0001, t0);
    gainNode.gain.linearRampToValueAtTime(safePeak, tPeak);
    if (tRelStart > tPeak + 0.0005) {
      gainNode.gain.setValueAtTime(safePeak, tRelStart);
    }
    gainNode.gain.exponentialRampToValueAtTime(0.0001, Math.max(tPeak + 0.001, tEnd - 0.001));
    gainNode.gain.linearRampToValueAtTime(0, tEnd);
  }

  private scheduleTone(
    ctx: AudioContext,
    layer: SfxToneLayer,
    baseTime: number,
    masterGain: number,
    voiceMaster?: GainNode,
  ): void {
    const t0 = baseTime + layer.startMs / 1000;
    const durSec = Math.max(0.008, layer.durationMs / 1000);
    const osc = ctx.createOscillator();
    osc.type = layer.wave;

    const fStart = Math.max(20, layer.freqStart);
    osc.frequency.setValueAtTime(fStart, t0);
    if (typeof layer.freqEnd === 'number' && layer.freqEnd > 0 && layer.freqEnd !== layer.freqStart) {
      const fEnd = Math.max(20, layer.freqEnd);
      if (layer.freqCurve === 'lin') {
        osc.frequency.linearRampToValueAtTime(fEnd, t0 + durSec);
      } else {
        osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + durSec);
      }
    }
    if (typeof layer.detune === 'number' && layer.detune !== 0) {
      osc.detune.setValueAtTime(layer.detune, t0);
    }

    const gainNode = ctx.createGain();
    this.scheduleEnvelope(
      gainNode,
      t0,
      durSec,
      layer.gain * masterGain,
      layer.attackMs,
      layer.releaseMs,
    );

    if (layer.filter) {
      const filter = this.createFilter(ctx, layer.filter, t0, durSec);
      osc.connect(filter);
      filter.connect(gainNode);
    } else {
      osc.connect(gainNode);
    }
    gainNode.connect(voiceMaster ?? ctx.destination);

    osc.start(t0);
    osc.stop(t0 + durSec + 0.005);
  }

  private scheduleNoise(
    ctx: AudioContext,
    layer: SfxNoiseLayer,
    baseTime: number,
    masterGain: number,
    voiceMaster?: GainNode,
  ): void {
    const buffer = this.getNoiseBuffer(ctx);
    if (!buffer) return;
    const t0 = baseTime + layer.startMs / 1000;
    const durSec = Math.max(0.008, layer.durationMs / 1000);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.createFilter(ctx, layer.filter, t0, durSec);
    const gainNode = ctx.createGain();
    this.scheduleEnvelope(
      gainNode,
      t0,
      durSec,
      layer.gain * masterGain,
      layer.attackMs,
      layer.releaseMs,
    );

    src.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(voiceMaster ?? ctx.destination);

    src.start(t0);
    src.stop(t0 + durSec + 0.005);
  }

  private scheduleLayers(
    ctx: AudioContext,
    id: SfxId,
    layers: readonly SfxLayerSpec[],
    masterGain: number,
    durationMs: number,
  ): void {
    const baseTime = ctx.currentTime + 0.004;
    const voiceMaster = ctx.createGain();
    voiceMaster.gain.setValueAtTime(1, baseTime);
    voiceMaster.connect(ctx.destination);

    const endAtCtxTime = baseTime + durationMs / 1000 + 0.05;
    const existing = (this.activeVoiceGains.get(id) ?? []).filter(
      (entry) => entry.endAtCtxTime > ctx.currentTime,
    );
    existing.push({ gainNode: voiceMaster, endAtCtxTime });
    this.activeVoiceGains.set(id, existing);

    for (const layer of layers) {
      if (layer.kind === 'tone') {
        this.scheduleTone(ctx, layer, baseTime, masterGain, voiceMaster);
      } else {
        this.scheduleNoise(ctx, layer, baseTime, masterGain, voiceMaster);
      }
    }
  }

  /**
   * 효과음을 즉석 합성해 재생합니다.
   * - 첫 입력 전·탭 숨김·음소거·볼륨 0·40ms 연타·동시 4개 초과·AudioContext 미지원 시 오류 없이 false 반환.
   */
  play(id: SfxId, options?: SfxPlayOptions): boolean {
    if (this.destroyed || this.muted) return false;
    if (this.requireUserGesture && !this.unlocked) return false;
    if (typeof document !== 'undefined' && document.hidden) return false;

    const def = SFX_PRESETS[id];
    if (!def) return false;

    const vol = typeof options?.volume === 'number' ? options.volume : this.masterVolume;
    const masterGain = computeSfxGain(vol, this.muted);
    if (masterGain <= 0) return false;

    const nowMs = this.now();

    // 같은 소리 40ms 이내 연타 무시
    if (this.minRepeatMs > 0) {
      const prevTime = this.lastPlayedAt.get(id);
      if (prevTime !== undefined && nowMs - prevTime < this.minRepeatMs) {
        return false;
      }
    }

    // 동시 재생 최대 4개 제한
    this.activeVoiceEnds = this.activeVoiceEnds.filter((entry) => entry.endMs > nowMs);
    if (this.maxConcurrent > 0 && this.activeVoiceEnds.length >= this.maxConcurrent) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) return false;

    const variant = options?.variant ?? this.defaultVariant ?? SELECTED_SFX[id];
    const toggleState = options?.toggleState ?? 'on';
    const preset = def.variants[variant] ?? def.variants.A;
    const layers =
      toggleState === 'off' && preset.offLayers ? preset.offLayers : preset.layers;
    const durationMs = getVariantDurationMs(preset, toggleState);

    try {
      this.scheduleLayers(ctx, id, layers, masterGain, durationMs);
      this.lastPlayedAt.set(id, nowMs);
      this.activeVoiceEnds.push({ id, endMs: nowMs + Math.max(16, durationMs) });
      const record: SfxPlayRecord = { id, variant, toggleState, timeMs: nowMs };
      for (const listener of this.playListeners) {
        listener(record);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 특정 효과음(예: siren_loop, low_hum)의 재생 중인 보이스를 부드럽게 페이드아웃해 멈춘다.
   */
  stop(id: SfxId, fadeMs = 120): void {
    this.activeVoiceEnds = this.activeVoiceEnds.filter((entry) => entry.id !== id);
    const entries = this.activeVoiceGains.get(id);
    if (!entries || entries.length === 0) return;
    this.activeVoiceGains.delete(id);

    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const fadeSec = Math.max(0.015, fadeMs / 1000);
    for (const { gainNode } of entries) {
      try {
        if (typeof gainNode.gain.cancelScheduledValues === 'function') {
          gainNode.gain.cancelScheduledValues(now);
        }
        gainNode.gain.setValueAtTime(1, now);
        gainNode.gain.linearRampToValueAtTime(0, now + fadeSec);
      } catch {
        // ignore mock AudioParam limitations
      }
    }
  }

  onPlay(listener: (record: SfxPlayRecord) => void): () => void {
    this.playListeners.add(listener);
    return () => this.playListeners.delete(listener);
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = clampVolume(volume);
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  isSupported(): boolean {
    if (this.ctx) return true;
    if (typeof window === 'undefined') return false;
    return (
      typeof window.AudioContext === 'function' ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext ===
        'function'
    );
  }

  unlock(): void {
    this.unlocked = true;
    this.unbindGestureListeners();
    this.ensureContext();
  }

  resetThrottles(): void {
    this.lastPlayedAt.clear();
    this.activeVoiceEnds = [];
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.unbindGestureListeners();
    this.playListeners.clear();
    this.lastPlayedAt.clear();
    this.activeVoiceEnds = [];
    this.activeVoiceGains.clear();
    this.noiseBuffer = null;
    if (this.ctx && typeof this.ctx.close === 'function') {
      try {
        void this.ctx.close().catch(() => {});
      } catch {
        // ignore
      }
    }
    this.ctx = null;
  }
}

export const sharedSfxSynth = new SfxSynth({ requireUserGesture: true });

let activeUiSfxSynth: SfxSynth = sharedSfxSynth;

export function getActiveUiSfxSynth(): SfxSynth {
  return activeUiSfxSynth;
}

export function setActiveUiSfxSynth(synth: SfxSynth): void {
  activeUiSfxSynth = synth;
}

export function playUiSfx(id: SfxId, options?: SfxPlayOptions): boolean {
  return activeUiSfxSynth.play(id, options);
}

export function stopUiSfx(id: SfxId, fadeMs = 120): void {
  activeUiSfxSynth.stop(id, fadeMs);
}

/**
 * 추후 새 일러스트 해금·호감도 단계 상승 연출 화면 연결 시 호출할 진입점.
 */
export function playRewardSfx(options?: Omit<SfxPlayOptions, 'toggleState'>): boolean {
  return activeUiSfxSynth.play('reward', options);
}
