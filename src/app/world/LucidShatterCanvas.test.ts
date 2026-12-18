import { describe, expect, it } from 'vitest';
import {
  CUTSCENE_BG_SWAP_BURSTS_MS,
  CUTSCENE_LUCID_FLICKER_DIPS_MS,
  CUTSCENE_RETURN_GLITCH_BURSTS_MS,
  CUTSCENE_V4_CONFIG,
} from './cutsceneTimeline';
import { buildLucidFractureModel } from './LucidShatterCanvas';

describe('LucidShatterCanvas fracture model & v4 glitch rules', () => {
  it('generates 80~140 fine glass shards (>= 60), cracks from center-right, and finishes all shards within 1.6s', () => {
    const durationMs =
      CUTSCENE_V4_CONFIG.subLucidShatterEndMs - CUTSCENE_V4_CONFIG.subLucidShatterStartMs;
    const model = buildLucidFractureModel({
      crackDurationMs: CUTSCENE_V4_CONFIG.lucidCrackDurationMs,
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
      expect(sh.departMs).toBeGreaterThanOrEqual(CUTSCENE_V4_CONFIG.lucidCrackDurationMs);
      expect(sh.departMs + sh.lifeMs).toBeLessThanOrEqual(durationMs);
    }
    expect(maxDepart - minDepart).toBeGreaterThan(100);
    expect(maxDepart - minDepart).toBeLessThanOrEqual(270);
  });

  it('keeps every v4 glitch burst strictly short (40~120ms, never >= 300ms)', () => {
    const allBursts = [
      ...CUTSCENE_RETURN_GLITCH_BURSTS_MS,
      ...CUTSCENE_BG_SWAP_BURSTS_MS,
      ...CUTSCENE_LUCID_FLICKER_DIPS_MS,
    ];
    for (const b of allBursts) {
      expect(b.durationMs).toBeGreaterThanOrEqual(40);
      expect(b.durationMs).toBeLessThanOrEqual(120);
      expect(b.durationMs).toBeLessThan(300);
    }
  });
});
