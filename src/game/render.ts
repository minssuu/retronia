import type { AvatarLoadout, AvatarSlot } from '../shared/game-interface'
import { body, type Box } from './cube'
import type { World } from './world'
import { cubePose, logPose, lucidPose } from './animation'
import { layers, Sprites } from './sprites'
import { Background } from './background'

export { layers }

// 임시 레이어 표시용 띠. 모든 좌표는 발 중앙 기준.
const bands: Record<AvatarSlot, [number, number, string]> = {
  eyes: [17, 3, '#122334'], bottom: [46, 17, '#564293'], top: [28, 18, '#977efa'],
  onepiece: [28, 35, '#977efa'], shoes: [64, 8, '#204477'], hair: [4, 9, '#ddd'],
  headAccessory: [0, 4, '#ffe081'], handProp: [40, 4, '#fff'],
}

export function renderer(ctx: CanvasRenderingContext2D, world: World, avatar: AvatarLoadout, base: string) {
  const { lucid, companionFollow, view } = world.data
  const parts = layers(avatar)
  const canvas = ctx.canvas
  const sprites = new Sprites(base, avatar, draw)
  const background = new Background(base, world.stage?.data.background, draw)
  function draw() {
    const scale = Math.max(1, Math.floor(canvas.height / view.internalHeight))
    const width = Math.ceil(canvas.width / scale)
    const top = Math.round((canvas.height - scale * view.internalHeight) / 2)
    if (canvas.width > 1) world.viewWidth = width
    const camera = world.camera.left
    const cameraY = world.camera.top
    ctx.imageSmoothingEnabled = false
    ctx.setTransform(scale, 0, 0, scale, 0, top)
    const screenTop = -Math.ceil(top / scale)
    const screenBottom = screenTop + Math.ceil(canvas.height / scale) + 1
    const bgDrawn = background.draw(ctx, camera, width, view.groundY, screenTop, screenBottom, world.map?.scale, cameraY)
    if (!bgDrawn) {
      ctx.fillStyle = '#14243a'
      ctx.fillRect(0, screenTop, width, screenBottom - screenTop)
      if (world.map) {
        for (const p of world.map.platforms) {
          ctx.fillStyle = p.solid ? '#415770' : '#65839e'
          ctx.fillRect(Math.round(p.x1) - camera, Math.round(p.y) - cameraY, Math.round(p.x2 - p.x1), p.solid ? 12 : 4)
        }
        for (const c of world.map.climbs) {
          ctx.fillStyle = c.kind === 'ladder' ? '#c8a96e' : '#a6c496'
          ctx.fillRect(Math.round(c.x) - camera - 3, Math.round(c.top) - cameraY, 6, Math.round(c.bottom - c.top))
        }
      } else {
        ctx.fillStyle = '#415770'
        ctx.fillRect(0, view.groundY, width, canvas.height)
        ctx.fillStyle = '#85a6af'
        for (let x = Math.floor(camera / 32) * 32; x < camera + width; x += 32) {
          ctx.fillRect(x - camera, view.groundY, 28, 3)
        }
      }
    }
    if (world.debugBoxes && world.map) {
      for (const p of world.map.platforms) {
        ctx.fillStyle = p.solid ? '#3df2ff88' : '#8cffa888'
        ctx.fillRect(Math.round(p.x1) - camera, Math.round(p.y) - cameraY, Math.round(p.x2 - p.x1), 2)
      }
      for (const c of world.map.climbs) {
        ctx.fillStyle = c.kind === 'ladder' ? '#ffd16688' : '#ff99cc88'
        ctx.fillRect(Math.round(c.x) - camera - 2, Math.round(c.top) - cameraY, 4, Math.round(c.bottom - c.top))
      }
    }
    ctx.imageSmoothingEnabled = false
    const { time, companion } = world
    function box(b: Box, color: string) {
      ctx.fillStyle = color
      ctx.fillRect(Math.round(b.x) - camera, Math.round(b.y) - cameraY, b.width, b.height)
    }
    for (const enemy of world.enemies) {
      const b = enemy.box
      const warning = enemy.phase === 'telegraph'
      const dying = enemy.phase === 'death'
      const jitter = warning || dying ? Math.round(Math.sin(time / 12) * 3) : 0
      const facing = enemy.phase === 'chase' ? Math.sign(world.x - enemy.x) : enemy.facing
      if (!sprites.draw(ctx, 'glitch_cube', cubePose(enemy, time), enemy, facing, camera, cameraY)
        && (!dying || Math.floor(time / 50) % 2 === 0)) {
        box({ ...b, x: b.x + jitter }, warning ? '#ffbb66' : enemy.phase === 'stun' ? '#fff' : '#f05078')
      }
      box({ ...b, y: b.y - 6, width: Math.round(b.width * enemy.hp / enemy.spec.hp), height: 3 }, '#8cffa8')
      if (world.debugBoxes && !dying) box(b, '#ff222277')
    }
    if (companion.shot) box(companion.shot, '#faf6ad')
    const area = companion.area(world)
    if (area && world.debugBoxes) {
      if ('radius' in area) {
        ctx.fillStyle = '#ffee6644'
        ctx.beginPath()
        ctx.arc(Math.round(area.x) - camera, Math.round(area.y) - cameraY, area.radius, 0, Math.PI * 2)
        ctx.fill()
      } else box(area, '#ffee6644')
    }
    const logDrawn = world.active === 'log' && sprites.draw(ctx, 'log', logPose(world), world.log, world.facing, camera, cameraY)
    if (world.active && !logDrawn) {
      if (companion.phase === 'deploy') {
        ctx.fillStyle = '#f2c14e60'
        for (const offset of [8, 16]) ctx.fillRect(Math.round(world.log.x) - camera - world.facing * offset - companionFollow.hitbox.width / 2,
          Math.round(world.log.y) - cameraY - companionFollow.displayHeight, companionFollow.hitbox.width, companionFollow.displayHeight)
      }
      ctx.fillStyle = '#f2c14e'
      ctx.fillRect(Math.round(world.log.x - companionFollow.hitbox.width / 2) - camera,
        Math.round(world.log.y) - cameraY - companionFollow.displayHeight,
        companionFollow.hitbox.width, companionFollow.displayHeight)
    }
    if (world.debugBoxes) {
      if (world.active) box(body(world.log, companionFollow.hitbox), '#11113377')
      box(world.box, '#fff8')
    }
    if (time < world.immuneUntil && time >= world.stunUntil && Math.floor(time / 80) % 2) return
    if (sprites.draw(ctx, 'lucid', lucidPose(world), world, world.facing, camera, cameraY)) return
    const w = lucid.hitbox.width
    const h = lucid.displayHeight
    ctx.translate(Math.round(world.x) - camera, Math.round(world.y) - cameraY)
    ctx.fillStyle = time < world.lockUntil || time < world.dashUntil ? '#ffffff' : '#3df2ff'
    ctx.fillRect(-Math.floor(w / 2), -h, w, h)
    if (world.debugBoxes) {
      ctx.fillStyle = '#143c6c88'
      ctx.fillRect(-w / 2, -lucid.hitbox.height, w, lucid.hitbox.height)
    }
    for (const slot of parts) {
      const [offset, height, color] = bands[slot]
      ctx.fillStyle = color
      ctx.fillRect(-Math.floor(w / 2), -h + Math.round(offset * h / 72), w, Math.round(height * h / 72))
    }
  }
  return {
    draw,
    destroy: () => { sprites.destroy(); background.destroy() },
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
