import { afterEach, expect, it, vi } from 'vitest'
import type { ButtonId } from '../shared/game-interface'
import combat from '../../data/combat.json'
import values from '../../data/test-values.json'
import { World } from './world'
import { cubePose, logPose, lucidPose, sample } from './animation'
import { Sprites, layers } from './sprites'

const avatar = { eyes: 'eyes_black', bottom: 'bottom_a', top: 'top_b', onepiece: 'onepiece_white',
  shoes: null, hair: 'hair_bob_black', headAccessory: null, handProp: null }
const press = (world: World, button: ButtonId) => world.input({ kind: 'button', button, phase: 'press' })
const world = () => new World(values, combat, 'log')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('loops, freezes the last non-looping frame and follows next at the exact boundary', () => {
  expect(sample('lucid', 'run', 539).frame).toBe(5)
  expect(sample('lucid', 'run', 540).frame).toBe(0)
  expect(sample('log', 'attack3', 999)).toMatchObject({ source: 'attack', frame: 3 })
  expect(sample('lucid', 'command', 239).frame).toBe(2)
  expect(sample('lucid', 'command', 240)).toMatchObject({ action: 'idle', frame: 0 })
  expect(sample('lucid', 'command', 420).frame).toBe(1)
})

it('maps movement, delayed follow, jump, land and hit', () => {
  const w = world()
  expect(lucidPose(w).action).toBe('idle')
  expect(logPose(w).action).toBe('idle')
  w.input({ kind: 'axis', x: 1, y: 0 })
  w.advance(150)
  expect(lucidPose(w).action).toBe('run')
  expect(logPose(w).action).toBe('run')
  press(w, 'jump')
  w.advance(150)
  expect(lucidPose(w).action).toBe('jump_up')
  expect(logPose(w).action).toBe('jump')
  w.advance(300)
  expect(lucidPose(w).action).toBe('jump_down')
  w.advance(220)
  expect(lucidPose(w).action).toBe('land')
  w.hurt(8, 0)
  expect(lucidPose(w).action).toBe('hit')
  expect(logPose(w, 100)).toMatchObject({ action: 'hit', frame: 1 })
})

it('maps buff and dash without replaying the buff for its full effect duration', () => {
  const w = world()
  press(w, 'buff')
  w.advance(395)
  expect(lucidPose(w)).toMatchObject({ action: 'buff', frame: 3 })
  w.advance(5)
  expect(lucidPose(w)).toMatchObject({ action: 'idle', frame: 0 })
  press(w, 'dash')
  w.advance(90)
  expect(lucidPose(w)).toMatchObject({ action: 'dash', frame: 1 })
})

it.each(['skill1', 'skill2', 'skill3'] as const)('maps deploy, %s and return', skill => {
  const w = world()
  press(w, skill)
  expect(logPose(w).action).toBe('deploy')
  w.advance(100)
  expect(logPose(w).action).toBe(skill)
  expect(lucidPose(w).action).toBe(skill === 'skill3' ? 'command_joint' : 'command')
  w.advance(w.companion.until - w.time + 700)
  expect(logPose(w).action).toBe('return')
})

it('restarts attack 2 and reuses attack art at 90ms for attack 3 without changing damage timing', () => {
  const w = world()
  const cube = w.spawn(55)
  press(w, 'attack')
  w.advance(175)
  expect(logPose(w).frame).toBe(1)
  expect(cube.hp).toBe(40)
  w.advance(45)
  expect(cube.hp).toBe(30)
  w.advance(180)
  expect(logPose(w)).toMatchObject({ action: 'attack', frame: 0 })
  w.advance(380)
  expect(logPose(w)).toMatchObject({ action: 'attack3', source: 'attack', frame: 0 })
  w.advance(10)
  expect(logPose(w).frame).toBe(1)
})

