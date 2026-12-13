import combat from '../../data/combat.json'
import { expect, it } from 'vitest'
import values from '../../data/test-values.json'
import { World } from './world'
import { layers } from './render'

const jump = { kind: 'button', button: 'jump', phase: 'press' } as const

it('gives identical motion and delayed positions with uneven rendering', () => {
  const simulate = (frames: number[]) => {
    const world = new World(values, combat, 'log')
    world.input({ kind: 'axis', x: -1, y: 0 })
    world.input(jump)
    for (const ms of frames) world.advance(ms)
    return world
  }
  const world = simulate([1, 195, 4, 100])
  expect(world).toEqual(simulate(Array(18).fill(1000 / 60)))
  expect(world.x).toBeLessThan(0)
  expect(world.y).toBeLessThan(values.view.groundY)
  expect(world.log.x).toBeGreaterThan(world.x)
  expect(world.log.y).toBeGreaterThan(world.y)
  world.input({ kind: 'axis', x: 0, y: 0 })
  world.advance(1000)
  expect(world.vx).toBe(0)
  expect(world.log).toEqual({ x: world.x + combat.companion.followBehindX, y: values.view.groundY })
})

it('cancels pending jumps while a short tap still jumps', () => {
  const height = (phase?: 'cancel' | 'release') => {
    const world = new World(values, combat, 'log')
    world.input(jump)
    if (phase) world.input({ ...jump, phase })
    world.advance(100)
    return values.view.groundY - world.y
  }
  expect(height('cancel')).toBe(0)
  expect(height('release')).toBeGreaterThan(0)
  expect(height()).toBeGreaterThan(height('release'))
})

it('tracks six independent buttons during dash', () => {
  const world = new World(values, combat, 'log')
  for (const button of ['attack', 'skill1', 'skill2', 'skill3', 'buff', 'dash'] as const)
    world.input({ ...jump, button })
  world.input({ ...jump, button: 'skill1', phase: 'cancel' })
  world.input({ ...jump, button: 'buff', phase: 'release' })
  world.advance(200)
  expect([...world.held]).toEqual(['attack', 'skill2', 'skill3', 'dash'])
  expect(world.x).toBeCloseTo(68.4)
})

it('replaces both garments and preserves slot order', () => {
  const avatar = { eyes: 'a', hair: 'b', top: 'c', bottom: 'd', shoes: 'e',
    handProp: 'f', headAccessory: 'g', onepiece: 'h' }
  expect(layers(avatar)).toEqual(['eyes', 'onepiece', 'shoes', 'hair', 'headAccessory', 'handProp'])
  expect(layers({ ...avatar, onepiece: null })).toEqual(
    ['eyes', 'bottom', 'top', 'shoes', 'hair', 'headAccessory', 'handProp'])
})
