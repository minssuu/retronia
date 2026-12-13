import { DT, overlaps, type Area, type Box, type Point } from './cube'
import type { World } from './world'

export type Order = 'attack' | 'skill1' | 'skill2' | 'skill3' | 'ultimate'
type Phase = 'follow' | 'deploy' | 'act' | 'linger' | 'return'
type Request = { id: Order; pressed: number }

function front(p: Point, dir: number, box: Box): Box {
  return { ...box, x: p.x + dir * box.x - (dir < 0 ? box.width : 0), y: p.y + box.y }
}

export class Companion {
  phase: Phase = 'follow'
  order: Order = 'attack'
  combo = 0
  actStarted = -Infinity
  until = 0
  private previousHit = -Infinity
  private pressed = 0
  private impact = Infinity
  private start = { x: 0, y: 0 }
  private pending?: Request
  shot?: Box & { dir: number; remaining: number }

  canRequest(w: World) {
    return !!w.active && !this.pending && this.phase !== 'deploy'
      && (this.phase !== 'act' || this.until - w.time <= w.rules.companion.inputBufferMs)
  }

  request(w: World, id: Order) {
    const c = w.rules.companion
    if (!this.canRequest(w)) return
    // 첫 유효 예약 한 건만 유지. 실행 시점이 버퍼 밖이면 쿨타임도 소비하지 않는다.
    if (this.phase === 'act') {
      this.pending = { id, pressed: w.time }
    } else if (this.phase === 'follow' || this.phase === 'return') {
      this.start = { ...w.log }
      this.phase = 'deploy'
      this.until = w.time + c.deployMs
      this.order = id
      this.pressed = w.time
    } else this.act(w, { id, pressed: w.time })
    if (id === 'ultimate') w.sp -= w.rules.actions.ultimate.spCost
    else w.readyAt[id] = w.time + w.rules.actions[id].cooldownMs
  }

  cancel(w: World, id: string) {
    if (this.pending?.id === id) {
      if (this.pending.id === 'ultimate') w.gainSp(w.rules.actions.ultimate.spCost)
      else w.readyAt[this.pending.id] = w.time
      this.pending = undefined
    }
  }

  private act(w: World, { id, pressed }: Request) {
    const a = w.rules.actions
    this.phase = 'act'
    this.actStarted = w.time
    this.order = id
    // 콤보 창은 적중 여부와 무관하게 직전 판정 시각 기준이다.
    if (id === 'attack') {
      this.combo = pressed >= this.previousHit && pressed - this.previousHit <= a.attack.comboWindowMs
        ? (this.combo + 1) % a.attack.hits.length : 0
    } else this.previousHit = -Infinity
    const action = id === 'attack' ? a.attack.hits[this.combo]! : a[id]
    this.impact = w.time + ('fireAtMs' in action ? action.fireAtMs : action.hitAtMs)
    this.until = w.time + ('durationMs' in action ? action.durationMs : action.lucidLockMs)
    // 합동 정지·무적은 출격이 끝나 행동을 시작할 때 적용한다.
    if (id === 'skill3' || id === 'ultimate') {
      w.lockUntil = w.time + a[id].lucidLockMs
      w.vx = 0
      w.dashUntil = w.time
    }
  }

  area(w: World): Area | undefined {
    if (this.phase !== 'act') return
    const { attack, skill1, skill3 } = w.rules.actions
    switch (this.order) {
      case 'attack': return front(w.log, w.facing, attack.hits[this.combo]!.box)
      case 'skill1': return { x: w.log.x, y: w.log.y - w.data.companionFollow.hitbox.height / 2, radius: skill1.radius }
      case 'ultimate': {
        const { left, right, top, bottom } = w.camera
        return { x: left, y: top, width: right - left, height: bottom - top }
      }
      case 'skill3': return front(w, w.facing, skill3.area)
    }
  }

  private strike(w: World) {
    const a = w.rules.actions
    this.impact = Infinity
    if (this.order === 'skill2') {
      const { width, height, maxDistance } = a.skill2.projectile
      // 탄은 동료 판정 중심 높이에서 발사한다.
      this.shot = { x: w.log.x - width / 2, y: w.log.y - (w.data.companionFollow.hitbox.height + height) / 2,
        width, height, dir: w.facing, remaining: maxDistance }
      return
    }
    if (this.order === 'attack') this.previousHit = w.time
    const area = this.area(w)!
    const damage = this.order === 'attack' ? a.attack.hits[this.combo]!.damage : a[this.order].damage
    for (const enemy of w.enemies) {
      if (!enemy.hp || !overlaps(area, enemy.box)) continue
      const push = this.order === 'skill1' ? (Math.sign(enemy.x - w.log.x) || w.facing) * a.skill1.knockbackX : 0
      enemy.hit(w, damage, push, this.order)
    }
  }

  private projectile(w: World, move: boolean) {
    const shot = this.shot
    if (!shot) return
    const { projectile, damage } = w.rules.actions.skill2
    const distance = move ? Math.min(shot.remaining, projectile.speed * DT) : 0
    shot.x += distance * shot.dir
    shot.remaining -= distance
    let first
    for (const enemy of w.enemies) {
      if (enemy.hp && overlaps(shot, enemy.box) && (!first || (enemy.x - first.x) * shot.dir < 0)) first = enemy
    }
    if (first) first.hit(w, damage, 0, 'skill2')
    if (first || !shot.remaining) this.shot = undefined
  }

  step(w: World, behind: Point) {
    const c = w.rules.companion
    const frontX = w.x + w.facing * c.deployFrontX
    const back = this.phase === 'return' || this.phase === 'follow'
    const duration = back ? c.returnMs : c.deployMs
    const remaining = this.phase === 'return' || this.phase === 'deploy' ? Math.max(0, this.until - w.time) / duration : 0
    w.log.x = this.start.x * remaining + (back ? behind.x : frontX) * (1 - remaining)
    w.log.y = this.start.y * remaining + (back ? behind.y : w.y) * (1 - remaining)
    const moving = !!this.shot
    if (this.phase === 'act' && w.time >= this.impact) this.strike(w)
    this.projectile(w, moving)
    if (w.time < this.until) return
    switch (this.phase) {
      case 'deploy':
        this.act(w, { id: this.order, pressed: this.pressed })
        break
      case 'act': {
        const next = this.pending
        this.pending = undefined
        if (next) this.act(w, next)
        else if (w.held.has('attack')) this.act(w, { id: 'attack', pressed: w.time })
        else {
          this.phase = 'linger'
          this.until = w.time + c.lingerMs
        }
        break
      }
      case 'linger':
        this.start = { ...w.log }
        this.phase = 'return'
        this.until = w.time + c.returnMs
        break
      case 'return': this.phase = 'follow'
    }
  }
}
