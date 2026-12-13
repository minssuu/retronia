type Entry = { file: string; width: number; height: number; groundLine: number; topColor?: string; bottomColor?: string }
type Loaded = { entry: Entry; image: ImageBitmap }

/**
 * 스테이지 배경 그림. 그림의 groundLine 을 바닥선에 맞춰 늘리고, 카메라와 같은 속도로
 * 가로로 이어 붙인다. 이음매가 보이지 않게 한 장 건너 좌우를 뒤집는다.
 * 그림이 없거나 불러오지 못하면 false 를 돌려주고 기존 도형 배경을 쓴다.
 */
export class Background {
  private loaded: Loaded | null = null
  private readonly controller = new AbortController()

  constructor(base: string, id: string | undefined, refresh: () => void) {
    if (!base || !id) return
    const root = base.replace(/\/?$/, '/') + 'backgrounds/'
    const { signal } = this.controller
    void (async () => {
      try {
        const index: Record<string, Entry> = await (await fetch(root + 'backgrounds.json', { signal })).json()
        const entry = index[id]
        if (!entry || !(entry.groundLine > 0)) return
        const response = await fetch(root + encodeURIComponent(entry.file), { signal })
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const image = await createImageBitmap(await response.blob())
        if (signal.aborted) { image.close(); return }
        this.loaded = { entry, image }
        refresh()
      } catch (error) {
        if (!signal.aborted) console.debug('배경 생략', id, error)
      }
    })()
  }

  /** top: 화면 위끝(내부 좌표, 0 이하), bottom: 화면 아래끝. mapScale 지정 시 맵 비율과 세로 카메라를 따른다. */
  draw(ctx: CanvasRenderingContext2D, camera: number, width: number, groundY: number, top: number, bottom: number,
    mapScale?: number, cameraY = 0) {
    const bg = this.loaded
    if (!bg) return false
    const { image, entry } = bg
    const scale = mapScale ?? (groundY / entry.groundLine)
    const tile = image.width * scale
    const height = image.height * scale
    const y = mapScale !== undefined ? -cameraY : 0
    // 그림 아래가 모자라면 바닥색, 화면 위 여백은 하늘색으로 채운다.
    ctx.fillStyle = entry.bottomColor ?? '#14243a'
    ctx.fillRect(0, Math.floor(y + height) - 1, width, bottom - (y + height) + 2)
    ctx.fillStyle = entry.topColor ?? '#14243a'
    ctx.fillRect(0, top, width, y - top)
    ctx.save()
    ctx.imageSmoothingEnabled = true
    const first = Math.floor(camera / tile)
    for (let i = first; i * tile < camera + width; i++) {
      const x = Math.round(i * tile - camera)
      const w = Math.ceil(tile) + 1
      if (Math.abs(i % 2) === 0) {
        ctx.drawImage(image, x, y, w, height)
      } else {
        ctx.save()
        ctx.translate(x + w, y)
        ctx.scale(-1, 1)
        ctx.drawImage(image, 0, 0, w, height)
        ctx.restore()
      }
    }
    ctx.restore()
    return true
  }

  destroy() {
    this.controller.abort()
    this.loaded?.image.close()
    this.loaded = null
  }
}
