import type { ButtonId, CooldownButtonId, CompanionId, HudSnapshot, InputCommand } from '../shared/game-interface'
import type { Stage } from './stage'
import type values from '../../data/test-values.json'
import { body, Cube, DT, STEP, type Combat, type Point } from './cube'
import { Companion, type Order } from './companion'

export type Values = typeof values
const orders: Exclude<Order, 'ultimate'>[] = ['attack', 'skill1', 'skill2', 'skill3']
const buttons: CooldownButtonId[] = ['jump', 'dash', ...orders, 'buff']

export class World {
  x = 0
  y: number
  vx = 0
  vy = 0
  facing = 1
  landedAt = -Infinity
  logMoving = false
  log: Point
  readonly companion = new Companion()
  readonly enemies: Cube[] = []
  currency = 0
  sp = 0
  viewWidth: number
  hp: number
  time = 0
  buffUntil = 0
  dashUntil = 0
  lockUntil = 0
  immuneUntil = 0
  stunUntil = 0
  failAt = Infinity
  debugBoxes = false
  readonly readyAt: Record<CooldownButtonId, number> = { jump: 0, dash: 0, attack: 0, skill1: 0, skill2: 0, skill3: 0, buff: 0 }
  axis = { x: 0, y: 0 }
  readonly held = new Set<ButtonId>()
  private jumpBuffer = 0
  private cut = false
  private readonly trail: Point[]
  private cursor = 0
  private elapsed = 0

  constructor(readonly data: Values, readonly rules: Combat, readonly active: CompanionId | null,
    readonly stage?: Stage) {
    this.viewWidth = Math.round(data.view.internalHeight * data.view.aspect)
    this.x = stage?.data.playerStartX ?? 0
    this.hp = rules.lucidDamage.hpMax
    this.y = data.view.groundY
    this.log = { x: this.x - rules.companion.followBehindX, y: this.y }
    this.trail = Array.from({ length: Math.round(rules.companion.followDelayMs / STEP) },
      () => ({ x: this.x, y: this.y }))
  }

  get box() { return body(this, this.data.lucid.hitbox) }
  get multiplier() { return this.time < this.buffUntil ? this.rules.actions.buff.damageMultiplier : 1 }
  get failed() { return this.time >= this.failAt }

  get camera() {
    const lead = Math.round(this.x - this.viewWidth / 2 + this.facing * this.data.view.cameraLeadX)
    const left = this.stage ? Math.max(0, Math.min(lead, this.stage.data.length - this.viewWidth)) : lead
    return { left, right: this.stage ? Math.min(this.stage.data.length, left + this.viewWidth) : left + this.viewWidth }
  }

  get ultimateReady() {
    return !!this.active && !!this.hp && this.sp >= this.rules.actions.ultimate.spCost
  }

  gainSp(value: number) {
    this.sp = Math.min(this.rules.sp.max, this.sp + value)
    if (this.ultimateReady) this.stage?.showSpHint()
  }

  spawn(x: number) {
    const enemy = new Cube(x, this.data.view.groundY, this.rules.enemies.glitch_cube)
    this.enemies.push(enemy)
    return enemy
  }

  hud(): HudSnapshot {
    const cooldowns = {} as HudSnapshot['cooldowns']
    const lockedButtons = buttons.filter(id => this.stage && !this.stage.unlocked.has(id))
    const disabledButtons: ButtonId[] = this.active ? [] : [...orders]
    for (const id of buttons) {
      const remainingMs = Math.max(0, this.readyAt[id] - this.time)
      cooldowns[id] = { remainingMs, totalMs: id === 'jump' ? 0 : this.rules.actions[id].cooldownMs }
      if (!disabledButtons.includes(id) && (lockedButtons.includes(id) || !this.hp || remainingMs || this.blocked(id))) disabledButtons.push(id)
    }
    if (!this.ultimateReady || !this.companion.canRequest(this)) disabledButtons.push('ultimate')
    const buff = this.time < this.buffUntil
      ? { remainingMs: this.buffUntil - this.time, totalMs: this.rules.actions.buff.durationMs } : null
    return {
      lucid: { hp: this.hp, hpMax: this.rules.lucidDamage.hpMax },
      companions: this.active ? [{ id: this.active, hp: 0, hpMax: 0, onField: true }] : [],
      activeCompanion: this.active, stageProgress: this.stage ? this.x / this.stage.data.length : 0,
      cooldowns, disabledButtons, lockedButtons, currencyGained: this.currency,
      buff,
      sp: { value: this.sp, max: this.rules.sp.max, ultimateReady: this.ultimateReady },
      statusEffects: buff ? [{ id: this.rules.statusIcons.buff, kind: 'buff', ...buff }] : [],
      minimap: {
        length: this.stage?.data.length ?? 0, lucidX: this.x, view: this.camera,
        companionX: this.active ? this.log.x : null,
        enemies: this.enemies.filter(e => e.hp > 0).map(e => e.x),
        markers: this.stage?.markers() ?? [],
      },
    }
  }

