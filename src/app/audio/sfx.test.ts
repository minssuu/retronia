import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SFX_VOLUME,
  SFX_IDS,
  SFX_PRESETS,
  SFX_VARIANTS,
  getVariantDurationMs,
} from './sfxPresets';
import { SfxSynth, computeSfxGain } from './sfxSynth';

function createMockAudioContext() {
  let oscCount = 0;
  let noiseCount = 0;
  let resumeCount = 0;
  let closeCount = 0;

  const makeParam = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });

  const ctx = {
    state: 'suspended' as AudioContextState,
    sampleRate: 44100,
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => {
      resumeCount += 1;
      ctx.state = 'running';
      return Promise.resolve();
    }),
    close: vi.fn(() => {
      closeCount += 1;
      return Promise.resolve();
    }),
    createBuffer: vi.fn((channels: number, length: number) => ({
      numberOfChannels: channels,
      length,
      getChannelData: () => new Float32Array(length),
    })),
    createGain: vi.fn(() => ({
      gain: makeParam(),
      connect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: makeParam(),
      Q: makeParam(),
      connect: vi.fn(),
    })),
    createOscillator: vi.fn(() => {
      oscCount += 1;
      return {
        type: 'sine',
        frequency: makeParam(),
        detune: makeParam(),
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
    }),
    createBufferSource: vi.fn(() => {
      noiseCount += 1;
      return {
        buffer: null,
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    getCounts: () => ({ oscCount, noiseCount, resumeCount, closeCount }),
  };
}

describe('SFX_PRESETS (13종 × A/B/C 파라미터 및 길이 기준)', () => {
  it('defines all 13 required SFX IDs with 3 candidates (A/B/C) each and no fade sound', () => {
    expect(SFX_IDS).toHaveLength(13);
    expect(Object.keys(SFX_PRESETS)).toEqual(SFX_IDS);

    for (const id of SFX_IDS) {
      const def = SFX_PRESETS[id];
      expect(def.id).toBe(id);
      for (const variant of SFX_VARIANTS) {
        const preset = def.variants[variant];
        expect(preset).toBeDefined();
        expect(preset.variant).toBe(variant);
        expect(preset.layers.length).toBeGreaterThan(0);
        if (id === 'toggle') {
          expect(preset.offLayers && preset.offLayers.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('keeps every A/B/C candidate strictly within the spec duration bounds and smooth attack >= 3ms', () => {
    for (const id of SFX_IDS) {
      const def = SFX_PRESETS[id];
      for (const variant of SFX_VARIANTS) {
        const preset = def.variants[variant];
        const onDur = getVariantDurationMs(preset, 'on');
        expect(onDur, `${id}.${variant} duration`).toBeLessThanOrEqual(def.bounds.maxMs);
        if (def.bounds.minMs !== undefined) {
          expect(onDur, `${id}.${variant} min duration`).toBeGreaterThanOrEqual(def.bounds.minMs);
        }

        const allLayerLists = preset.offLayers ? [preset.layers, preset.offLayers] : [preset.layers];
        if (preset.offLayers) {
          const offDur = getVariantDurationMs(preset, 'off');
          expect(offDur, `${id}.${variant}.off duration`).toBeLessThanOrEqual(def.bounds.maxMs);
        }

        for (const list of allLayerLists) {
          for (const layer of list) {
            expect(layer.attackMs, `${id}.${variant} attackMs`).toBeGreaterThanOrEqual(3);
            expect(layer.gain, `${id}.${variant} gentle gain`).toBeLessThanOrEqual(0.3);
            if (layer.kind === 'tone') {
              expect(['sine', 'triangle', 'sawtooth']).toContain(layer.wave);
            }
          }
        }
      }
    }
  });
});

describe('SfxSynth (무음 폴백 · 공용 AudioContext 재사용 · 볼륨 곡선)', () => {
  it('computes squared SFX gain curve cleanly and returns 0 when muted or volume is 0', () => {
    expect(computeSfxGain(DEFAULT_SFX_VOLUME, false)).toBeCloseTo(0.1125, 6);
    expect(computeSfxGain(100, false)).toBeCloseTo(0.45, 6);
    expect(computeSfxGain(0, false)).toBe(0);
    expect(computeSfxGain(80, true)).toBe(0);
    expect(computeSfxGain(-20, false)).toBe(0);
    expect(computeSfxGain(200, false)).toBeCloseTo(0.45, 6);
  });

  it('silently returns false with zero errors when AudioContext is unavailable', () => {
    const synth = new SfxSynth({ createContext: () => null });
    for (const id of SFX_IDS) {
      for (const variant of SFX_VARIANTS) {
        expect(() => synth.play(id, { variant })).not.toThrow();
        expect(synth.play(id, { variant })).toBe(false);
      }
    }
    expect(() => synth.destroy()).not.toThrow();
  });

  it('reuses a single shared AudioContext across plays, schedules tone & noise nodes, and honors mute/volume', () => {
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);
    const synth = new SfxSynth({ createContext: factory, initialVolume: 50 });

    expect(synth.play('tap', { variant: 'B' })).toBe(true);
    expect(synth.play('tr_boot', { variant: 'A' })).toBe(true);
    expect(synth.play('toggle', { variant: 'C', toggleState: 'off' })).toBe(true);

    // Single shared AudioContext reused across all plays
    expect(factory).toHaveBeenCalledTimes(1);
    const counts = mock.getCounts();
    expect(counts.oscCount).toBeGreaterThan(0);
    expect(counts.noiseCount).toBeGreaterThan(0);
    expect(counts.resumeCount).toBe(1);

    // Volume 0 or muted produces no new nodes
    const beforeMuted = mock.getCounts().oscCount;
    expect(synth.play('select', { volume: 0 })).toBe(false);
    synth.setMuted(true);
    expect(synth.play('select', { volume: 80 })).toBe(false);
    expect(mock.getCounts().oscCount).toBe(beforeMuted);

    synth.destroy();
    expect(mock.getCounts().closeCount).toBe(1);
    expect(synth.play('tap')).toBe(false);
  });
});
