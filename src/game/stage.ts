import type { ButtonId, HintEvent, MinimapSnapshot, StageResult } from '../shared/game-interface'
import { loadMap, type StageMap } from './map'
import type { World } from './world'

type Action =
  | { type: 'dialogue'; scriptId: string }
  | ({ type: 'hint' } & Omit<HintEvent, 'show'>)
  | { type: 'unlock'; buttons: ButtonId[] }
  | { type: 'wave'; waveId: string }
  | { type: 'clear' }

type Wave = {
  gateX: number
  enemies: { type: 'glitch_cube'; x: number; y?: number }[]
  onClear: Action[]
}

interface StageData {
  /** assets/game/backgrounds/backgrounds.json 의 키. 없거나 못 불러오면 도형 배경 */
  background?: string
  /** data/maps/<id>.json 맵 ID. 없으면 기존 평지 방식 */
  map?: string
  mapTiles?: number
  length: number
  playerStartX: number
  tutorialProtection?: { minHp: number }
  spHint?: Omit<HintEvent, 'show'>
  initialUnlocked: ButtonId[]
  triggers: { x: number; id: string; actions: Action[] }[]
  waves: Record<string, Wave>
  rewards: NonNullable<StageResult['rewards']>
  joinedCompanions: StageResult['joinedCompanions']
}

export class Stage {
  readonly data: StageData
  readonly map?: StageMap
  readonly unlocked: Set<ButtonId>
  readonly visited = new Set<string>()
  readonly hints: HintEvent[] = []
  private hint?: HintEvent
  private queue: Action[] = []
  private replay = false
  private wave?: Wave
  private readonly completed = new Set<Wave>()
  private spHintShown = false
  private next = 0
  script?: string
  cleared = false

  constructor(source: unknown, private readonly seen: readonly string[] = []) {
    this.data = source as StageData
    this.map = loadMap(this.data.map, this.data.mapTiles ?? 1, this.data.length)
    this.unlocked = new Set(this.data.initialUnlocked)
  }

  get gateX() { return this.wave?.gateX }
  get stopped() { return this.script !== undefined || this.cleared }

  constrain(x: number) {
    return Math.max(this.data.playerStartX, Math.min(x, this.data.length, this.gateX ?? Infinity))
  }

  markers(): MinimapSnapshot['markers'] {
    const markers: MinimapSnapshot['markers'] = []
    for (const trigger of this.data.triggers) {
      for (const action of trigger.actions) {
        if (action.type !== 'wave') continue
        const wave = this.data.waves[action.waveId]!
        markers.push({ kind: 'wave', x: trigger.x, cleared: this.completed.has(wave) })
        if (wave === this.wave) markers.push({ kind: 'gate', x: wave.gateX, cleared: false })
      }
    }
    markers.push({ kind: 'goal', x: this.data.length, cleared: this.cleared })
    return markers
  }

  private showHint(hint: Omit<HintEvent, 'show'>) {
    this.dismiss()
    const { hintId, target, text } = hint
    this.hint = { hintId, target, text, show: true }
    this.hints.push({ ...this.hint })
  }

  showSpHint() {
    if (!this.data.spHint || this.spHintShown) return
    this.spHintShown = true
    this.showHint(this.data.spHint)
  }

  dismiss(target?: HintEvent['target']) {
    if (this.hint && (!target || target === this.hint.target)) {
      this.hints.push({ ...this.hint, show: false })
      this.hint = undefined
    }
  }

  advance(world: World) {
    if (this.stopped) return
    if (this.wave) {
      if (world.enemies.length) return
      this.completed.add(this.wave)
      this.queue.unshift(...this.wave.onClear)
      this.wave = undefined
    }
    // A wave and its onClear actions inherit the originating trigger's replay flag.
    while (!this.stopped && !this.wave) {
      if (!this.queue.length) {
        const trigger = this.data.triggers[this.next]
        if (!trigger || world.x < trigger.x) break
        this.next++
        this.visited.add(trigger.id)
        this.replay = this.seen.includes(trigger.id)
        this.queue.push(...trigger.actions)
        continue
      }
      const action = this.queue.shift()!
      switch (action.type) {
        case 'dialogue':
          if (!this.replay) this.script = action.scriptId
          break
        case 'hint':
          if (!this.replay) this.showHint(action)
          break
        case 'unlock':
          for (const button of action.buttons) this.unlocked.add(button)
          break
        case 'wave':
          this.wave = this.data.waves[action.waveId]!
          for (const enemy of this.wave.enemies) world.spawn(enemy.x, enemy.y)
          break
        case 'clear':
          this.dismiss()
          this.cleared = true
          break
      }
    }
  }

  clearRewards(currency: number) {
    // TBD(Claude) 반복 클리어 여부는 seenEventIds로 추론하지 않는다.
    const { rewards, joinedCompanions } = this.data
    return {
      joinedCompanions: [...joinedCompanions],
      rewards: { ...rewards, currency: rewards.currency + currency,
        affection: { ...rewards.affection }, itemIds: [...rewards.itemIds] },
    }
  }
}
