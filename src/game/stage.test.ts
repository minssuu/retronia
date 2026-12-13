import { expect, it } from 'vitest'
import stage from '../../data/stages/stage_1_1.json'
import values from '../../data/test-values.json'
import combat from '../../data/combat.json'
import { Stage } from './stage'
import { World } from './world'

const seen = stage.triggers.map(t => t.id)
function setup(ids: string[] = seen) {
  const level = new Stage(stage, ids)
  const w = new World(values, combat, 'log', level)
  level.advance(w)
  return { w, level }
}

it('S2 · 520 통과 시 대시 해제, 이전 안내 숨김, 첫 입력까지 h_dash 유지', () => {
  const { w, level } = setup(['t_intro'])
  w.input({ kind: 'button', button: 'dash', phase: 'press' })
  expect(w.held.size).toBe(0)
  expect(w.readyAt.dash).toBe(0)
  w.input({ kind: 'axis', x: 1, y: 0 })
  w.advance(3100)
  expect(w.x).toBeGreaterThanOrEqual(520)
  expect(w.hud().lockedButtons).not.toContain('dash')
  expect(level.hints.map(e => [e.hintId, e.show])).toEqual([
    ['h_jump', true], ['h_jump', false], ['h_dash', true],
  ])
  w.input({ kind: 'button', button: 'dash', phase: 'press' })
  expect(level.hints.at(-1)).toMatchObject({ hintId: 'h_dash', show: false })
  expect(w.readyAt.dash).toBe(w.time + 1200)
})

it('S4 · W1에서 달리기와 대시 모두 x=1000에서 멈춤', () => {
  const { w, level } = setup()
  w.x = 800
  w.advance(5)
  expect(level.gateX).toBe(1000)
  expect(w.enemies.map(e => e.x)).toEqual([950])
  w.immuneUntil = Infinity
  w.input({ kind: 'axis', x: 1, y: 0 })
  w.advance(2000)
  expect(w.x).toBe(1000)
  w.input({ kind: 'button', button: 'dash', phase: 'press' })
  w.advance(180)
  expect(w.x).toBe(1000)
})

it('S5 · W1 소멸 완료 후 재화 획득, 벽 해제와 s11_fixed 대화', () => {
  const { w, level } = setup(['t_intro', 't_jump', 't_dash'])
  w.x = 800
  w.advance(5)
  expect(level.script).toBe('s11_first_bug')
  level.script = undefined
  level.advance(w)
  w.enemies[0]!.hit(w, 40)
  w.advance(395)
  expect(level.gateX).toBe(1000)
  w.advance(5)
  expect(w.hud().currencyGained).toBe(3)
  expect(level.gateX).toBeUndefined()
  expect(level.script).toBe('s11_fixed')
})

it('S6 · HP 5에서 피해 12를 받아도 1 유지, 실패 없음', () => {
  const { w } = setup()
  w.hp = 5
  w.hurt(12, 0)
  w.advance(1000)
  expect(w.hp).toBe(1)
  expect(w.failed).toBe(false)
})

it('S8 · 되돌아가 같은 트리거를 다시 넘어도 안내가 한 번만 발생', () => {
  const { w, level } = setup(['t_intro'])
  for (const x of [1, -1, 1]) {
    w.input({ kind: 'axis', x, y: 0 })
    w.advance(2000)
  }
  expect(w.x).toBeGreaterThan(300)
  expect(level.hints).toHaveLength(1)
  expect(level.hints[0]?.hintId).toBe('h_jump')
})

it('재도전에서 대화와 안내만 생략하고 잠금 해제·웨이브·클리어 실행', () => {
  const { w, level } = setup()
  for (const [x, count] of [[800, 1], [1200, 2], [1700, 3], [2100, 4]] as const) {
    w.x = x
    w.advance(5)
    expect(w.enemies.length).toBe(count)
    for (const e of w.enemies) e.hit(w, 40)
    w.advance(400)
    expect(level.script).toBeUndefined()
  }
  expect(level.hints).toEqual([])
  expect(w.hud().lockedButtons).toEqual([])
  expect(level.cleared).toBe(true)
  expect(w.currency).toBe(30)
})

it('플레이어 시작점·끝 경계와 진행률, 평지 HUD 기본값 및 버프 시간', () => {
  const w = new World(values, combat, 'log', new Stage({ ...stage, triggers: [] }))
  w.input({ kind: 'axis', x: -1, y: 0 })
  w.advance(1000)
  expect(w.x).toBe(80)
  expect(w.hud().stageProgress).toBe(80 / 2600)
  w.input({ kind: 'axis', x: 1, y: 0 })
  w.advance(20000)
  expect(w.x).toBe(2600)
  expect(w.hud().stageProgress).toBe(1)
  const flat = new World(values, combat, 'log')
  expect(flat.hud()).toMatchObject({ lockedButtons: [], buff: null, currencyGained: 0, stageProgress: 0 })
  flat.input({ kind: 'button', button: 'buff', phase: 'press' })
  flat.advance(3000)
  expect(flat.hud().buff).toEqual({ remainingMs: 5000, totalMs: 8000 })
})
