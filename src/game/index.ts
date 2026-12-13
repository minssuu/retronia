import type {
  CreateGame, GameEventMap, GameEventName, GameInstance, GameStartOptions, PauseReason,
} from '../shared/game-interface'
import { renderer } from './render'
import { World, type Values } from './world'

export const createGame: CreateGame = (container, options) => mount(container, options)

export function mount(
  container: HTMLElement, options: GameStartOptions,
  inspect?: (world: World, time: number) => void,
): GameInstance {
  const events = new EventTarget()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const data = options.data.testValues as Values | undefined
  let state: 'loading' | 'ready' | 'running' | 'paused' | 'destroyed' = 'loading'
  let world: World
  let view: ReturnType<typeof renderer>
  let frame = 0
  let last = 0
  const reasons = new Set<PauseReason>()

  function emit<K extends GameEventName>(name: K, detail: GameEventMap[K]) {
    if (state !== 'destroyed') events.dispatchEvent(new CustomEvent(name, { detail }))
  }

  function sync() {
    const now = performance.now()
    world.advance(now - last)
    last = now
  }

  function render() {
    if (state !== 'running') return
    sync()
    view.draw()
    frame = requestAnimationFrame(render)
    inspect?.(world, last)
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
    if (state === 'paused') return
    sync()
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
    if (!ctx || !data?.view || !data.physics || !data.lucid?.hitbox || !data.companionFollow?.hitbox) {
      emit('error', { code: 'INIT', message: 'Canvas 2D 또는 테스트 데이터가 없습니다.', fatal: true })
      return
    }
    world = new World(data)
    view = renderer(ctx, world, options.avatar, options.companions.includes('log'))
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
    start() { if (state === 'ready') run() },
    pause,
    resume,
    dialogueDone() {
      // 모듈 C에서 실제 요청 ID를 대조한다. A에는 대화 요청이 없다.
      if (reasons.delete('dialogue') && !reasons.size) resume()
    },
    resize(w, h, dpr) {
      if (state !== 'destroyed') view?.resize(w, h, dpr)
    },
    input(command) {
      if (state !== 'running') return
      sync()
      world.input(command)
    },
    destroy() {
      state = 'destroyed'
      listeners.abort()
      cancelAnimationFrame(frame)
      canvas.remove()
    },
  }
}
