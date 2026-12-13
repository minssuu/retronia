import { afterEach, expect, it, vi } from 'vitest'
import combat from '../../data/combat.json'
import data from '../../data/test-values.json'
import stage11 from '../../data/stages/stage_1_1.json'
import stage15 from '../../data/stages/stage_1_5.json'
import stage17 from '../../data/stages/stage_1_7.json'
import { logPose, lucidPose } from './animation'
import { Background } from './background'
import { loadMap } from './map'
import { Stage } from './stage'
import { World } from './world'

afterEach(() => vi.unstubAllGlobals())

function stageWorld(source: typeof stage11 | typeof stage15 | typeof stage17 = stage11) {
  const stage = new Stage({ ...source, triggers: [], initialUnlocked: ['jump', 'dash', 'attack', 'skill1', 'skill2', 'skill3', 'buff'] })
  return new World(data, combat, 'log', stage)
}

it('M1 · 1-1 시작 시 spawn (45, 409) solid 바닥에 선다', () => {
  const w = stageWorld(stage11)
  expect(w.x).toBe(45)
  expect(Math.round(w.y)).toBe(409)
  expect(w.y).toBeCloseTo(408.75)
  expect(w.grounded).toBe(true)
  expect(w.ground?.solid).toBe(true)
  w.advance(200)
  expect(w.y).toBeCloseTo(408.75)
})

it('M2 · 눈 절벽 사다리 x=472.5 아래에서 스틱 위로 올라가 y=256.5 발판에 서고 로그도 climb로 따라온다', () => {
  const w = stageWorld(stage11)
  w.x = 472
  w.input({ kind: 'axis', x: 0, y: -1 })
  w.advance(200)
  expect(w.climb?.kind).toBe('ladder')
  expect(w.x).toBeCloseTo(472.5)
  expect(lucidPose(w).action).toBe('climb')
  expect(logPose(w).action).toBe('climb')
  // 152.25px / 100px/s = 1522.5ms
  w.advance(1350)
  expect(w.climb).toBeNull()
  expect(w.grounded).toBe(true)
  expect(w.y).toBeCloseTo(256.5)
})

it('M3 · 가운데 발판(y=256.5)에서 아래+점프 시 바닥 409로 떨어지고, solid 바닥에서는 반응 없음', () => {
  const w = stageWorld(stage11)
  w.x = 550
  w.y = 256.5
  w.advance(10)
  expect(w.ground?.solid).toBe(false)
  w.input({ kind: 'axis', x: 0, y: 1 })
  w.input({ kind: 'button', button: 'jump', phase: 'press' })
  w.advance(600)
  expect(w.grounded).toBe(true)
  expect(Math.round(w.y)).toBe(409)
  expect(w.ground?.solid).toBe(true)

  // solid 바닥에서 아래+점프는 점프도 낙하도 하지 않는다.
  w.input({ kind: 'button', button: 'jump', phase: 'release' })
  w.input({ kind: 'button', button: 'jump', phase: 'press' })
  w.advance(200)
  expect(Math.round(w.y)).toBe(409)
  expect(w.vy).toBe(0)
})

it('M4 · 두 번째 장(홀수, 좌우 뒤집힘) 가운데 발판 좌표가 정확히 반전된다', () => {
  const map = loadMap('log_snow_cliffs', 2, 2240)!
  const mid = map.platforms.find(p => Math.abs(p.y - 256.5) < 0.01 && p.x1 > 1120)
  expect(mid).toBeDefined()
  expect(mid!.x1).toBeCloseTo(1515.75)
  expect(mid!.x2).toBeCloseTo(1845.75)
})

it('M5 · 윗층 큐브는 발판 끝에서 떨어지지 않으며, 다른 층이면 추격 대신 절반 속도로 순찰한다', () => {
  const w = stageWorld(stage11)
  // 윗층 발판 [393.75 .. 723.75], y=256.5
  const cube = w.spawn(710, 256.5)
  expect(cube.y).toBeCloseTo(256.5)
  // 루시드는 아래 바닥(408.75)에 같은 x 근처에 위치 → 다른 층이므로 추격 안 함
  w.x = 700
  const startX = cube.x
  w.advance(200)
  expect(cube.phase).toBe('patrol')
  expect(Math.abs(cube.x - startX)).toBeLessThanOrEqual(combat.enemies.glitch_cube.patrolSpeed * 0.5 * 0.2 + 0.5)
  // 긴 시간 순찰해도 발판 [x1+8, x2-8] 안 유지
  w.advance(5000)
  expect(cube.x).toBeGreaterThanOrEqual(393.75 + 8)
  expect(cube.x).toBeLessThanOrEqual(723.75 - 8)
  expect(cube.y).toBeCloseTo(256.5)

  // 같은 층으로 올라오면 추격하고, skill1 밀어내기에도 발판 밖으로 나가지 않음
  w.x = 650
  w.y = 256.5
  w.advance(100)
  expect(['chase', 'telegraph', 'lunge']).toContain(cube.phase)
  cube.hit(w, 10, 800)
  w.advance(200)
  expect(cube.x).toBeLessThanOrEqual(723.75 - 8)
})

it('M6 · 세로 카메라: 바닥에서 y=240, 맨 위층(y≈191)에서 약 42, 24px 데드존 유지', () => {
  const w = stageWorld(stage11)
  expect(w.camera.top).toBe(240)
  // 맨 위층(y=191.25) 발판 [810..1429.5] 위로 이동
  w.x = 900
  w.y = 191.25
  w.advance(1200)
  expect(w.camera.top).toBe(42)

  // 데드존(24px) 안의 작은 세로 변화에는 카메라가 움직이지 않는다
  const lockedCamY = w.camY
  w.y = 191.25 + 15
  w.advance(5)
  expect(w.camY).toBe(lockedCamY)
})

