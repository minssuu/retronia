import type { ButtonId, InputCommand } from '../../shared/game-interface'

export function controls(stick: HTMLElement, buttons: HTMLElement, send: (cmd: InputCommand) => void) {
  const controller = new AbortController()
  const opts = { signal: controller.signal }
  const keys = new Map<string, ButtonId>()
  const elements = new Map<ButtonId, HTMLButtonElement>()
  const sources = new Map<string, ButtonId>()
  const arrows = new Set<string>()
  let pointer: number | undefined

  function axis(
    x = Number(arrows.has('ArrowRight')) - Number(arrows.has('ArrowLeft')),
    y = Number(arrows.has('ArrowDown')) - Number(arrows.has('ArrowUp')),
  ) {
    send({ kind: 'axis', x, y })
  }

  function button(source: string, id: ButtonId, phase: 'press' | 'release' | 'cancel') {
    if (phase === 'press') {
      if (sources.has(source)) return
      const first = ![...sources.values()].includes(id)
      sources.set(source, id)
      if (!first) return
    } else if (!sources.delete(source) || [...sources.values()].includes(id)) return
    elements.get(id)?.classList.toggle('active', phase === 'press')
    send({ kind: 'button', button: id, phase })
  }

  function bind(el: HTMLElement, id?: ButtonId) {
    const update = (e: PointerEvent) => {
      const { left, top, right, bottom, width, height } = el.getBoundingClientRect()
      const x = 2 * (e.clientX - left) / width - 1
      const y = 2 * (e.clientY - top) / height - 1
      const outside = id ? e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom
        : Math.hypot(x, y) > 1
      const down = e.type === 'pointerdown'
      const active = down || e.type === 'pointermove'
      if (down && !outside) el.setPointerCapture(e.pointerId)
      if (id) {
        const key = String(e.pointerId)
        if (down && !outside) button(key, id, 'press')
        else if (!active || outside) button(key, id, !outside && e.type === 'pointerup' ? 'release' : 'cancel')
      } else {
        if (down && pointer === undefined) pointer = e.pointerId
        if (pointer !== e.pointerId) return
        if (active && !outside) axis(x, y)
        else {
          pointer = undefined
          axis()
        }
      }
    }
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'] as const)
      el.addEventListener(type, update, opts)
  }

  bind(stick)
  const labels: Record<ButtonId, [string, string]> = {
    jump: ['Space', '점프 ␣'], dash: ['KeyD', '대시 D'], attack: ['KeyA', '공격 A'],
    skill1: ['Digit1', '광역 1'], skill2: ['Digit2', '원거리 2'], skill3: ['Digit3', '합동 3'], buff: ['KeyB', '버프 B'],
    ultimate: ['KeyU', '필살기 U'],
  }
  for (const id of Object.keys(labels) as ButtonId[]) {
    const [key, label] = labels[id]
    keys.set(key, id)
    const el = document.createElement('button')
    el.textContent = label
    el.dataset.button = id
    el.hidden = id === 'ultimate'
    elements.set(id, el)
    buttons.append(el)
    bind(el, id)
  }
  function keyboard(e: KeyboardEvent) {
    const down = e.type === 'keydown'
    const id = keys.get(e.code)
    const isArrow = e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowUp' || e.code === 'ArrowDown'
    if (!id && !isArrow) return
    e.preventDefault()
    if (e.repeat) return
    if (id) button(e.code, id, down ? 'press' : 'release')
    else {
      if (down) arrows.add(e.code)
      else arrows.delete(e.code)
      if (pointer === undefined) axis()
    }
  }
  window.addEventListener('keydown', keyboard, opts)
  window.addEventListener('keyup', keyboard, opts)
  return () => {
    controller.abort()
    buttons.replaceChildren()
  }
}
