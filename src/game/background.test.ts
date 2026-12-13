import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { Background } from './background'

afterEach(() => vi.unstubAllGlobals())

const index = JSON.parse(readFileSync('assets/game/backgrounds/backgrounds.json', 'utf8')) as Record<string, { file: string; groundLine: number }>

it('every stage background exists in the background index', () => {
  for (const file of readdirSync('data/stages')) {
    const stage = JSON.parse(readFileSync('data/stages/' + file, 'utf8'))
    expect(index[stage.background], file).toBeDefined()
  }
})

it('falls back to shapes without a base url or background id', () => {
  const ctx = {} as CanvasRenderingContext2D
  expect(new Background('', 'log_snow_cliffs', () => {}).draw(ctx, 0, 384, 204, 0, 240)).toBe(false)
  expect(new Background('/assets/game/', undefined, () => {}).draw(ctx, 0, 384, 204, 0, 240)).toBe(false)
})

it('aligns groundLine to groundY and mirrors every other tile', async () => {
  const image = { width: 100, height: 50, close: vi.fn() }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('.json')
    ? { ok: true, json: async () => ({ bg: { file: 'bg.jpg', width: 100, height: 50, groundLine: 40 } }) }
    : { ok: true, blob: async () => new Blob() }))
  vi.stubGlobal('createImageBitmap', vi.fn(async () => image))
  const refresh = vi.fn()
  const bg = new Background('/g', 'bg', refresh)
  await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  const calls: number[][] = []
  const scales: number[][] = []
  const ctx = { fillRect: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(),
    scale: (x: number, y: number) => scales.push([x, y]),
    drawImage: (_: unknown, ...args: number[]) => calls.push(args) } as unknown as CanvasRenderingContext2D
  // groundY 80 / groundLine 40 → 2배. 타일 폭 200, 높이 100
  expect(bg.draw(ctx, 150, 300, 80, 0, 120)).toBe(true)
  expect(calls[0]).toEqual([-150, 0, 201, 100])
  expect(calls.length).toBe(3)
  expect(scales).toEqual([[-1, 1]])
  bg.destroy()
  expect(image.close).toHaveBeenCalled()
})