it('사다리 위에서 스틱 아래로 내려가기, 밧줄 공중 끝 정지, 매달린 채 점프·대시·지휘 규칙', () => {
  const w = stageWorld(stage11)
  // 위 발판(y=256.5)에서 사다리(x=472.5) 위 스틱 아래 → 내려가며 매달림
  w.x = 472.5
  w.y = 256.5
  w.advance(10)
  w.input({ kind: 'axis', x: 0, y: 1 })
  w.advance(100)
  expect(w.climb?.kind).toBe('ladder')
  expect(w.y).toBeGreaterThan(256.5)

  // 매달린 동안 대시 불가(비활성 + 무시), 지휘 버튼은 가능
  expect(w.hud().disabledButtons).toContain('dash')
  w.input({ kind: 'button', button: 'dash', phase: 'press' })
  expect(w.dashUntil).toBe(0)
  w.input({ kind: 'button', button: 'attack', phase: 'press' })
  expect(w.companion.phase).toBe('deploy')
  w.input({ kind: 'button', button: 'attack', phase: 'release' })

  // 좌우 없이 점프 → 아무 일 없음
  w.input({ kind: 'axis', x: 0, y: 0 })
  w.input({ kind: 'button', button: 'jump', phase: 'press' })
  w.advance(50)
  expect(w.climb).not.toBeNull()

  // 좌우 + 점프 → jumpVelocity * 0.6 으로 뛰어내림
  w.input({ kind: 'button', button: 'jump', phase: 'release' })
  w.input({ kind: 'axis', x: 1, y: 0 })
  w.input({ kind: 'button', button: 'jump', phase: 'press' })
  w.advance(20)
  expect(w.climb).toBeNull()
  expect(w.x).toBeGreaterThan(472.5)
  expect(w.vy).toBeLessThan(0)

  // 밧줄(x=267.75, top=196.5, bottom=296.25, 공중 끝): 85px/s, 아래 끝에서 멈춤
  const w2 = stageWorld(stage11)
  w2.x = 267.75
  w2.y = 240
  w2.input({ kind: 'axis', x: 0, y: -1 })
  w2.advance(50)
  expect(w2.climb?.kind).toBe('rope')
  const afterUp = w2.y
  w2.input({ kind: 'axis', x: 0, y: 1 })
  w2.advance(100)
  expect(w2.y - afterUp).toBeCloseTo(85 * 0.1, 1)
  w2.advance(1000)
  expect(w2.climb?.kind).toBe('rope')
  expect(w2.y).toBeCloseTo(296.25)
})

it('한 방향 발판은 아래에서 통과해 올라가고 가장자리에서 걸어 나가면 떨어진다', () => {
  const w = stageWorld(stage11)
  // x=200에서 바닥(408.75) 위 바로 위 발판은 y=352.5 (470*0.75), 차이 56.25px < 점프 높이 ~71px
  w.x = 200
  w.input({ kind: 'button', button: 'jump', phase: 'press' })
  w.advance(600)
  expect(w.grounded).toBe(true)
  expect(w.y).toBeCloseTo(352.5)

  // 발판 끝(x2 = 385*0.75 = 288.75) 밖으로 걸어 나가면 떨어짐
  w.input({ kind: 'button', button: 'jump', phase: 'release' })
  w.x = 285
  w.input({ kind: 'axis', x: 1, y: 0 })
  w.advance(600)
  expect(w.y).toBeCloseTo(408.75)
})

it('필살기는 카메라 화면 사각형(가로·세로) 안의 적만 맞힌다', () => {
  const w = stageWorld(stage15)
  // 루시드 바닥(416.25), 카메라 top=240..480
  w.x = 250
  const low = w.spawn(280, 416.25) // y=416.25 (화면 안)
  const high = w.spawn(280, 142.5) // y=142.5 (화면 위쪽 밖, box bottom 142.5 < camera.top 240)
  w.gainSp(100)
  w.input({ kind: 'button', button: 'ultimate', phase: 'press' })
  w.advance(1050)
  expect(low.hp).toBe(0)
  expect(high.hp).toBe(40)
})

it('배경은 mapScale 과 cameraY 를 적용하고 홀수 타일을 좌우 반전한다', async () => {
  const image = { width: 1493, height: 640, close: vi.fn() }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('.json')
    ? { ok: true, json: async () => ({ m: { file: 'm.jpg', width: 1493, height: 640, groundLine: 556 } }) }
    : { ok: true, blob: async () => new Blob() }))
  vi.stubGlobal('createImageBitmap', vi.fn(async () => image))
  const refresh = vi.fn()
  const bg = new Background('/assets/game', 'm', refresh)
  await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  const calls: number[][] = []
  const translates: number[][] = []
  const ctx = {
    fillRect: vi.fn(), save: vi.fn(), restore: vi.fn(), scale: vi.fn(),
    translate: (x: number, y: number) => translates.push([x, y]),
    drawImage: (_: unknown, ...args: number[]) => calls.push(args),
  } as unknown as CanvasRenderingContext2D
  // camera x=1000, width=390 → tile 0 (0..1119.75) & tile 1 (1119.75..2239.5, flipped), cameraY=120
  expect(bg.draw(ctx, 1000, 390, 204, 0, 240, 0.75, 120)).toBe(true)
  expect(calls[0]).toEqual([-1000, -120, 1121, 480])
  expect(translates).toEqual([[1241, -120]])
  expect(calls[1]).toEqual([0, 0, 1121, 480])
  bg.destroy()
})
