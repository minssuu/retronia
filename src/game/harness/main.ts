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
  const game = mount(stage, {
    stageId: 'module_a', companions: ['log'], data: { testValues }, assetBaseUrl: '',
    avatar: { eyes: null, hair: null, top: null, bottom: null, shoes: null,
      onepiece: null, headAccessory: null, handProp: null },
  }, (world, time) => {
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
    status.textContent = 'FPS ' + fps + '  루시드 ' + pos(world) + '  로그 ' + pos(world.log)
      + '\n축 ' + world.axis.x.toFixed(2) + ',' + world.axis.y.toFixed(2)
      + '  ' + [...world.held].join(' ')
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
    element('pause').onclick = element('resume').onclick = null
    status.textContent = '종료'
    end = () => {}
  }
}
element('start').onclick = start
element('end').onclick = () => end()
start()
