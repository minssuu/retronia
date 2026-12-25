import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { CreateGame, GameStartOptions } from '@/shared/game-interface';
import { BATTLE_RUNTIME_ERROR } from './battleRuntimeError';
import { createStage11Game } from './stage11Game';
import { createStage16Game } from './stage12Game';
import { createStage25Game } from './stage21Game';
import { createStage35Game } from './stage31Game';

const options = {
  stageId: 'stage_x',
  companions: [],
  avatar: {},
  seenEventIds: [],
  data: { skills: {}, stage: {} },
  assetBaseUrl: '/assets/game/',
} as unknown as GameStartOptions;

const cases: [string, CreateGame][] = [
  ['11', createStage11Game],
  ['16', createStage16Game],
  ['25', createStage25Game],
  ['35', createStage35Game],
];

describe('전투 안전장치', () => {
  it.each(cases)('stage%s: fatal 신호를 다시 시작·나가기 창으로 넘긴다', (key, create) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const game = create(host, options);
    const onError = vi.fn();
    game.on('error', onError);
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: `retronia-stage${key}`, kind: 'fatal' },
        source: host.querySelector('iframe')!.contentWindow,
      }),
    );
    expect(onError).toHaveBeenCalledWith({
      code: 'RUNTIME',
      message: BATTLE_RUNTIME_ERROR,
      fatal: true,
    });
    game.destroy();
  });

  const root = path.resolve(process.cwd(), 'public');
  const stages = fs.readdirSync(root).filter((n) => /^stage\d+$/.test(n));

  it.each(stages)('%s: 게임 루프가 안전장치를 거치고, 미리 받을 그림이 모두 있다', (stage) => {
    const html = fs.readFileSync(path.join(root, stage, 'index.html'), 'utf8');
    expect(html).toContain("__guard.run('step'");
    expect(html).toContain("__guard.run('render'");
    // 푼 그림을 쥐고 있으면 전투를 옮겨 갈 때 크롬 탭이 강제 종료된다. 그린 즉시 버려야 한다.
    expect(html).toContain('once.close()');
    expect(html).not.toContain('bitmaps');
    const list = JSON.parse(/__preloadList=(\[.*?\])/.exec(html)?.[1] ?? '[]') as string[];
    expect(list.length).toBeGreaterThan(0);
    const missing = list.filter((n) => !fs.existsSync(path.join(root, stage, 'assets', n)));
    expect(missing).toEqual([]);
  });
});
