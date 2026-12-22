import { describe, expect, it } from 'vitest';
import { createMapAmbient } from './mapAmbient';

/** 모든 메서드 호출을 받아주는 가짜 2D 컨텍스트 */
function fakeCtx(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(obj, key) {
      if (key in obj) return obj[key as string];
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
      return () => undefined;
    },
    set(obj, key, value) {
      obj[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('mapAmbient', () => {
  it('1~5구역은 그리기 함수를, 그 외 존은 null을 돌려준다', () => {
    expect(createMapAmbient('zone_1')).toBeTypeOf('function');
    expect(createMapAmbient('zone_2')).toBeTypeOf('function');
    expect(createMapAmbient('zone_3')).toBeTypeOf('function');
    expect(createMapAmbient('zone_4')).toBeTypeOf('function');
    expect(createMapAmbient('zone_5')).toBeTypeOf('function');
    expect(createMapAmbient('zone_9')).toBeNull();
  });

  it.each(['zone_1', 'zone_2', 'zone_3', 'zone_4', 'zone_5', 'world'])('%s: 20초 분량을 오류 없이 그리고 합성 모드를 원래대로 돌려놓는다', (zoneId) => {
    const draw = createMapAmbient(zoneId)!;
    const ctx = fakeCtx();
    for (let i = 0; i < 600; i++) draw(ctx, i / 30, 1 / 30);
    expect(ctx.globalCompositeOperation).toBe('source-over');
  });
});
