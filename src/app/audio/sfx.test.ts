import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SFX_VOLUME,
  SELECTED_SFX,
  SFX_IDS,
  SFX_PRESETS,
  SFX_VARIANTS,
  getVariantDurationMs,
} from './sfxPresets';
import {
  SFX_MAX_CONCURRENT,
  SFX_MIN_REPEAT_MS,
  SfxSynth,
  computeSfxGain,
  type SfxPlayRecord,
} from './sfxSynth';
import {
  resolveLoginSuccessSfx,
  resolveTabBarSfx,
  resolveTransitionSfx,
} from './sfxEvents';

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

describe('SFX_PRESETS (36종 × A/B/C 파라미터 및 길이 기준)', () => {
  it('defines all 36 required SFX IDs with 3 candidates (A/B/C) each and no fade sound', () => {
    expect(SFX_IDS).toHaveLength(36);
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

describe('SELECTED_SFX & event mapping & Stage 2 playback rules', () => {
  afterEach(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  });

  it('uses Inseon confirmed SELECTED_SFX variants by default', () => {
    expect(SELECTED_SFX).toEqual({
      tap: 'A',
      back: 'B',
      toggle: 'B',
      nav: 'A',
      deny: 'C',
      select: 'C',
      login_enter: 'B',
      tr_scan: 'C',
      tr_shutter_close: 'B',
      tr_ready: 'C',
      tr_shutter_open: 'C',
      tr_boot: 'C',
      reward: 'A',
      world_card: 'A',
      warn_open: 'A',
      glitch_burst: 'A',
      crt_off: 'A',
      subtitle_tick: 'A',
      light_bloom: 'A',
      siren_loop: 'A',
      tape_rip: 'A',
      siren_rise: 'A',
      power_down: 'A',
      low_hum: 'A',
      glitch_shatter: 'A',
      tape_pull: 'A',
      glass_crack: 'A',
      slowmo_drag: 'A',
      tape_stretch: 'A',
      tape_snap: 'A',
      power_down_long: 'A',
      flicker_tick: 'A',
      glass_shatter: 'A',
      name_hit: 'A',
      light_swell: 'A',
      glitch_swap: 'A',
    });

    let clock = 0;
    const mock = createMockAudioContext();
    const synth = new SfxSynth({
      createContext: () => mock.ctx,
      now: () => clock,
      maxConcurrent: 20,
    });
    const played: SfxPlayRecord[] = [];
    synth.onPlay((r) => played.push(r));

    for (const id of SFX_IDS) {
      clock += 200;
      expect(synth.play(id)).toBe(true);
    }

    for (const rec of played) {
      expect(rec.variant).toBe(SELECTED_SFX[rec.id]);
    }
    synth.destroy();
  });

  it('maps transitions, tab bar clicks (same-tab silent), and manual vs auto login correctly', () => {
    expect(resolveTransitionSfx('scan')).toBe('tr_scan');
    expect(resolveTransitionSfx('boot')).toBe('tr_boot');
    expect(resolveTransitionSfx('grid', 'closing')).toBe('tr_shutter_close');
    expect(resolveTransitionSfx('grid', 'holding')).toBeNull();
    expect(resolveTransitionSfx('grid', 'ready')).toBe('tr_ready');
    expect(resolveTransitionSfx('grid', 'opening')).toBe('tr_shutter_open');
    expect(resolveTransitionSfx('fade')).toBeNull();
    expect(resolveTransitionSfx('none')).toBeNull();

    // Same tab -> silent; route tab with transition -> null (transition wins); reduced motion -> nav
    expect(resolveTabBarSfx('home', 'home', true)).toBeNull();
    expect(resolveTabBarSfx('story', 'story', false)).toBeNull();
    expect(resolveTabBarSfx('upgrade', 'home', true)).toBeNull();
    expect(resolveTabBarSfx('upgrade', 'home', false)).toBe('nav');
    expect(resolveTabBarSfx('story', 'home', true)).toBeNull();
    expect(resolveTabBarSfx('story', 'home', false)).toBe('nav');

    // Manual login plays login_enter; session restore stays silent
    expect(resolveLoginSuccessSfx('login')).toBe('login_enter');
    expect(resolveLoginSuccessSfx('session-restore')).toBeNull();
    expect(resolveLoginSuccessSfx('navigate')).toBeNull();
  });

  it('enforces first-gesture gate, 40ms same-sound throttle, max 4 concurrent voices, and hidden-tab silence', () => {
    let clock = 1000;
    const mock = createMockAudioContext();
    const synth = new SfxSynth({
      createContext: () => mock.ctx,
      requireUserGesture: true,
      minRepeatMs: SFX_MIN_REPEAT_MS,
      maxConcurrent: SFX_MAX_CONCURRENT,
      now: () => clock,
    });

    // 1) Before first user gesture -> silent
    expect(synth.play('tap')).toBe(false);
    expect(synth.isUnlocked()).toBe(false);

    // First user pointerdown unlocks
    window.dispatchEvent(new Event('pointerdown'));
    expect(synth.isUnlocked()).toBe(true);
    expect(synth.play('tap')).toBe(true);

    // 2) Same-sound rapid repeat within 40ms -> ignored; after 40ms -> plays
    clock += 20;
    expect(synth.play('tap')).toBe(false);
    clock += 25;
    expect(synth.play('tap')).toBe(true);

    // 3) Max 4 simultaneous active voices
    clock += 500; // let earlier taps finish
    expect(synth.play('tr_boot')).toBe(true); // active 1 (1260ms)
    expect(synth.play('login_enter')).toBe(true); // active 2 (820ms)
    expect(synth.play('reward')).toBe(true); // active 3 (860ms)
    expect(synth.play('tr_scan')).toBe(true); // active 4 (480ms)
    expect(synth.play('select')).toBe(false); // 5th blocked!

    // After tr_scan (480ms) finishes, slot opens
    clock += 500;
    expect(synth.play('select')).toBe(true);

    // 4) Tab hidden -> silent
    clock += 500;
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    expect(synth.play('tap')).toBe(false);

    // 5) stop(id) cleanly stops active loop voice without throwing
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    clock += 500;
    expect(synth.play('siren_loop')).toBe(true);
    expect(() => synth.stop('siren_loop', 120)).not.toThrow();

    synth.destroy();
  });
});
