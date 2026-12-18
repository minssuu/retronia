import { createElement } from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  CUTSCENE_BG_SWAP_BURSTS_MS,
  CUTSCENE_HOLO_BLINKS_MS,
  CUTSCENE_HOLO_SLIPS_MS,
  CUTSCENE_LUCID_FLICKER_DIPS_MS,
  CUTSCENE_RETURN_GLITCH_BURSTS_MS,
  CUTSCENE_V4_CONFIG,
  CUTSCENE_V5_CONFIG,
} from './cutsceneTimeline';
import { LucidShatterCanvas, buildLucidFractureModel } from './LucidShatterCanvas';

describe('LucidShatterCanvas fracture model & v5 shatter/hologram rules', () => {
  it('generates 80~140 fine glass shards (>= 60), quiet 0.15s cracks from center-right, and finishes all shards within 1.6s', () => {
    expect(CUTSCENE_V5_CONFIG.lucidCrackDurationMs).toBe(150);
    const durationMs =
      CUTSCENE_V4_CONFIG.subLucidShatterEndMs - CUTSCENE_V4_CONFIG.subLucidShatterStartMs;
    const model = buildLucidFractureModel({
      crackDurationMs: CUTSCENE_V5_CONFIG.lucidCrackDurationMs,
      totalDurationMs: durationMs,
    });

    expect(model.shards.length).toBeGreaterThanOrEqual(60);
    expect(model.shards.length).toBeGreaterThanOrEqual(80);
    expect(model.shards.length).toBeLessThanOrEqual(140);

    // Impact origin is slightly right of horizontal center
    expect(model.impactX).toBeGreaterThan(model.boxWidth * 0.5);
    expect(model.cracks.length).toBeGreaterThanOrEqual(20);

    // Sparkle dust count in 10~20 range
    expect(model.dust.length).toBeGreaterThanOrEqual(10);
    expect(model.dust.length).toBeLessThanOrEqual(20);

    // Center shards depart earlier than outer shards, and 100% finish within 1600ms
    let minDepart = Infinity;
    let maxDepart = 0;
    for (const sh of model.shards) {
      minDepart = Math.min(minDepart, sh.departMs);
      maxDepart = Math.max(maxDepart, sh.departMs);
      expect(sh.departMs).toBeGreaterThanOrEqual(CUTSCENE_V5_CONFIG.lucidCrackDurationMs);
      expect(sh.departMs + sh.lifeMs).toBeLessThanOrEqual(durationMs);
    }
    expect(maxDepart - minDepart).toBeGreaterThan(100);
    expect(maxDepart - minDepart).toBeLessThanOrEqual(270);
  }, 30000);

  it('draws ZERO white circular impact flash (no arc / radial gradient orb) at shatter start', () => {
    const arcSpy = vi.fn();
    const radialSpy = vi.fn();
    const fakeCtx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      fillRect: vi.fn(),
      measureText: vi.fn(() => ({ width: 32 })),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(216 * 76 * 4) })),
      arc: arcSpy,
      createRadialGradient: radialSpy,
      font: '',
      fillStyle: '',
      strokeStyle: '',
      shadowColor: '',
      shadowBlur: 0,
      lineWidth: 1,
      lineCap: 'round',
      textAlign: 'left',
      textBaseline: 'middle',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
    };

    const getCtxSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);
    let capturedRaf: FrameRequestCallback | null = null;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      capturedRaf = cb;
      return 1;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { getByTestId, unmount } = render(createElement(LucidShatterCanvas));
    const stage = getByTestId('world-restricted-subtitle');
    expect(stage).toHaveAttribute('data-impact-flash', 'none');

    // Run crack frame at t=50ms (inside 0~150ms crack phase)
    if (capturedRaf) {
      (capturedRaf as FrameRequestCallback)(performance.now() + 50);
    }
    expect(arcSpy).not.toHaveBeenCalled();
    expect(radialSpy).not.toHaveBeenCalled();

    unmount();
    getCtxSpy.mockRestore();
    rafSpy.mockRestore();
    cancelSpy.mockRestore();
  }, 30000);

  it('keeps every v4/v5 glitch burst & holo blink/slip strictly short (40~120ms, never >= 300ms)', () => {
    const allBursts = [
      ...CUTSCENE_RETURN_GLITCH_BURSTS_MS,
      ...CUTSCENE_BG_SWAP_BURSTS_MS,
      ...CUTSCENE_LUCID_FLICKER_DIPS_MS,
      ...CUTSCENE_HOLO_BLINKS_MS,
      ...CUTSCENE_HOLO_SLIPS_MS,
    ];
    for (const b of allBursts) {
      expect(b.durationMs).toBeGreaterThanOrEqual(40);
      expect(b.durationMs).toBeLessThanOrEqual(120);
      expect(b.durationMs).toBeLessThan(300);
    }
  }, 30000);
});
