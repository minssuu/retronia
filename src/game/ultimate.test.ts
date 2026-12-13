import { expect, it } from 'vitest'
import combat from '../../data/combat.json'
import data from '../../data/test-values.json'
import level from '../../data/stages/stage_1_1.json'
import type { ButtonId } from '../shared/game-interface'
import { World } from './world'
import { Stage } from './stage'
import { logPose } from './animation'

const arena = () => new World(data, combat, 'log')
const press = (w: World, button: ButtonId) => w.input({ kind: 'button', button, phase: 'press' })

it('E8 · 기본공격 3단 생존 시 SP 15', () => {
  const w = arena()
  const target = w.spawn(55)
  press(w, 'attack')
  w.advance(820)
  expect(target.hp).toBe(4)
  expect(w.hud().sp).toEqual({ value: 15, max: 100, ultimateReady: false })
})

it('E9 · 광역 3마리 적중 시 SP 9', () => {
  const w = arena()
  for (const x of [50, 55, 60]) w.spawn(x)
  press(w, 'skill1')
  w.advance(300)
  expect(w.sp).toBe(9)
})

it('E10 · SP 98에서 1타 명중 시 100 상한, 필살기 활성', () => {
  const w = arena()
  w.sp = 98
  w.spawn(55)
  press(w, 'attack')
  w.advance(220)
  expect(w.hud().sp).toEqual({ value: 100, max: 100, ultimateReady: true })
  expect(w.hud().disabledButtons).not.toContain('ultimate')
  expect(w.hud().cooldowns).not.toHaveProperty('ultimate')
})

it('E11 · 비용 100, 출격 후 900ms에 보이는 적만 120 피해, 1500ms 정지·무적', () => {
  const w = arena()
  w.gainSp(100)
  press(w, 'ultimate')
  expect(w.sp).toBe(0)
  expect(w.companion.phase).toBe('deploy')
  w.advance(100)
  expect(logPose(w).action).toBe('ultimate')
  w.input({ kind: 'axis', x: 1, y: 0 })
  const inner = w.spawn(-60)
  w.advance(895)
  expect(inner.hp).toBe(40)
  expect(w.x).toBe(0)
  const gauge = w.spawn(40)
  gauge.hp = 300
  const edge = w.spawn(w.camera.right + 14)
  const outer = w.spawn(w.camera.right + 16)
  w.advance(5)
  expect([inner.hp, gauge.hp, edge.hp, outer.hp]).toEqual([0, 180, 0, 40])
  w.advance(595)
  w.hurt(8, 0)
  expect(w.x).toBe(0)
  expect(w.hp).toBe(100)
  expect(gauge.hp).toBe(180)
  expect(w.sp).toBe(0)
  expect(w.currency).toBe(6)
  w.advance(10)
  expect(w.x).toBeGreaterThan(0)
})

it('필살기는 게이지 또는 동료가 부족하면 비활성, 입력 무시', () => {
  for (const w of [arena(), new World(data, combat, null)]) {
    w.gainSp(w.active ? 99 : 100)
    expect(w.hud().disabledButtons).toContain('ultimate')
    press(w, 'ultimate')
    expect(w.companion.phase).toBe('follow')
    expect(w.held.has('ultimate')).toBe(false)
  }
  expect(arena().sp).toBe(0)
})

it('출격 중에는 필살기 비활성, 행동 말기 예약 후 취소하면 SP를 돌려받는다', () => {
  const w = arena()
  w.gainSp(100)
  press(w, 'attack')
  expect(w.companion.phase).toBe('deploy')
  expect(w.hud().disabledButtons).toContain('ultimate')
  press(w, 'ultimate')
  expect(w.sp).toBe(100)
  w.advance(250)
  expect(w.hud().disabledButtons).not.toContain('ultimate')
  press(w, 'ultimate')
  expect(w.sp).toBe(0)
  w.input({ kind: 'button', button: 'ultimate', phase: 'cancel' })
  expect(w.sp).toBe(100)
})

it('처치와 피격은 한 번씩만 충전하며 버프 시간과 상태 아이콘이 일치한다', () => {
  const w = arena()
  const enemy = w.spawn(50)
  press(w, 'skill3')
  w.advance(550)
  expect(enemy.hp).toBe(0)
  expect(w.sp).toBe(13)
  w.advance(400)
  w.hurt(8, 0)
  w.hurt(8, 0)
  expect(w.sp).toBe(16)
  press(w, 'buff')
  w.advance(3000)
  expect(w.hud().statusEffects).toEqual([{ id: 'buff_power', kind: 'buff', ...w.hud().buff }])
  w.advance(5000)
  expect(w.hud().statusEffects).toEqual([])
})

it('원거리 탄은 다음 행동과 무관하게 원거리 적중 SP를 준다', () => {
  const w = arena()
  w.spawn(155)
  press(w, 'skill2')
  w.advance(400)
  press(w, 'skill1')
  w.advance(50)
  expect(w.sp).toBe(5)
})

it('미니맵은 웨이브·현재 벽·끝과 카메라 및 동료·적 위치를 반영한다', () => {
  const stage = new Stage(level, level.triggers.map(t => t.id))
  const w = new World(data, combat, 'log', stage)
  const waveTriggers = level.triggers.filter(t => t.actions.some(a => a.type === 'wave'))
  const w1X = waveTriggers[0]!.x
  expect(w.hud().minimap).toMatchObject({
    length: level.length, lucidX: level.playerStartX,
    companionX: level.playerStartX - combat.companion.followBehindX,
    view: { left: 0, right: 384 }, enemies: [],
  })
  w.x = w1X
  w.advance(5)
  const map = w.hud().minimap!
  const expectedLeft = Math.round(w1X - 384 / 2 + data.view.cameraLeadX)
  expect(map.view).toEqual({ left: expectedLeft, right: expectedLeft + 384 })
  expect(map.enemies).toEqual(level.waves.w1.enemies.map(e => e.x))
  expect(map.markers.filter(m => m.kind === 'wave').map(m => m.x)).toEqual(waveTriggers.map(t => t.x))
  expect(map.markers).toContainEqual({ kind: 'gate', x: level.waves.w1.gateX, cleared: false })
  w.enemies[0]!.hit(w, 40)
  w.advance(400)
  const after = w.hud().minimap!
  expect(after.enemies).toEqual([])
  expect(after.markers.some(m => m.kind === 'gate')).toBe(false)
  expect(after.markers).toContainEqual({ kind: 'wave', x: w1X, cleared: true })
  expect(after.markers).toContainEqual({ kind: 'goal', x: level.length, cleared: false })
  expect(new World(data, combat, null).hud().minimap).toMatchObject({ length: 0, companionX: null, markers: [] })
})
