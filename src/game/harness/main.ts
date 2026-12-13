import combat from '../../../data/combat.json'
import type { World } from '../world'
import testValues from '../../../data/test-values.json'
import { mount } from '../index'
import { controls } from './controls'

const element = (id: string) => document.getElementById(id)!
const stage = element('stage')
const status = element('status')
let end = () => {}

function start() {
  end()
  let unbind = () => {}
  let from = 0
  let frames = 0
  let fps = '…'
  let last = 0
  let current: World | undefined
  function spawn(w: World) {
    w.enemies.length = 0
    for (const x of [60, 100, 145]) w.spawn(w.x + x * w.facing)
  }
  const boxes = element('boxes')
  element('spawn').onclick = () => { if (current?.hp) spawn(current) }
  element('heal').onclick = () => { if (current?.hp) current.hp = combat.lucidDamage.hpMax }
  boxes.onclick = () => {
    if (current) {
      current.debugBoxes = !current.debugBoxes
      boxes.classList.toggle('active', current.debugBoxes)
      boxes.setAttribute('aria-pressed', String(current.debugBoxes))
    }
  }
  const game = mount(stage, {
    stageId: 'module_b', companions: ['log'], debug: true, data: { testValues, combat }, assetBaseUrl: '',
    avatar: { eyes: null, hair: null, top: null, bottom: null, shoes: null,
      onepiece: null, headAccessory: null, handProp: null },
  }, (world, time) => {
    if (!current) {
      current = world
      spawn(world)
    }
    if (!from) from = time
    else frames++
    if (time - from >= 1000) {
      fps = (frames * 1000 / (time - from)).toFixed(1)
      frames = 0
      from = time
    }
    if (time - last < 50) return
    last = time
    const pos = (p: { x: number; y: number }) => Math.round(p.x) + ',' + Math.round(p.y)
    const seconds = (ms: number) => (Math.max(ms, 0) / 1000).toFixed(1)
    const cooldowns = Object.entries(world.readyAt).filter(([, t]) => t > world.time)
      .map(([id, t]) => id + ' ' + seconds(t - world.time)).join(' ')
    status.textContent = 'FPS ' + fps + '  루시드 ' + pos(world) + '  로그 ' + pos(world.log)
      + '\n축 ' + world.axis.x.toFixed(2) + ',' + world.axis.y.toFixed(2)
      + ' ' + [...world.held].join(' ')
      + '\nHP ' + world.hp + ' 적 ' + world.enemies.length + ' 재화 ' + world.currency
      + ' 버프 ' + seconds(world.buffUntil - world.time) + 's ' + world.companion.phase
      + '\n대기(s) ' + (cooldowns || '없음')
  })
  const resize = () => {
    const rect = stage.getBoundingClientRect()
    game.resize(rect.width, rect.height, devicePixelRatio)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  function bind() {
    from = frames = last = 0
    unbind = controls(element('stick'), element('buttons'), game.input)
  }
  game.on('ready', () => { bind(); game.start() })
  game.on('result', result => {
    unbind()
    status.textContent = '실패 · HP 0 · ' + result.elapsedMs + 'ms · 새 시작으로 재도전'
  })
  game.on('error', e => { status.textContent = e.message })
  game.on('paused', e => {
    unbind()
    status.textContent = '정지 (' + e.reason + ') · 계속을 눌러 재개'
  })
  game.on('resumed', bind)
  element('pause').onclick = () => game.pause('user')
  element('resume').onclick = game.resume
  end = () => {
    unbind()
    observer.disconnect()
    game.destroy()
    current = undefined
    boxes.classList.remove('active')
    boxes.setAttribute('aria-pressed', 'false')
    boxes.onclick = element('heal').onclick = element('spawn').onclick = null
    element('pause').onclick = element('resume').onclick = null
    status.textContent = '종료'
    end = () => {}
  }
}
element('start').onclick = start
element('end').onclick = () => end()
start()
