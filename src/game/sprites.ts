import { characters } from '../../docs/05_assets/animations.json'
import type { AvatarLoadout, AvatarSlot } from '../shared/game-interface'
import type { Actor, Pose } from './animation'
import type { Point } from './cube'

export function layers(avatar: AvatarLoadout) {
  return characters.lucid.layerOrder.filter((key): key is AvatarSlot =>
    key !== 'body' && !!avatar[key as AvatarSlot] && !(avatar.onepiece && (key === 'top' || key === 'bottom')))
}

type Metadata = {
  frameWidth: number
  frameHeight: number
  frameCount: number
  pivot: Point
  layers: Record<string, { file: string }>
}
type Sheet = { meta: Metadata; images: ImageBitmap[] }

async function get(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(url + ' HTTP ' + response.status)
  return response
}

export class Sprites {
  private readonly cache = new Map<string, Sheet | null>()
  private readonly parts: string[]
  private readonly controller = new AbortController()

  constructor(private readonly base: string, avatar: AvatarLoadout, private readonly refresh: () => void) {
    this.parts = layers(avatar).map(slot => avatar[slot]!)
  }

  private async load(key: string, count: number, layered: boolean) {
    const { signal } = this.controller
    const path = this.base.replace(/\/?$/, '/') + key + '/'
    try {
      const meta: Metadata = await (await get(path + 'sheet.json', signal)).json()
      const { frameWidth, frameHeight, pivot, frameCount } = meta
      if (![frameWidth, frameHeight, pivot.x, pivot.y].every(Number.isInteger)
        || frameCount !== count || frameWidth <= 0 || frameHeight <= 0 || !meta.layers.body)
        throw new Error('시트 규격 불일치')
      const ids = layered ? ['body', ...this.parts] : ['body']
      const loaded = await Promise.all(ids.map(async id => {
        const file = meta.layers[id]?.file
        if (!file) return
        try {
          const response = await get(path + encodeURIComponent(file), signal)
          const bitmap = await createImageBitmap(await response.blob())
          if (bitmap.width === frameWidth * frameCount && bitmap.height === frameHeight) return bitmap
          bitmap.close()
          throw new Error('PNG 크기 불일치')
        } catch (error) {
          if (!signal.aborted) console.debug('시트 레이어 생략', path, id, error)
        }
      }))
      const images = loaded.filter((image): image is ImageBitmap => !!image)
      if (signal.aborted || !loaded[0]) {
        for (const image of images) image.close()
        return
      }
      this.cache.set(key, { images, meta })
      this.refresh()
    } catch (error) {
      if (!signal.aborted) console.debug('도형으로 표시', path, error)
    }
  }

  draw(ctx: CanvasRenderingContext2D, actor: Actor, pose: Pose, p: Point, facing: number, camera: number) {
    if (!this.base || this.controller.signal.aborted) return false
    const key = actor + '/' + pose.source
    if (!this.cache.has(key)) {
      // null covers pending and unavailable sheets. Retry on the next game instance.
      this.cache.set(key, null)
      void this.load(key, pose.count, actor === 'lucid')
    }
    const sheet = this.cache.get(key)
    if (!sheet) return false
    const { frameWidth: width, frameHeight: height, pivot } = sheet.meta
    ctx.save()
    ctx.translate(Math.round(p.x) - camera, Math.round(p.y))
    if (facing < 0) ctx.scale(-1, 1)
    for (const image of sheet.images) {
      ctx.drawImage(image, pose.frame * width, 0, width, height, -pivot.x, -pivot.y, width, height)
    }
    ctx.restore()
    return true
  }

  destroy() {
    this.controller.abort()
    for (const sheet of this.cache.values()) {
      for (const image of sheet?.images ?? []) image.close()
    }
    this.cache.clear()
  }
}
