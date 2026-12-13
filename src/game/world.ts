import type { ButtonId, InputCommand } from '../shared/game-interface'
import type values from '../../data/test-values.json'

export type Values = typeof values
const HZ = 120
const DT = 1 / HZ
const ticks = (ms: number) => Math.round(ms * HZ / 1000)

export class World {
  x = 0
  y: number
  vx = 0
  vy = 0
  log: { x: number; y: number }
  axis = { x: 0, y: 0 }
  readonly held = new Set<ButtonId>()
  private jumpBuffer = 0
  private cut = false
  private readonly trail: { x: number; y: number }[]
  private cursor = 0
  private elapsed = 0
  private tick = 0

  constructor(readonly data: Values) {
    this.y = data.view.groundY
    this.log = { x: data.companionFollow.offsetX, y: this.y }
    this.trail = Array.from({ length: ticks(data.companionFollow.followDelayMs) },
      () => ({ x: 0, y: this.y }))
  }

  clearInput() {
    this.axis = { x: 0, y: 0 }
    this.held.clear()
    this.jumpBuffer = 0
    this.cut = false
  }

  input(command: InputCommand) {
    if (command.kind === 'axis') {
      this.axis = { x: command.x, y: command.y }
      return
    }
    const { button, phase } = command
    if (phase === 'press') {
      if (this.held.has(button)) return
      this.held.add(button)
      if (button === 'jump') this.jumpBuffer = ticks(this.data.lucid.jumpBufferMs)
    } else if (this.held.delete(button) && button === 'jump') {
      if (phase === 'cancel') this.jumpBuffer = 0
      this.cut = true
    }
  }

  advance(ms: number) {
    this.elapsed += ms
    const target = Math.floor(this.elapsed * HZ / 1000 + 1e-8)
    while (this.tick < target) {
      this.step()
      this.tick++
    }
  }

  private step() {
    const { lucid, physics, view, companionFollow } = this.data
    const delta = this.axis.x * lucid.runSpeed - this.vx
    const limit = (this.axis.x ? lucid.acceleration : lucid.deceleration) * DT
    this.vx += Math.max(-limit, Math.min(limit, delta))
    this.x += this.vx * DT

    if (this.jumpBuffer > 0 && this.y === view.groundY) {
      this.vy = -lucid.jumpVelocity
      this.jumpBuffer = 0
      this.cut = !this.held.has('jump')
    }
    if (this.cut && this.vy < 0) this.vy *= lucid.jumpCutMultiplier
    this.cut = false
    if (this.jumpBuffer > 0) this.jumpBuffer--
    this.vy = Math.min(physics.maxFallSpeed, this.vy + physics.gravity * DT)
    this.y = Math.min(view.groundY, this.y + this.vy * DT)
    if (this.y === view.groundY) this.vy = 0

    // TBD(Claude) 방향 전환 시에도 고정 오프셋을 쓸지, 점프도 그대로 따라갈지 확정 필요.
    const past = this.trail[this.cursor]
    this.log.x = (past ?? this).x + companionFollow.offsetX
    this.log.y = (past ?? this).y
    if (past) {
      past.x = this.x
      past.y = this.y
      this.cursor = (this.cursor + 1) % this.trail.length
    }
  }
}
