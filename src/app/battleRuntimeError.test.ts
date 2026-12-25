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
    // createImageBitmap은 쥐고 있으면 크롬 탭이 죽고, close()하면 원본 <img>까지 비어 캐릭터·배경이 안 그려진다.
    expect(html).not.toContain('createImageBitmap(');
    expect(html).toContain('await im.decode();draw.call(x,im,0,0)');
    // 시계가 거꾸로 가도 타격 정지 시간이 불어나 전투가 멈추지 않아야 한다.
    expect(html).toContain('Math.max(0,Math.min(.05,(ms-last)/1000))');
    // 충돌 판정용 그림은 전투 중이 아니라 로딩 중에 만든다(처음 닿을 때 0.2초 넘게 멈추던 문제).
    if (html.includes('function mask(k,f,d)')) expect(html).toContain('try{warmMasks()}');
    const list = JSON.parse(/__preloadList=(\[.*?\])/.exec(html)?.[1] ?? '[]') as string[];
    expect(list.length).toBeGreaterThan(0);
    const missing = list.filter((n) => !fs.existsSync(path.join(root, stage, 'assets', n)));
    expect(missing).toEqual([]);
  });
});
