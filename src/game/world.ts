import type { ButtonId, CooldownButtonId, CompanionId, HudSnapshot, InputCommand } from '../shared/game-interface'
import type { Stage } from './stage'
import type { Climb, Platform, StageMap } from './map'
import type values from '../../data/test-values.json'
import { body, Cube, DT, STEP, type Combat, type Point } from './cube'
import { Companion, type Order } from './companion'

export type Values = typeof values
const orders: Exclude<Order, 'ultimate'>[] = ['attack', 'skill1', 'skill2', 'skill3']
const buttons: CooldownButtonId[] = ['jump', 'dash', ...orders, 'buff']

type TrailEntry = Point & { climbing: boolean; airborne: boolean }

export class World {
  readonly map?: StageMap
  x = 0
  y: number
  vx = 0
  vy = 0
  facing = 1
  landedAt = -Infinity
  ground: Platform | null = null
  climb: Climb | null = null
  logMoving = false
  logClimbing = false
  logAirborne = false
  log: Point
  readonly companion = new Companion()
  readonly enemies: Cube[] = []
  currency = 0
  sp = 0
  viewWidth: number
  camY = 0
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
  private camTracking = false
  private ignorePlatform: Platform | null = null
  private ignoreUntil = 0
  private climbCooldownUntil = 0
  private readonly trail: TrailEntry[]
  private cursor = 0
  private elapsed = 0

  constructor(readonly data: Values, readonly rules: Combat, readonly active: CompanionId | null,
    readonly stage?: Stage) {
    this.map = stage?.map
    this.viewWidth = Math.round(data.view.internalHeight * data.view.aspect)
    this.x = stage?.data.playerStartX ?? 0
    this.hp = rules.lucidDamage.hpMax
    if (this.map) {
      this.y = this.map.spawn.y
      this.ground = this.map.platformFor(this.x, this.y) ?? null
      if (this.ground) this.y = this.ground.y
      this.camY = this.clampCamY(this.y - data.view.internalHeight * 0.62)
    } else {
      this.y = data.view.groundY
    }
    this.log = { x: this.x - rules.companion.followBehindX, y: this.y }
    this.trail = Array.from({ length: Math.round(rules.companion.followDelayMs / STEP) },
      () => ({ x: this.x, y: this.y, climbing: false, airborne: false }))
  }

  get box() { return body(this, this.data.lucid.hitbox) }
  get multiplier() { return this.time < this.buffUntil ? this.rules.actions.buff.damageMultiplier : 1 }
  get failed() { return this.time >= this.failAt }
  get grounded() { return !this.climb && (this.map ? this.ground !== null : this.y >= this.data.view.groundY) }

  private clampCamY(y: number) {
    if (!this.map) return 0
    const max = Math.max(0, this.map.height - this.data.view.internalHeight)
    return Math.max(0, Math.min(max, y))
  }

  private updateCameraY() {
    if (!this.map) return
    const target = this.clampCamY(this.y - this.data.view.internalHeight * 0.62)
    const diff = target - this.camY
    if (!this.camTracking) {
      if (Math.abs(diff) <= 24) return
      this.camTracking = true
    }
    this.camY += diff * Math.min(1, 8 * DT)
    if (Math.abs(target - this.camY) < 0.25) {
      this.camY = target
      this.camTracking = false
    }
  }

  get camera() {
    const lead = Math.round(this.x - this.viewWidth / 2 + this.facing * this.data.view.cameraLeadX)
    const left = this.stage ? Math.max(0, Math.min(lead, this.stage.data.length - this.viewWidth)) : lead
    const top = Math.round(this.camY)
    return {
      left,
      right: this.stage ? Math.min(this.stage.data.length, left + this.viewWidth) : left + this.viewWidth,
      top,
      bottom: top + this.data.view.internalHeight,
    }
  }

  get ultimateReady() {
    return !!this.active && !!this.hp && this.sp >= this.rules.actions.ultimate.spCost
  }

  gainSp(value: number) {
    this.sp = Math.min(this.rules.sp.max, this.sp + value)
    if (this.ultimateReady) this.stage?.showSpHint()
  }

