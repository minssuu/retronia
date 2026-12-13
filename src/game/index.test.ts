import level from '../../data/stages/stage_1_1.json'
import type { World } from './world'
import type { DialogueRequest } from '../shared/game-interface'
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
    game.resize(390, 244, 3)
    expect(stage.querySelector('canvas')?.width).toBe(780)
    expect(transform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 4)
    game.start()
    game.start()
    expect(vi.getTimerCount()).toBe(1)
    game.input({ kind: 'axis', x: 1, y: 0 })
    vi.advanceTimersByTime(64 * 16) // equal number of fake RAF intervals
    positions.push(position)
    expect(position).toBeGreaterThan(130)
    expect(translate).toHaveBeenLastCalledWith(155, 204)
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
    activeCompanion: null, disabledButtons: ['attack', 'skill1', 'skill2', 'skill3', 'ultimate'],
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

async function campaign(seenEventIds: string[] = []) {
  const requests: DialogueRequest[] = []
  const hud = vi.fn()
  const hint = vi.fn()
  const result = vi.fn()
  const paused = vi.fn()
  let world!: World
  const game = mount(stage, {
    ...options, stageId: level.stageId, seenEventIds, data: { ...options.data, stage: level },
  }, w => { world = w })
  game.on('dialogue', e => requests.push(e))
  game.on('hud', hud)
  game.on('hint', hint)
  game.on('result', result)
  game.on('paused', paused)
  await Promise.resolve()
  game.resize(390, 244, 2)
  game.start()
  const done = () => game.dialogueDone(requests.at(-1)!.requestId)
  return { game, requests, hud, hint, result, paused, done, get world() { return world } }
}

const triggerX = (id: string) => level.triggers.find(t => t.id === id)!.x

it('S1 · 시작 HUD 잠금 6종, 첫 대화와 이동 안내', async () => {
  const c = await campaign()
  const locked = ['dash', 'attack', 'skill1', 'skill2', 'skill3', 'buff']
  expect(c.hud).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    lockedButtons: locked, disabledButtons: [...locked, 'ultimate'], buff: null, currencyGained: 0,
    stageProgress: level.playerStartX / level.length,
  }))
  expect(c.requests[0]?.scriptId).toBe('s11_intro')
  expect(translate).toHaveBeenLastCalledWith(level.playerStartX, 169)
  c.done()
  expect(c.hint).toHaveBeenLastCalledWith(expect.objectContaining({ hintId: 'h_move', show: true }))
  c.game.input({ kind: 'axis', x: 1, y: 0 })
  expect(c.hint).toHaveBeenLastCalledWith(expect.objectContaining({ hintId: 'h_move', show: false }))
  c.game.destroy()
})

it('S3 · W1 트리거에서 s11_first_bug 정지, 요청 ID 일치 전까지 적 미등장', async () => {
  const c = await campaign(['t_intro'])
  const w1X = triggerX('t_w1')
  c.game.input({ kind: 'axis', x: 1, y: 0 })
  vi.advanceTimersByTime(6000)
  expect(c.requests.map(r => r.scriptId)).toEqual(['s11_first_bug'])
  expect(c.paused).toHaveBeenCalledExactlyOnceWith({ reason: 'dialogue' })
  expect(c.world.x).toBeGreaterThanOrEqual(w1X)
  const time = c.world.time
  c.game.dialogueDone('stale')
  c.game.resume()
  vi.advanceTimersByTime(5000)
  expect(c.world.time).toBe(time)
  expect(c.world.enemies).toHaveLength(0)
  expect(c.world.hud().lockedButtons).toContain('attack')
  window.dispatchEvent(new Event('blur'))
  c.done()
  c.done()
  expect(c.world.enemies.map(e => e.x)).toEqual(level.waves.w1.enemies.map(e => e.x))
  expect(c.world.hud().lockedButtons).not.toContain('attack')
  vi.advanceTimersByTime(200)
  expect(c.world.time).toBe(time)
  c.game.resume()
  vi.advanceTimersByTime(200)
  expect(c.world.time).toBeGreaterThan(time)
  c.game.destroy()
})

