import type config from '../../data/combat.json'
import type { Order } from './companion'
import type { World } from './world'

export type Combat = typeof config
export const STEP = 5
export const DT = STEP / 1000
export type Point = { x: number; y: number }
export type Box = Point & { width: number; height: number }
export type Area = Box | (Point & { radius: number })

export function body(p: Point, size: Pick<Box, 'width' | 'height'>): Box {
  return { x: p.x - size.width / 2, y: p.y - size.height, ...size }
}

export function overlaps(a: Area, b: Box) {
  if ('radius' in a) {
    const dx = Math.max(b.x - a.x, 0, a.x - b.x - b.width)
    const dy = Math.max(b.y - a.y, 0, a.y - b.y - b.height)
    return dx * dx + dy * dy <= a.radius * a.radius
  }
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

type Phase = 'patrol' | 'chase' | 'telegraph' | 'lunge' | 'recover' | 'stun' | 'death'

export class Cube {
  phase: Phase = 'patrol'
  x: number
  hp: number
  until = 0
  private dir = 1
  private push = 0

  constructor(readonly origin: number, readonly y: number, readonly spec: Combat['enemies']['glitch_cube']) {
    this.x = origin
    this.hp = spec.hp
  }

  get facing() { return this.dir }
  get box() { return body(this, this.spec.size) }

  hit(world: World, damage: number, push = 0, order?: Order) {
    if (!this.hp) return
    this.hp = Math.max(0, this.hp - Math.round(damage * world.multiplier))
    if (order && order !== 'ultimate') {
      const sp = world.rules.sp
      world.gainSp(sp.perHit[order] + (this.hp ? 0 : sp.perKill))
    }
    this.phase = this.hp ? 'stun' : 'death'
    this.until = world.time + (this.hp ? this.spec.hitStunMs : this.spec.deathMs)
    this.push = push
  }

  step(world: World) {
    const { time } = world
    const s = this.spec
    const { lunge } = s
    const dx = world.x - this.x
    const distance = Math.abs(dx)
    if (this.phase === 'death') {
      if (time < this.until) return
      world.currency += s.dropCurrency
      return 'remove'
    }
    // 경직 중 밀림 유지, 경직·회복 중에도 몸 접촉 적용. 감지 거리는 수평 기준.
    if (this.phase === 'stun' && time <= this.until) {
      if (time > this.until - s.hitStunMs) this.x += this.push * DT
    } else if (this.phase === 'telegraph') {
      if (time >= this.until) {
        this.phase = 'lunge'
        this.until = time + lunge.durationMs
      }
    } else if (this.phase === 'lunge') {
      this.x += this.dir * lunge.speed * DT
    } else if (this.phase !== 'recover' || time >= this.until) {
      if (distance <= lunge.triggerRange) {
        this.dir = Math.sign(dx) || this.dir
        this.phase = 'telegraph'
        this.until = time + lunge.telegraphMs
      } else if (distance <= s.chaseRange) {
        this.phase = 'chase'
        this.x += Math.sign(dx) * s.chaseSpeed * DT
      } else {
        this.phase = 'patrol'
        if (this.x >= this.origin + s.patrolRange) this.dir = -1
        if (this.x <= this.origin - s.patrolRange) this.dir = 1
        this.x += this.dir * s.patrolSpeed * DT
      }
    }
    if (overlaps(this.box, world.box)) {
      world.hurt(this.phase === 'lunge' ? lunge.damage : s.contactDamage, this.x)
    }
    if (this.phase === 'lunge' && time >= this.until) {
      this.phase = 'recover'
      this.until = time + lunge.recoverMs
    }
  }
}