it('uses one cube attack sheet for telegraph and lunge and selects hit/death separately', () => {
  const w = world()
  const cube = w.spawn(50)
  const pose = () => cubePose(cube, w.time)
  expect(pose().action).toBe('move')
  w.advance(105)
  expect(pose()).toMatchObject({ action: 'telegraph', source: 'attack', frame: 1 })
  w.advance(365)
  expect(pose()).toMatchObject({ action: 'lunge', source: 'attack', frame: 1 })
  w.advance(200)
  expect(pose().action).toBe('idle')
  cube.hit(w, 5)
  expect(pose().action).toBe('hit')
  cube.hit(w, 40)
  w.advance(380)
  expect(pose()).toMatchObject({ action: 'death', frame: 5 })
})

function context() {
  return { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D
}

it('uses fallback while loading and after 404, caches failure and aborts on destroy', async () => {
  const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
  const fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 })
  vi.stubGlobal('fetch', fetch)
  const sprites = new Sprites('/test/', avatar, vi.fn())
  const draw = () => sprites.draw(context(), 'lucid', sample('lucid', 'idle', 0), { x: 1, y: 0 }, 1, 0)
  expect(draw()).toBe(false)
  await vi.waitFor(() => expect(debug).toHaveBeenCalled())
  expect(draw()).toBe(false)
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/test/lucid/idle/sheet.json', expect.anything())
  sprites.destroy()
  expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true)
})

it('uses one frame and pivot for ordered layers, skips missing hair, mirrors around the feet', async () => {
  expect(layers(avatar)).toEqual(['eyes', 'onepiece', 'hair'])
  const close = vi.fn()
  const refresh = vi.fn()
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: !url.endsWith('hair.png'),
    json: async () => ({ frameCount: 4, frameWidth: 88, frameHeight: 87, pivot: { x: 44, y: 82 },
      layers: { body: { file: 'body.png' }, eyes_black: { file: 'eyes.png' },
        hair_bob_black: { file: 'hair.png' }, onepiece_white: { file: 'dress.png' } } }),
    blob: async () => url,
  }))
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.stubGlobal('createImageBitmap', async (url: string) => ({ width: 352, height: 87, url, close }))
  const sprites = new Sprites('/game', avatar, refresh)
  const ctx = context()
  const draw = (dir: number) => sprites.draw(ctx, 'lucid', sample('lucid', 'idle', 360), { x: 103.4, y: 252 }, dir, 3)
  expect(draw(-1)).toBe(false)
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce())
  expect(draw(-1)).toBe(true)
  expect(ctx.translate).toHaveBeenCalledWith(100, 252)
  expect(ctx.scale).toHaveBeenCalledWith(-1, 1)
  expect(ctx.restore).toHaveBeenCalledOnce()
  expect(ctx.drawImage).toHaveBeenCalledTimes(3)
  for (const [i, file] of ['body', 'eyes', 'dress'].entries()) {
    expect(ctx.drawImage).toHaveBeenNthCalledWith(i + 1,
      expect.objectContaining({ url: '/game/lucid/idle/' + file + '.png' }), 176, 0, 88, 87, -44, -82, 88, 87)
  }
  draw(1)
  expect(ctx.scale).toHaveBeenCalledOnce()
  sprites.destroy()
  expect(close).toHaveBeenCalledTimes(3)
})

it('closes a decoded bitmap arriving after destroy without redrawing', async () => {
  const refresh = vi.fn()
  const close = vi.fn()
  let finish!: () => void
  const decode = vi.fn(() => new Promise(resolve => {
    finish = () => resolve({ width: 336, height: 83, close })
  }))
  vi.stubGlobal('createImageBitmap', decode)
  vi.stubGlobal('fetch', async () => ({
    ok: true, blob: async () => new Blob(),
    json: async () => ({ frameCount: 4, frameWidth: 84, frameHeight: 83,
      pivot: { x: 42, y: 78 }, layers: { body: { file: 'body.png' } } }),
  }))
  const sprites = new Sprites('/game/', avatar, refresh)
  const draw = () => sprites.draw(context(), 'log', sample('log', 'attack3', 0), { x: 0, y: 0 }, 1, 0)
  draw()
  draw()
  await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce())
  sprites.destroy()
  finish()
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(refresh).not.toHaveBeenCalled()
})
