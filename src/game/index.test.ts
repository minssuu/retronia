import combat from '../../data/combat.json'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import testValues from '../../data/test-values.json'
import type { GameStartOptions } from '../shared/game-interface'
import { mount } from './index'

const options: GameStartOptions = {
  stageId: 'test', assetBaseUrl: '', companions: ['log'], data: { testValues, combat },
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

it('E7 · 버프 후 5000ms 정지 및 3000ms 진행, 버프 5000ms와 쿨타임 17000ms 남음', async () => {
  let observed!: import('./world').World
  const game = mount(stage, options, world => { observed = world })
  await Promise.resolve()
  game.start()
  game.input({ kind: 'button', button: 'buff', phase: 'press' })
  game.pause('user')
  vi.advanceTimersByTime(5000)
  game.resume()
  vi.advanceTimersByTime(3000)
  game.pause('user')
  expect(observed.buffUntil - observed.time).toBe(5000)
  expect(observed.hud().cooldowns.buff.remainingMs).toBe(17000)
  game.destroy()
})

it('sends only changed HUD at most 10 times/s and disables orders without a companion', async () => {
  const hud = vi.fn()
  const game = mount(stage, { ...options, companions: [] })
  game.on('hud', hud)
  await Promise.resolve()
  game.start()
  game.input({ kind: 'button', button: 'skill1', phase: 'press' })
  vi.advanceTimersByTime(1000)
  expect(hud).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    activeCompanion: null, disabledButtons: ['attack', 'skill1', 'skill2', 'skill3'],
  }))
  hud.mockClear()
  game.input({ kind: 'button', button: 'buff', phase: 'press' })
  vi.advanceTimersByTime(1000)
  expect(hud.mock.calls.length).toBeGreaterThan(0)
  expect(hud.mock.calls.length).toBeLessThanOrEqual(10)
  game.destroy()
})

it('emits one unique fail result per run after the full delay and stops', async () => {
  const ids = new Set<string>()
  for (let i = 0; i < 2; i++) {
    const result = vi.fn()
    let deathTime = -1
    const game = mount(stage, options, w => {
      if (w.hp) {
        deathTime = w.time
        w.hurt(w.hp, 0)
      }
    })
    game.on('result', result)
    await Promise.resolve()
    game.start()
    vi.advanceTimersToNextFrame()
    expect(deathTime).toBeGreaterThanOrEqual(0)
    vi.advanceTimersByTime(595)
    expect(result).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(result).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      stageId: 'test', outcome: 'fail', elapsedMs: deathTime + 600, resultId: expect.any(String),
    }))
    ids.add(result.mock.calls[0]![0].resultId)
    expect(vi.getTimerCount()).toBe(0)
    game.destroy()
  }
  expect(ids.size).toBe(2)
})

it('E6 · 프레임 누락 후 3000ms 시점의 실제 hud 이벤트', async () => {
  let draw!: FrameRequestCallback
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => { draw = fn; return 1 })
  const game = mount(stage, options)
  const hud = vi.fn()
  game.on('hud', hud)
  await Promise.resolve()
  game.start()
  game.input({ kind: 'button', button: 'skill1', phase: 'press' })
  vi.advanceTimersByTime(3000)
  draw(performance.now())
  expect(hud).toHaveBeenLastCalledWith(expect.objectContaining({
    activeCompanion: 'log',
    cooldowns: expect.objectContaining({ skill1: { remainingMs: 3000, totalMs: 6000 } }),
  }))
  game.destroy()
})
