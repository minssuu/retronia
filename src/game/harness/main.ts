import level11 from '../../../data/stages/stage_1_1.json'
import combat from '../../../data/combat.json'
import type { World } from '../world'
import testValues from '../../../data/test-values.json'
import { drawAvatarPortrait, mount } from '../index'
import { controls } from './controls'

const stages = Object.fromEntries(
  Object.entries(import.meta.glob<typeof level11>('../../../data/stages/stage_1_*.json', { eager: true, import: 'default' }))
    .map(([, stageData]) => [stageData.stageId, stageData]),
)
const params = new URLSearchParams(location.search)
const level = stages[params.get('stage') ?? ''] ?? level11
const customAssets = params.get('assets')
const skipDialogue = params.has('skip')

const element = (id: string) => document.getElementById(id)!
const stage = element('stage')
const status = element('status')
let end = () => {}

const sprites = document.querySelector<HTMLInputElement>('#sprites')!
sprites.onchange = () => start()
let campaign = true
const info = element('info')
const resume = element('resume')
function start() {
  end()
  element('mode').textContent = campaign ? '평지 실행' : '1-1 실행'
  element('spawn').toggleAttribute('disabled', campaign)
  element('heal').toggleAttribute('disabled', campaign)
  let dialogue: string | undefined
  let hint = ''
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
  const assetBaseUrl = customAssets ?? (sprites.checked ? new URL('./fixtures/', document.baseURI).href : '')
  const avatar = { eyes: sprites.checked ? 'eyes_black' : null, hair: sprites.checked ? 'hair_bob_black' : null,
    top: null, bottom: null, shoes: null, onepiece: sprites.checked ? 'onepiece_white' : null, headAccessory: null, handProp: null }
  void drawAvatarPortrait(document.querySelector<HTMLCanvasElement>('#face')!, avatar, assetBaseUrl)
  const game = mount(stage, {
    stageId: campaign ? level.stageId : 'module_b', companions: ['log'], debug: true,
    seenEventIds: skipDialogue ? level.triggers.map(t => t.id) : [],
    assetBaseUrl, avatar, data: { testValues, combat, stage: campaign ? level : undefined },
  }, (world, time) => {
    if (!current) {
      current = world
      ;(window as unknown as { __world?: World }).__world = world
      if (!campaign) spawn(world)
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
    const ultimate = document.querySelector<HTMLButtonElement>('[data-button=ultimate]')
    if (ultimate) ultimate.hidden = !world.ultimateReady
    if (world.stage) {
      const enemies = world.enemies.filter(e => e.hp).map(e => Math.round(e.x) + '(' + e.hp + ')')
      const locked = world.hud().lockedButtons!.join(' ')
      info.textContent = '1-1 · ' + Math.floor(world.x / level.length * 100) + '% · ' + hint
        + '\n잠금 ' + (locked || '없음') + '\n적 x(HP) ' + (enemies.join(' ') || '없음')
    }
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
  game.on('hud', hud => {
    element('gauge').textContent = 'HP ' + hud.lucid.hp + ' · SP ' + hud.sp!.value + '/' + hud.sp!.max
      + ' ' + hud.statusEffects!.map(effect => effect.id).join(' ')
  })
  game.on('hint', e => { hint = e.show ? e.text : '' })
  game.on('dialogue', e => {
    dialogue = e.requestId
    resume.textContent = '대화 계속'
    status.textContent = '대화 · ' + e.scriptId
  })
  game.on('result', result => {
    unbind()
    info.textContent = ''
    status.textContent = result.rewards
      ? '클리어 · 재화 ' + result.rewards.currency + ' · AP ' + result.rewards.ap
        + ' · 로그 호감도 +' + result.rewards.affection.log + '\n합류 ' + result.joinedCompanions.join(', ')
      : '실패 · HP 0 · ' + result.elapsedMs + 'ms · 새 시작으로 재도전'
  })
  game.on('error', e => { status.textContent = e.message })
  game.on('paused', e => {
    unbind()
    status.textContent = '정지 (' + e.reason + ') · 계속을 눌러 재개'
  })
  game.on('resumed', bind)
  element('pause').onclick = () => game.pause('user')
  resume.onclick = () => {
    if (!dialogue) return game.resume()
    const id = dialogue
    dialogue = undefined
    resume.textContent = '계속'
    status.textContent = '대화 종료 · 정지 중이면 계속을 눌러 재개'
    game.dialogueDone(id)
  }
  end = () => {
    unbind()
    observer.disconnect()
    game.destroy()
    current = undefined
    boxes.classList.remove('active')
    boxes.setAttribute('aria-pressed', 'false')
    boxes.onclick = element('heal').onclick = element('spawn').onclick = null
    element('pause').onclick = element('resume').onclick = null
    info.textContent = ''
    resume.textContent = '계속'
    element('gauge').textContent = ''
    status.textContent = '종료'
    end = () => {}
  }
}
element('mode').onclick = () => { campaign = !campaign; start() }
element('start').onclick = start
element('end').onclick = () => end()
start()
