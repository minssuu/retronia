export interface Platform {
  x1: number
  x2: number
  y: number
  solid: boolean
}

export interface Climb {
  kind: 'ladder' | 'rope'
  x: number
  top: number
  bottom: number
}

interface RawMap {
  background: string
  scale: number
  sourceWidth: number
  sourceHeight: number
  spawn: { x: number; y: number }
  platforms: { x1: number; x2: number; y: number; solid?: boolean }[]
  climbs: { kind: 'ladder' | 'rope'; x: number; top: number; bottom: number }[]
}

const rawMaps = Object.fromEntries(
  Object.entries(import.meta.glob<RawMap>('../../data/maps/*.json', { eager: true, import: 'default' }))
    .map(([path, map]) => [path.replace(/^.*\/([^/]+)\.json$/, '$1'), map]),
)

const EPS = 0.01

export class StageMap {
  readonly scale: number
  readonly tileWidth: number
  readonly width: number
  readonly height: number
  readonly spawn: { x: number; y: number }
  readonly platforms: Platform[]
  readonly climbs: Climb[]

  constructor(raw: RawMap, tiles = 1, minLength = 0) {
    this.scale = raw.scale
    this.tileWidth = raw.sourceWidth * raw.scale
    const rawTotalWidth = this.tileWidth * tiles
    this.width = Math.max(Math.round(rawTotalWidth), minLength)
    this.height = raw.sourceHeight * raw.scale
    this.spawn = { x: raw.spawn.x * raw.scale, y: raw.spawn.y * raw.scale }

    const platforms: Platform[] = []
    const climbs: Climb[] = []
    for (let t = 0; t < tiles; t++) {
      const flip = t % 2 === 1
      const offset = t * raw.sourceWidth
      for (const p of raw.platforms) {
        const sx1 = flip ? raw.sourceWidth - p.x2 : p.x1
        const sx2 = flip ? raw.sourceWidth - p.x1 : p.x2
        const x1 = (offset + sx1) * raw.scale
        let x2 = (offset + sx2) * raw.scale
        if (t === tiles - 1 && x2 >= rawTotalWidth - EPS) x2 = Math.max(x2, this.width)
        platforms.push({ x1, x2, y: p.y * raw.scale, solid: !!p.solid })
      }
      for (const c of raw.climbs) {
        const sx = flip ? raw.sourceWidth - c.x : c.x
        climbs.push({
          kind: c.kind,
          x: (offset + sx) * raw.scale,
          top: c.top * raw.scale,
          bottom: c.bottom * raw.scale,
        })
      }
    }

    // 타일 이음매에서 같은 높이·속성으로 맞닿은 발판은 하나로 이어 붙인다.
    platforms.sort((a, b) => a.y - b.y || Number(a.solid) - Number(b.solid) || a.x1 - b.x1)
    const merged: Platform[] = []
    for (const p of platforms) {
      const prev = merged.at(-1)
      if (prev && Math.abs(prev.y - p.y) < EPS && prev.solid === p.solid && prev.x2 >= p.x1 - EPS) {
        prev.x2 = Math.max(prev.x2, p.x2)
      } else {
        merged.push({ ...p })
      }
    }
    this.platforms = merged
    this.climbs = climbs
  }

  platformFor(x: number, y?: number): Platform | undefined {
    const covering = this.platforms.filter(p => x >= p.x1 - 1 && x <= p.x2 + 1)
    if (!covering.length) return undefined
    if (y !== undefined) {
      let best = covering[0]!
      for (const p of covering) {
        if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p
      }
      return best
    }
    const solids = covering.filter(p => p.solid)
    const pool = solids.length ? solids : covering
    return pool.reduce((low, p) => (p.y > low.y ? p : low), pool[0]!)
  }

  landing(x: number, prevY: number, nextY: number, ignore?: Platform | null): Platform | undefined {
    let best: Platform | undefined
    for (const p of this.platforms) {
      if (p === ignore) continue
      if (x < p.x1 || x > p.x2) continue
      if (prevY <= p.y + EPS && nextY >= p.y - EPS) {
        if (!best || p.y < best.y) best = p
      }
    }
    return best
  }

  topPlatformFor(c: Climb): Platform | undefined {
    let exact: Platform | undefined
    let near: Platform | undefined
    let nearDist = Infinity
    for (const p of this.platforms) {
      if (Math.abs(p.y - c.top) > 6) continue
      if (c.x >= p.x1 && c.x <= p.x2) {
        if (!exact || Math.abs(p.y - c.top) < Math.abs(exact.y - c.top)) exact = p
      } else {
        const dist = c.x < p.x1 ? p.x1 - c.x : c.x - p.x2
        if (dist <= 24 && dist < nearDist) {
          nearDist = dist
          near = p
        }
      }
    }
    return exact ?? near
  }

  bottomPlatformFor(c: Climb): Platform | undefined {
    let best: Platform | undefined
    for (const p of this.platforms) {
      if (c.x < p.x1 || c.x > p.x2) continue
      if (Math.abs(p.y - c.bottom) <= 6) {
        if (!best || Math.abs(p.y - c.bottom) < Math.abs(best.y - c.bottom)) best = p
      }
    }
    return best
  }

  climbUpAt(x: number, y: number): Climb | undefined {
    let best: Climb | undefined
    for (const c of this.climbs) {
      if (Math.abs(x - c.x) > 10) continue
      if (y > c.top + 1 && y <= c.bottom + 2) {
        if (!best || Math.abs(x - c.x) < Math.abs(x - best.x)) best = c
      }
    }
    return best
  }

  climbDownAt(x: number, y: number): Climb | undefined {
    let best: Climb | undefined
    for (const c of this.climbs) {
      if (Math.abs(x - c.x) > 10) continue
      if (Math.abs(y - c.top) <= 6) {
        if (!best || Math.abs(x - c.x) < Math.abs(x - best.x)) best = c
      }
    }
    return best
  }
}

export function loadMap(id: string | undefined, tiles = 1, minLength = 0): StageMap | undefined {
  if (!id) return undefined
  const raw = rawMaps[id]
  return raw ? new StageMap(raw, tiles, minLength) : undefined
}
