import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import testValues from '../../data/test-values.json'
import type { GameStartOptions } from '../shared/game-interface'
import { mount } from './index'

const options: GameStartOptions = {
  stageId: 'test', assetBaseUrl: '', companions: ['log'], data: { testValues },
  avatar: { eyes: null, top: null, bottom: null, onepiece: null, hair: null,
    shoes: null, handProp: null, headAccessory: null },
}
const stage = document.createElement('div')
const transform = vi.fn()
const translate = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return { canvas: this, setTransform: transform, fillRect: vi.fn(), translate } as unknown as CanvasRenderingContext2D
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it.each(['hidden', 'blur'] as const)('pauses on %s and ignores input until explicit resume', async reason => {
  const paused = vi.fn()
  const resumed = vi.fn()
  let position = 0
  const game = mount(stage, options, world => {
    position = world.x
    expect(world.held.size).toBe(0)
    expect(world.y).toBe(testValues.view.groundY)
  })
  game.on('ready', game.start)
  game.on('paused', paused)
  game.on('resumed', resumed)
  await Promise.resolve()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(reason === 'hidden')
  if (reason === 'hidden') document.dispatchEvent(new Event('visibilitychange'))
  else window.dispatchEvent(new Event('blur'))
  game.pause('user')
  game.input({ kind: 'axis', x: 1, y: 0 })
  game.input({ kind: 'button', button: 'jump', phase: 'press' })
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(5000)
  expect(vi.getTimerCount()).toBe(0)
  expect(paused).toHaveBeenCalledExactlyOnceWith({ reason })
  expect(resumed).not.toHaveBeenCalled()
  game.resume()
  game.resume()
  vi.advanceTimersByTime(200)
  expect(resumed).toHaveBeenCalledTimes(1)
  expect(position).toBe(0)
  game.destroy()
})

it('keeps dialogue paused across blur and resume', async () => {
  const game = mount(stage, options)
  await Promise.resolve()
  game.start()
  game.pause('dialogue')
  window.dispatchEvent(new Event('blur'))
  game.resume()
  expect(vi.getTimerCount()).toBe(0)
  game.dialogueDone('test')
  expect(vi.getTimerCount()).toBe(1)
  game.destroy()
})

it('restarts with one loop, constant camera anchor, capped DPR and no stale listeners', async () => {
  const listener = vi.spyOn(window, 'addEventListener')
  const visibility = vi.spyOn(document, 'addEventListener')
  const positions: number[] = []
  for (let i = 0; i < 2; i++) {
    let position = 0
    const game = mount(stage, options, world => { position = world.x })
    await Promise.resolve()
    game.resize(390, 490, 3)
    expect(stage.querySelector('canvas')?.width).toBe(780)
    expect(transform).toHaveBeenLastCalledWith(3, 0, 0, 3, 0, 40)
    game.start()
    game.start()
    expect(vi.getTimerCount()).toBe(1)
    game.input({ kind: 'axis', x: 1, y: 0 })
    vi.advanceTimersByTime(64 * 16) // equal number of fake RAF intervals
    positions.push(position)
    expect(position).toBeGreaterThan(130)
    expect(translate).toHaveBeenLastCalledWith(90, 252)
    game.destroy()
    game.destroy()
    game.start()
    expect(stage.childElementCount).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    for (const spy of [listener, visibility]) {
      const registration = [...spy.mock.calls].reverse().find(([type]) => type === 'blur' || type === 'visibilitychange')
      expect((registration?.[2] as AddEventListenerOptions).signal?.aborted).toBe(true)
    }
  }
  expect(positions[0]).toBe(positions[1])
})

it('can be destroyed before ready', async () => {
  const ready = vi.fn()
  const game = mount(stage, options)
  game.on('ready', ready)
  game.destroy()
  await Promise.resolve()
  expect(ready).not.toHaveBeenCalled()
  expect(stage.childElementCount).toBe(0)
})
