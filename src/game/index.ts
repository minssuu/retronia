import type {
  CreateGame, GameEventMap, GameEventName, GameInstance, GameStartOptions, PauseReason,
} from '../shared/game-interface'
import type { Combat } from './cube'
import { Stage } from './stage'
import { renderer } from './render'
import { World, type Values } from './world'

export { drawAvatarPortrait } from './sprites'

export const createGame: CreateGame = (container, options) => mount(container, options)

export function mount(
  container: HTMLElement, options: GameStartOptions,
  inspect?: (world: World, time: number) => void,
): GameInstance {
  const events = new EventTarget()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const data = options.data.testValues as Values | undefined
  const rules = options.data.combat as Combat | undefined
  let lastHud = -Infinity
  let previous = ''
  let state: 'loading' | 'ready' | 'running' | 'paused' | 'finished' | 'destroyed' = 'loading'
  let world: World
  let view: ReturnType<typeof renderer>
  let frame = 0
  let last = 0
  let requestId: string | undefined
  const reasons = new Set<PauseReason>()

  function emit<K extends GameEventName>(name: K, detail: GameEventMap[K]) {
    if (state !== 'destroyed') events.dispatchEvent(new CustomEvent(name, { detail }))
  }

  function sync() {
    const now = performance.now()
    world.advance(now - last)
    last = now
    return dispatchStage()
  }

  function uniqueId() {
    return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('')
  }

  function dispatchStage() {
    const stage = world.stage
    if (stage) {
      while (stage.hints.length) emit('hint', stage.hints.shift()!)
    }
    if (state === 'destroyed' || state === 'finished') return false
    if (stage?.script) {
      if (!requestId) {
        requestId = uniqueId()
        const request = { requestId, scriptId: stage.script }
        suspend('dialogue')
        publishHud()
        emit('dialogue', request)
      }
      return false
    }
    if (!world.failed && !stage?.cleared) return true
    state = 'finished'
    cancelAnimationFrame(frame)
    view.draw()
    emit('result', {
      resultId: uniqueId(), stageId: options.stageId, elapsedMs: world.time,
      seenEventIds: stage ? [...stage.visited] : [],
      ...(stage?.cleared
        ? { outcome: 'clear', ...stage.clearRewards(world.currency) }
        : { outcome: 'fail', joinedCompanions: [] }),
    })
    return false
  }

  function publishHud() {
    const now = performance.now()
    if (now - lastHud < 100) return
    const hud = world.hud()
    const key = JSON.stringify(hud)
    if (key === previous) return
    lastHud = now
    previous = key
    emit('hud', hud)
  }

  function render() {
    if (state !== 'running') return
    if (!sync()) return
    view.draw()
    frame = requestAnimationFrame(render)
    inspect?.(world, last)
    publishHud()
  }

  function run() {
    state = 'running'
    last = performance.now()
    frame = requestAnimationFrame(render)
    if (document.hidden) pause('hidden')
  }

  function pause(reason: PauseReason) {
    if (state !== 'running' && state !== 'paused') return
    reasons.add(reason)
    if (state === 'running' && sync()) suspend(reason)
  }

  function suspend(reason: PauseReason) {
    reasons.add(reason)
    if (state === 'paused') return
    state = 'paused'
    cancelAnimationFrame(frame)
    world.clearInput()
    view.draw()
    emit('paused', { reason })
  }

  function resume() {
    if (state !== 'paused' || document.hidden) return
    reasons.delete('user')
    reasons.delete('menu')
    reasons.delete('hidden')
    reasons.delete('blur')
    if (reasons.size) return
    run()
    emit('resumed', {})
  }

  const blur = () => pause('blur')
  const visibility = () => { if (document.hidden) pause('hidden') }
  const listeners = new AbortController()
  queueMicrotask(() => {
    if (state === 'destroyed') return
    if (!rules?.actions?.ultimate || !rules.sp || !rules.statusIcons || !rules.companion || !rules.enemies?.glitch_cube || !rules.lucidDamage
      || !ctx || !data?.view || !data.physics || !data.lucid?.hitbox || !data.companionFollow?.hitbox) {
      emit('error', { code: 'INIT', message: 'Canvas 2D 또는 테스트 데이터가 없습니다.', fatal: true })
      return
    }
    const stage = options.data.stage ? new Stage(options.data.stage, options.seenEventIds) : undefined
    world = new World(data, rules, options.companions[0] ?? null, stage)
    view = renderer(ctx, world, options.avatar, options.assetBaseUrl)
    const bounds = container.getBoundingClientRect()
    container.append(canvas)
    view.resize(bounds.width, bounds.height, window.devicePixelRatio)
    window.addEventListener('blur', blur, { signal: listeners.signal })
    document.addEventListener('visibilitychange', visibility, { signal: listeners.signal })
    state = 'ready'
    emit('ready', { stageId: options.stageId })
  })

  return {
    on(name, handler) {
      const receive = (event: Event) => handler((event as CustomEvent).detail)
      events.addEventListener(name, receive, { signal: listeners.signal })
      return () => events.removeEventListener(name, receive)
    },
    start() {
      if (state !== 'ready') return
      world.stage?.advance(world)
      run()
      publishHud()
      dispatchStage()
    },
    pause,
    resume,
    dialogueDone(id) {
      if (state !== 'paused' || !reasons.has('dialogue')) return
      if (world.stage) {
        if (!requestId || id !== requestId) return
        requestId = undefined
        world.stage.script = undefined
        world.stage.advance(world)
        publishHud()
        if (!dispatchStage()) return
      }
      reasons.delete('dialogue')
      if (!reasons.size) resume()
    },
    resize(w, h, dpr) {
      if (state !== 'destroyed') view?.resize(w, h, dpr)
    },
    input(command) {
      if (state !== 'running') return
      if (!sync()) return
      world.input(command)
      dispatchStage()
    },
    destroy() {
      state = 'destroyed'
      listeners.abort()
      cancelAnimationFrame(frame)
      view?.destroy()
      canvas.remove()
    },
  }
}
