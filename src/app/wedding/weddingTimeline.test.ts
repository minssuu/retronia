import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getWeddingIllustrationUrl, getWeddingScript } from '@/services';
import type { CompanionId } from '@/ui/tokens';
import { WEDDING_ART_HEIGHT, WEDDING_ART_WIDTH, WEDDING_SCENES } from './weddingScenes';
import { createWeddingTimeline, WEDDING_SONG_HIT_SEC } from './weddingTimeline';

const IDS: CompanionId[] = ['log', 'crack', 'cache', 'tilt'];
/** 9:16 기본, 길쭉한 폰, PC 틀 */
const SCREENS = [
  [360, 640],
  [390, 844],
  [430, 932],
  [506, 900],
] as const;

function build(id: CompanionId) {
  return createWeddingTimeline(WEDDING_SCENES[id], getWeddingScript(id)!.vow![1]!.lines.join(' '));
}

describe('웨딩 컷씬', () => {
  it.each(IDS)('%s: 고백 8줄 + 서약 2마디와 웨딩 그림이 준비되어 있다', (id) => {
    const script = getWeddingScript(id)!;
    expect(script.lines).toHaveLength(8);
    expect(script.lines[0]!.speaker).toBe('narration');
    expect(script.vow).toHaveLength(2);
    expect(script.vow!.every((v) => v.speaker === id && v.lines.length > 0)).toBe(true);
    const file = getWeddingIllustrationUrl(id, '/').slice(1);
    expect(existsSync(resolve(process.cwd(), 'public', file))).toBe(true);
  });

  it.each(IDS)('%s: 어떤 화면 비율에서도 그림 밖이 보이지 않고 카메라가 튀지 않는다', (id) => {
    const { evaluate, marks } = build(id);
    for (const [w, h] of SCREENS) {
      let prev: { x: number; y: number; s: number } | null = null;
      for (let t = marks.reveal; t <= marks.end; t += 1 / 60) {
        const f = evaluate(t, w, h);
        const right = f.art.x + WEDDING_ART_WIDTH * f.art.scale;
        const bottom = f.art.y + WEDDING_ART_HEIGHT * f.art.scale;
        expect(f.art.x).toBeLessThanOrEqual(0.01);
        expect(f.art.y).toBeLessThanOrEqual(0.01);
        expect(right).toBeGreaterThanOrEqual(f.rect.width - 0.01);
        expect(bottom).toBeGreaterThanOrEqual(f.rect.height - 0.01);
        // 화면 한가운데에 보이는 그림 위치가 프레임마다 조금씩만 움직인다
        const cur = {
          x: (f.rect.width / 2 - f.art.x) / f.art.scale,
          y: (f.rect.height / 2 - f.art.y) / f.art.scale,
          s: f.art.scale,
        };
        if (prev) {
          expect(Math.abs(cur.x - prev.x)).toBeLessThan(5);
          expect(Math.abs(cur.y - prev.y)).toBeLessThan(5);
          expect(Math.abs(cur.s / prev.s - 1)).toBeLessThan(0.03);
        }
        prev = cur;
      }
    }
  });

  it.each(IDS)('%s: 웨딩 곡의 팡파르가 그림이 카드로 들어앉는 순간에 울린다', (id) => {
    const { evaluate, marks } = build(id);
    // 홈 곡이 꺼진 뒤, 반지가 보이는 순간 전후로 시작한다
    expect(marks.music).toBeGreaterThan(1.5);
    expect(Math.abs(marks.music - marks.reveal)).toBeLessThan(1.3);
    const from = evaluate(marks.card, 390, 844).rect.width;
    const to = evaluate(marks.end, 390, 844).rect.width;
    const atHit = evaluate(marks.music + WEDDING_SONG_HIT_SEC, 390, 844).rect.width;
    const progress = (from - atHit) / (from - to);
    expect(progress).toBeGreaterThan(0.35);
    expect(progress).toBeLessThan(0.65);
  });

  it('그림은 암전이 완전히 내려온 뒤에만 깔리고, 서약 → 카드 순서로 이어진다', () => {
    const { evaluate, marks } = build('log');
    for (let t = 0; t < marks.reveal; t += 0.05) {
      const f = evaluate(t, 390, 844);
      if (f.artVisible) expect(f.blackout).toBe(1);
    }
    expect(evaluate(marks.reveal - 0.01, 390, 844).blackout).toBe(1);
    expect(evaluate(marks.reveal, 390, 844).artVisible).toBe(true);
    expect(marks.revealEnd).toBeLessThan(marks.vowLine1);
    expect(marks.vowLine1).toBeLessThan(marks.vowLine2);
    expect(marks.vowLine2).toBeLessThan(marks.card);
    const beforeCard = evaluate(marks.card, 390, 844);
    expect(beforeCard.vow.line2Chars).toBe(Array.from('…보내 달라는 말만 빼고.').length);
    expect(beforeCard.card.active).toBe(false);
    const end = evaluate(marks.end + 1, 390, 844);
    expect(end.card.ui).toBe(1);
    expect(end.vow.shade).toBe(0);
  });
});