it('S7 · W4 전멸 후 s11_clear 완료 시 보상·합류·통과 ID가 담긴 clear 한 번', async () => {
  const c = await campaign()
  c.done()
  vi.advanceTimersByTime(50)
  for (const [id, script, count] of [
    ['t_w1', 's11_first_bug', 1], ['t_w2', 's11_ranged', 2], ['t_w3', 's11_area', 3], ['t_w4', 's11_joint', 4],
  ] as const) {
    c.world.x = triggerX(id)
    vi.advanceTimersByTime(50)
    expect(c.requests.at(-1)?.scriptId).toBe(script)
    c.done()
    expect(c.world.enemies.length).toBe(count)
    for (const enemy of c.world.enemies) enemy.hit(c.world, 40)
    vi.advanceTimersByTime(450)
    if (count === 1) {
      expect(c.requests.at(-1)?.scriptId).toBe('s11_fixed')
      c.done()
    }
  }
  expect(c.requests.at(-1)?.scriptId).toBe('s11_clear')
  expect(new Set(c.requests.map(r => r.requestId)).size).toBe(7)
  c.game.dialogueDone(c.requests[0]!.requestId)
  expect(c.result).not.toHaveBeenCalled()
  c.done()
  c.done()
  c.game.resume()
  vi.advanceTimersByTime(2000)
  expect(c.result).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    stageId: 'stage_1_1', resultId: expect.any(String), outcome: 'clear', joinedCompanions: ['log'],
    seenEventIds: level.triggers.map(t => t.id),
    rewards: { currency: 60, ap: 1, affection: { log: 5 }, itemIds: [] },
  }))
  expect(vi.getTimerCount()).toBe(0)
  c.game.destroy()
})

it('이미 본 트리거는 대화 없이 마지막 웨이브 직후 한 번만 완료한다', async () => {
  const c = await campaign(level.triggers.map(t => t.id))
  vi.advanceTimersByTime(50)
  for (const id of ['t_w1', 't_w2', 't_w3', 't_w4']) {
    c.world.x = triggerX(id)
    vi.advanceTimersByTime(50)
    for (const enemy of c.world.enemies) enemy.hit(c.world, 40)
    vi.advanceTimersByTime(500)
  }
  expect(c.requests).toEqual([])
  expect(c.hint).not.toHaveBeenCalled()
  expect(c.result).toHaveBeenCalledTimes(1)
  expect(c.result.mock.calls[0]![0].rewards.currency).toBe(60)
  c.game.destroy()
})

it('스테이지 오른쪽 끝에서 카메라의 오른쪽 경계가 length를 넘지 않는다', async () => {
  const game = mount(stage, {
    ...options, data: { ...options.data, stage: { ...level, triggers: [], playerStartX: level.length - 50 } },
  })
  await Promise.resolve()
  game.resize(390, 244, 2)
  expect(translate).toHaveBeenLastCalledWith(340, 169)
  game.destroy()
})

it('첫 SP 100 도달에만 h_ultimate를 보내고 정지 중에는 SP를 유지한다', async () => {
  const c = await campaign(['t_intro'])
  vi.advanceTimersByTime(150)
  c.world.gainSp(100)
  vi.advanceTimersByTime(150)
  expect(c.hint).toHaveBeenCalledExactlyOnceWith({ ...level.spHint, show: true })
  c.game.pause('user')
  c.game.input({ kind: 'button', button: 'ultimate', phase: 'press' })
  vi.advanceTimersByTime(5000)
  expect(c.world.sp).toBe(100)
  c.game.resume()
  c.game.input({ kind: 'button', button: 'ultimate', phase: 'press' })
  expect(c.world.sp).toBe(0)
  expect(c.hint).toHaveBeenLastCalledWith({ ...level.spHint, show: false })
  vi.advanceTimersByTime(1800)
  c.world.gainSp(100)
  vi.advanceTimersByTime(150)
  expect(c.hint).toHaveBeenCalledTimes(2)
  expect(c.hud).toHaveBeenLastCalledWith(expect.objectContaining({
    sp: { value: 100, max: 100, ultimateReady: true },
    minimap: expect.objectContaining({ view: { left: 0, right: 390 } }),
  }))
  c.game.destroy()
})
