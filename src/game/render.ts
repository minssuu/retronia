import type { AvatarLoadout, AvatarSlot } from '../shared/game-interface'
import type { World } from './world'

export function layers(avatar: AvatarLoadout) {
  const order: AvatarSlot[] = ['eyes']
  if (avatar.onepiece !== null) order.push('onepiece')
  else order.push('bottom', 'top')
  order.push('shoes', 'hair', 'headAccessory', 'handProp')
  return order.filter(slot => avatar[slot] !== null)
}

// 임시 레이어 표시용 띠. 모든 좌표는 발 중앙 기준.
const bands: Record<AvatarSlot, [number, number, string]> = {
  eyes: [17, 3, '#122334'], bottom: [46, 17, '#564293'], top: [28, 18, '#977efa'],
  onepiece: [28, 35, '#977efa'], shoes: [64, 8, '#204477'], hair: [4, 9, '#ddd'],
  headAccessory: [0, 4, '#ffe081'], handProp: [40, 4, '#fff'],
}

export function renderer(ctx: CanvasRenderingContext2D, world: World, avatar: AvatarLoadout, showLog: boolean) {
  const { lucid, companionFollow, view } = world.data
  const parts = layers(avatar)
  const canvas = ctx.canvas
  function draw() {
    const scale = Math.max(1, Math.floor(canvas.height / view.internalHeight))
    const width = Math.ceil(canvas.width / scale)
    const top = Math.round((canvas.height - scale * view.internalHeight) / 2)
    // TBD(Claude) 진행 방향별 카메라 선행 방식과 도형 폭은 임시.
    const camera = Math.round(world.x - width / 2 + view.cameraLeadX)
    ctx.imageSmoothingEnabled = false
    ctx.setTransform(scale, 0, 0, scale, 0, top)
    ctx.fillStyle = '#14243a'
    ctx.fillRect(0, -Math.ceil(top / scale), width, Math.ceil(canvas.height / scale) + 1)
    ctx.fillStyle = '#415770'
    ctx.fillRect(0, view.groundY, width, canvas.height)
    ctx.fillStyle = '#85a6af'
    for (let x = Math.floor(camera / 32) * 32; x < camera + width; x += 32) {
      ctx.fillRect(x - camera, view.groundY, 28, 3)
    }
    if (showLog) {
      ctx.fillStyle = '#f2c14e'
      ctx.fillRect(Math.round(world.log.x - companionFollow.hitbox.width / 2) - camera,
        Math.round(world.log.y) - companionFollow.displayHeight,
        companionFollow.hitbox.width, companionFollow.displayHeight)
    }
    const w = lucid.hitbox.width
    const h = lucid.displayHeight
    ctx.translate(Math.round(world.x) - camera, Math.round(world.y))
    ctx.fillStyle = '#3df2ff'
    ctx.fillRect(-Math.floor(w / 2), -h, w, h)
    for (const slot of parts) {
      const [offset, height, color] = bands[slot]
      ctx.fillStyle = color
      ctx.fillRect(-Math.floor(w / 2), -h + Math.round(offset * h / 72), w, Math.round(height * h / 72))
    }
  }
  return {
    draw,
    resize(width: number, height: number, dpr: number) {
      const ratio = Math.min(dpr || 1, 2)
      canvas.width = Math.max(1, Math.round(width * ratio))
      canvas.height = Math.max(1, Math.round(height * ratio))
      canvas.style.width = width + 'px'
      canvas.style.height = height + 'px'
      canvas.style.display = 'block'
      canvas.style.imageRendering = 'pixelated'
      draw()
    },
  }
}
