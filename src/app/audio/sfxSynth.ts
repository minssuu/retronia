import {
  DEFAULT_SFX_VOLUME,
  SFX_MAX_GAIN,
  SFX_PRESETS,
  type SfxFilterSpec,
  type SfxId,
  type SfxLayerSpec,
  type SfxNoiseLayer,
  type SfxToggleState,
  type SfxToneLayer,
  type SfxVariant,
} from './sfxPresets';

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
  defaultVariant?: SfxVariant;
  initialVolume?: number;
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
 * - AudioContext가 없는 환경(테스트·구형 브라우저)에서는 오류 없이 조용히 false를 반환합니다.
 * - 모든 레이어는 최소 3ms 어택으로 클릭 노이즈를 방지합니다.
 */
export class SfxSynth {
  private createContext: () => AudioContext | null;
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private defaultVariant: SfxVariant;
  private masterVolume: number;
  private muted = false;
  private destroyed = false;

  constructor(options?: SfxSynthOptions) {
    this.createContext = options?.createContext ?? defaultCreateAudioContext;
    this.defaultVariant = options?.defaultVariant ?? 'A';
    this.masterVolume = clampVolume(options?.initialVolume ?? DEFAULT_SFX_VOLUME);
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
      // 재현 가능한 결정적 LCG 노이즈(부드러운 스펙트럼)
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
    gainNode.connect(ctx.destination);

    osc.start(t0);
    osc.stop(t0 + durSec + 0.005);
  }

  private scheduleNoise(
    ctx: AudioContext,
    layer: SfxNoiseLayer,
    baseTime: number,
    masterGain: number,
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
    gainNode.connect(ctx.destination);

    src.start(t0);
    src.stop(t0 + durSec + 0.005);
  }

  private scheduleLayers(
    ctx: AudioContext,
    layers: readonly SfxLayerSpec[],
    masterGain: number,
  ): void {
    const baseTime = ctx.currentTime + 0.004;
    for (const layer of layers) {
      if (layer.kind === 'tone') {
        this.scheduleTone(ctx, layer, baseTime, masterGain);
      } else {
        this.scheduleNoise(ctx, layer, baseTime, masterGain);
      }
    }
  }

  /**
   * 효과음을 즉석 합성해 재생합니다.
   * - AudioContext 미지원·음소거·볼륨 0이면 오류 없이 false를 반환합니다.
   */
  play(id: SfxId, options?: SfxPlayOptions): boolean {
    if (this.destroyed || this.muted) return false;
    const def = SFX_PRESETS[id];
    if (!def) return false;

    const vol = typeof options?.volume === 'number' ? options.volume : this.masterVolume;
    const masterGain = computeSfxGain(vol, this.muted);
    if (masterGain <= 0) return false;

    const ctx = this.ensureContext();
    if (!ctx) return false;

    const variant = options?.variant ?? this.defaultVariant;
    const preset = def.variants[variant] ?? def.variants.A;
    const layers =
      options?.toggleState === 'off' && preset.offLayers ? preset.offLayers : preset.layers;

    try {
      this.scheduleLayers(ctx, layers, masterGain);
      return true;
    } catch {
      return false;
    }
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
    this.ensureContext();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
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

export const sharedSfxSynth = new SfxSynth();