  spawn(x: number, y?: number) {
    if (this.map) {
      const plat = this.map.platformFor(x, y)
      const bounds = plat
        ? (plat.x1 + 8 <= plat.x2 - 8
          ? { minX: plat.x1 + 8, maxX: plat.x2 - 8 }
          : { minX: (plat.x1 + plat.x2) / 2, maxX: (plat.x1 + plat.x2) / 2 })
        : undefined
      const enemy = new Cube(x, plat?.y ?? y ?? this.map.spawn.y, this.rules.enemies.glitch_cube, bounds)
      this.enemies.push(enemy)
      return enemy
    }
    const enemy = new Cube(x, y ?? this.data.view.groundY, this.rules.enemies.glitch_cube)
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
    const cam = this.camera
    return {
      lucid: { hp: this.hp, hpMax: this.rules.lucidDamage.hpMax },
      companions: this.active ? [{ id: this.active, hp: 0, hpMax: 0, onField: true }] : [],
      activeCompanion: this.active, stageProgress: this.stage ? this.x / this.stage.data.length : 0,
      cooldowns, disabledButtons, lockedButtons, currencyGained: this.currency,
      buff,
      sp: { value: this.sp, max: this.rules.sp.max, ultimateReady: this.ultimateReady },
      statusEffects: buff ? [{ id: this.rules.statusIcons.buff, kind: 'buff', ...buff }] : [],
      minimap: {
        length: this.stage?.data.length ?? 0, lucidX: this.x, view: { left: cam.left, right: cam.right },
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
    this.climb = null
    this.ground = null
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
    if (id === 'dash' && this.climb) return true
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

  private refreshGround(ignored: Platform | null) {
    if (!this.map) return null
    if (this.ground && this.ground !== ignored
      && this.x >= this.ground.x1 && this.x <= this.ground.x2
      && Math.abs(this.y - this.ground.y) <= 0.5) {
      return this.ground
    }
    this.ground = this.vy >= 0 ? (this.map.landing(this.x, this.y, this.y, ignored) ?? null) : null
    return this.ground
  }

  private move() {
    const { lucid, physics, view } = this.data
    if (this.time < this.lockUntil) {
      this.updateCameraY()
      return
    }
    const map = this.map

    if (this.climb && map) {
      if (this.axis.x) this.facing = Math.sign(this.axis.x)
      if (this.jumpBuffer > 0) {
        this.jumpBuffer = 0
        if (this.axis.x !== 0) {
          const dir = Math.sign(this.axis.x)
          this.facing = dir
          this.climb = null
          this.climbCooldownUntil = this.time + 180
          this.vx = dir * lucid.runSpeed
          this.vy = -lucid.jumpVelocity * 0.6
          this.cut = !this.held.has('jump')
          this.x += this.vx * DT
          if (this.stage) this.x = this.stage.constrain(this.x)
          this.y += this.vy * DT
          this.updateCameraY()
          return
        }
      }
      const speed = this.climb.kind === 'ladder' ? 100 : 85
      const dy = Math.abs(this.axis.y) > 0.5 ? Math.sign(this.axis.y) : 0
      this.x = this.climb.x
      this.vx = 0
      this.vy = 0
      if (dy !== 0) {
        this.y += dy * speed * DT
        if (dy < 0 && this.y <= this.climb.top) {
          const topPlat = map.topPlatformFor(this.climb)
          if (topPlat) {
            this.x = Math.max(topPlat.x1, Math.min(topPlat.x2, this.climb.x))
            this.y = topPlat.y
            this.ground = topPlat
            this.climb = null
          } else {
            this.y = this.climb.top
          }
        } else if (dy > 0 && this.y >= this.climb.bottom) {
          const botPlat = map.bottomPlatformFor(this.climb)
          if (botPlat) {
            this.y = botPlat.y
            this.ground = botPlat
            this.climb = null
          } else {
            this.y = this.climb.bottom
          }
        }
      }
      this.updateCameraY()
      return
    }

    const ignored = this.time < this.ignoreUntil ? this.ignorePlatform : null
    if (map) this.refreshGround(ignored)

    if (map && this.time >= Math.max(this.stunUntil, this.dashUntil, this.climbCooldownUntil)) {
      if (this.axis.y < -0.5) {
        const c = map.climbUpAt(this.x, this.y)
        if (c) {
          this.climb = c
          this.x = c.x
          this.vx = 0
          this.vy = 0
          this.ground = null
          this.jumpBuffer = 0
          this.cut = false
          const speed = c.kind === 'ladder' ? 100 : 85
          this.y = Math.max(c.top, Math.min(c.bottom, this.y) - speed * DT)
          if (this.y <= c.top) {
            const topPlat = map.topPlatformFor(c)
            if (topPlat) {
              this.x = Math.max(topPlat.x1, Math.min(topPlat.x2, c.x))
              this.y = topPlat.y
              this.ground = topPlat
              this.climb = null
            }
          }
          this.updateCameraY()
          return
        }
      } else if (this.axis.y > 0.5 && this.ground && this.jumpBuffer === 0) {
        const c = map.climbDownAt(this.x, this.y)
        if (c) {
          this.climb = c
          this.x = c.x
          this.vx = 0
          this.vy = 0
          this.ground = null
          const speed = c.kind === 'ladder' ? 100 : 85
          this.y = Math.min(c.bottom, Math.max(this.y, c.top) + speed * DT)
          this.updateCameraY()
          return
        }
      }
    }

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
    if (this.stage) this.x = this.stage.constrain(this.x)

    const wasGrounded = this.grounded
    if (this.jumpBuffer > 0 && wasGrounded) {
      this.jumpBuffer = 0
      if (this.axis.y > 0.5) {
        this.cut = false
        if (this.ground && !this.ground.solid) {
          this.ignorePlatform = this.ground
          this.ignoreUntil = this.time + 250
          this.ground = null
        }
      } else {
        this.vy = -lucid.jumpVelocity
        this.cut = !this.held.has('jump')
        this.ground = null
      }
    }
    if (this.cut && this.vy < 0) this.vy *= lucid.jumpCutMultiplier
    this.cut = false
    if (this.jumpBuffer > 0) this.jumpBuffer -= STEP
    this.vy = Math.min(physics.maxFallSpeed, this.vy + physics.gravity * DT)
    const prevY = this.y
    const nextY = prevY + this.vy * DT

    if (!map) {
      const airborne = prevY < view.groundY
      this.y = Math.min(view.groundY, nextY)
      if (airborne && this.y === view.groundY) this.landedAt = this.time + STEP
      if (this.y === view.groundY) this.vy = 0
      return
    }

    const activeIgnore = this.time < this.ignoreUntil ? this.ignorePlatform : null
    if (this.vy >= 0) {
      const land = map.landing(this.x, prevY, nextY, activeIgnore)
      if (land) {
        if (!wasGrounded) this.landedAt = this.time + STEP
        this.y = land.y
        this.vy = 0
        this.ground = land
        this.updateCameraY()
        return
      }
    }
    this.ground = null
    this.y = Math.min(map.height, nextY)
    if (this.y === map.height) this.vy = 0
    this.updateCameraY()
  }

  private follow() {
    const past = this.trail[this.cursor]
    const oldX = this.log.x
    if (this.active) {
      const behind = past?.climbing
        ? { x: past.x, y: past.y }
        : { x: (past ?? this).x - this.facing * this.rules.companion.followBehindX, y: (past ?? this).y }
      this.companion.step(this, behind)
    }
    this.logMoving = this.log.x !== oldX
    this.logClimbing = !!this.climb && !!past?.climbing
    this.logAirborne = this.map ? !!past?.airborne : this.log.y < this.data.view.groundY
    if (past) {
      past.x = this.x
      past.y = this.y
      past.climbing = !!this.climb
      past.airborne = !this.grounded && !this.climb
      this.cursor = (this.cursor + 1) % this.trail.length
    }
  }
}
