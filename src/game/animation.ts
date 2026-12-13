import { characters } from '../../docs/05_assets/animations.json'
import type { Cube } from './cube'
import type { World } from './world'

export type Actor = keyof typeof characters
type Actions<C extends Actor> = (keyof typeof characters[C]['actions'] & string) | (C extends 'log' ? 'ultimate' : never)
type Clip = { frames: number; frameMs: number; loop: boolean; next?: string; source?: string }
export type Pose = { action: string; source: string; frame: number; count: number }

export function sample<C extends Actor>(actor: C, action: Actions<C>, elapsed: number): Pose {
  const clips: Record<string, Clip> = characters[actor].actions
  if (actor === 'log' && action === 'ultimate' && !clips.ultimate) {
    return { ...sample('log', 'skill3', elapsed), action: 'ultimate' }
  }
  let name: string = action
  let clip = clips[name]!
  const duration = clip.frames * clip.frameMs
  if (!clip.loop && clip.next && elapsed >= duration) {
    elapsed -= duration
    name = clip.next
    clip = clips[name]!
  }
  const index = Math.floor(Math.max(0, elapsed) / clip.frameMs)
  return { action: name, source: clip.source ?? name, count: clip.frames,
    frame: clip.loop ? index % clip.frames : Math.min(index, clip.frames - 1) }
}

function duration(clip: Clip) { return clip.frames * clip.frameMs }

export function lucidPose(w: World) {
  const { time, companion: c } = w
  const clips = characters.lucid.actions
  const buff = w.buffUntil - w.rules.actions.buff.durationMs
  const joint = c.order === 'ultimate' && 'command_ultimate' in clips ? 'command_ultimate' : 'command_joint'
  if (time < w.stunUntil) return sample('lucid', 'hit', time - w.stunUntil + w.rules.lucidDamage.stunMs)
  if (time < w.lockUntil) return sample('lucid', joint, time - c.actStarted)
  if (time < w.dashUntil) return sample('lucid', 'dash', time - w.dashUntil + w.data.lucid.dash.durationMs)
  if (buff >= 0 && time - buff < duration(clips.buff)) return sample('lucid', 'buff', time - buff)
  if (c.order !== 'skill3' && c.order !== 'ultimate' && time - c.actStarted < duration(clips.command))
    return sample('lucid', 'command', time - c.actStarted)
  if (w.climb) return sample('lucid', 'climb', time)
  if (!w.grounded) return sample('lucid', w.vy < 0 ? 'jump_up' : 'jump_down', time)
  if (time - w.landedAt < duration(clips.land)) return sample('lucid', 'land', time - w.landedAt)
  if (w.vx) return sample('lucid', 'run', time)
  // On returning to rest, let the last one-shot's next clip start at its own frame zero.
  const hit = w.stunUntil - w.rules.lucidDamage.stunMs
  const last = Math.max(hit, w.landedAt, buff, c.actStarted)
  if (last < 0) return sample('lucid', 'idle', time)
  const action = last === hit ? 'hit' : last === w.landedAt ? 'land' : last === buff ? 'buff'
    : c.order === 'skill3' || c.order === 'ultimate' ? joint : 'command'
  return sample('lucid', action, time - last)
}

export function logPose(w: World, hitElapsed?: number) {
  const { time, companion: c, rules } = w
  // 현재 동료는 무적이다. 피격 모션은 별도 표시 요청이 있을 때만 사용한다.
  if (hitElapsed !== undefined) return sample('log', 'hit', hitElapsed)
  if (c.phase === 'deploy') return sample('log', 'deploy', time - c.until + rules.companion.deployMs)
  if (c.phase === 'return') return sample('log', 'return', time - c.until + rules.companion.returnMs)
  if (c.phase === 'act') {
    const action = c.order === 'attack' && c.combo === 2 ? 'attack3' : c.order
    return sample('log', action, time - c.actStarted)
  }
  if (w.logClimbing) return sample('log', 'climb', time)
  if (w.logAirborne) return sample('log', 'jump', time)
  return sample('log', w.logMoving ? 'run' : 'idle', time)
}

export function cubePose(c: Cube, time: number) {
  const elapsed = time - c.until
  switch (c.phase) {
    case 'death': return sample('glitch_cube', 'death', elapsed + c.spec.deathMs)
    case 'stun': return sample('glitch_cube', 'hit', elapsed + c.spec.hitStunMs)
    case 'telegraph': return sample('glitch_cube', 'telegraph', elapsed + c.spec.lunge.telegraphMs)
    case 'lunge': return sample('glitch_cube', 'lunge', elapsed + c.spec.lunge.durationMs)
    case 'recover': return sample('glitch_cube', 'idle', time)
    default: return sample('glitch_cube', 'move', time)
  }
}