  hurt(damage: number, sourceX: number) {
    if (!this.hp || this.time < this.immuneUntil ||
        (this.time < this.dashUntil && this.data.lucid.dash.invincible) ||
        (this.time < this.lockUntil && this.rules.actions[this.companion.order === 'ultimate' ? 'ultimate' : 'skill3'].lucidInvincible)) return
    const s = this.rules.lucidDamage
    this.hp = Math.max(this.stage?.data.tutorialProtection?.minHp ?? 0, this.hp - damage)
    this.gainSp(this.rules.sp.onDamaged)
    this.immuneUntil = this.time + s.invincibleMs
    this.stunUntil = this.time + s.stunMs
    this.vx = (Math.sign(this.x - sourceX) || -this.facing) * s.knockbackX
    this.vy = -s.knockbackY
    this.jumpBuffer = 0
    this.cut = false
    if (!this.hp) {
      this.failAt = this.time + s.failDelayMs
      this.clearInput()
    }
  }

  clearInput() {
    this.axis = { x: 0, y: 0 }
    this.held.clear()
    this.jumpBuffer = 0
    this.cut = false
  }

  private blocked(id: ButtonId) {
    return (id === 'jump' || id === 'dash') && this.time < Math.max(this.lockUntil, this.stunUntil)
  }

  input(command: InputCommand) {
    if (!this.hp || this.stage?.stopped) return
    if (command.kind === 'axis') {
      if (command.x || command.y) this.stage?.dismiss('stick')
      this.axis = { x: command.x, y: command.y }
      if (command.x && this.time >= Math.max(this.lockUntil, this.stunUntil, this.dashUntil))
        this.facing = Math.sign(command.x)
      return
    }
    const { button, phase } = command
    if (button === 'ultimate') {
      if (phase === 'press' && (!this.ultimateReady || !this.companion.canRequest(this))) return
    } else if (this.stage && !this.stage.unlocked.has(button)) return
    if (phase === 'press') this.stage?.dismiss(button)
    if (phase !== 'press') {
      if (!this.held.delete(button)) return
      if (phase === 'cancel') this.companion.cancel(this, button)
      if (button === 'jump') {
        if (phase === 'cancel') this.jumpBuffer = 0
        this.cut = true
      }
      return
    }
    if (this.held.has(button) || (button !== 'ultimate' && this.readyAt[button] > this.time) || this.blocked(button)) return
    this.held.add(button)
    const { actions } = this.rules
    switch (button) {
      case 'jump': this.jumpBuffer = this.data.lucid.jumpBufferMs; break
      case 'dash':
        this.readyAt.dash = this.time + actions.dash.cooldownMs
        this.dashUntil = this.time + this.data.lucid.dash.durationMs
        break
      case 'buff':
        this.readyAt.buff = this.time + actions.buff.cooldownMs
        this.buffUntil = this.time + actions.buff.durationMs
        break
      default: this.companion.request(this, button)
    }
  }

  advance(ms: number) {
    if (this.stage?.stopped) return
    this.elapsed += ms
    while (this.time + STEP <= this.elapsed + 1e-8 && !this.failed) {
      if (this.hp) {
        this.move()
        if (this.stage) this.x = this.stage.constrain(this.x)
      }
      this.time += STEP
      if (!this.hp) continue
      this.follow()
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (this.enemies[i]!.step(this) === 'remove') this.enemies.splice(i, 1)
      }
      this.stage?.advance(this)
      if (this.stage?.stopped) {
        this.elapsed = this.time
        break
      }
    }
  }

  private move() {
    if (this.time < this.lockUntil) return
    const { lucid, physics, view } = this.data
    // 대시는 시작 방향의 수평 이동만 대체하고 점프와 중력은 유지한다.
    if (this.time < this.dashUntil) {
      this.x += this.facing * lucid.dash.speed * DT
    } else {
      if (this.time >= this.stunUntil) {
        if (this.axis.x) this.facing = Math.sign(this.axis.x)
        const delta = this.axis.x * lucid.runSpeed - this.vx
        const limit = (this.axis.x ? lucid.acceleration : lucid.deceleration) * DT
        this.vx += Math.max(-limit, Math.min(limit, delta))
      }
      this.x += this.vx * DT
    }
    if (this.jumpBuffer > 0 && this.y === view.groundY) {
      this.vy = -lucid.jumpVelocity
      this.jumpBuffer = 0
      this.cut = !this.held.has('jump')
    }
    if (this.cut && this.vy < 0) this.vy *= lucid.jumpCutMultiplier
    this.cut = false
    if (this.jumpBuffer > 0) this.jumpBuffer -= STEP
    this.vy = Math.min(physics.maxFallSpeed, this.vy + physics.gravity * DT)
    const airborne = this.y < view.groundY
    this.y = Math.min(view.groundY, this.y + this.vy * DT)
    if (airborne && this.y === view.groundY) this.landedAt = this.time + STEP
    if (this.y === view.groundY) this.vy = 0
  }

  private follow() {
    const past = this.trail[this.cursor]
    const oldX = this.log.x
    if (this.active) this.companion.step(this, {
      x: (past ?? this).x - this.facing * this.rules.companion.followBehindX, y: (past ?? this).y,
    })
    this.logMoving = this.log.x !== oldX
    if (past) {
      past.x = this.x
      past.y = this.y
      this.cursor = (this.cursor + 1) % this.trail.length
    }
  }
}
