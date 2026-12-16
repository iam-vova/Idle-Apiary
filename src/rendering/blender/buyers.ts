/**
 * Покупатели и гости праздника на карте: приходят по дорожкам, ждут заказ, уносят посылку, танцуют на фестивале.
 * Только картинка — на игру не влияют. Атласы — как у пасечника: ряд на экранное направление.
 */
import {
  detour,
  route,
  screenDirection,
  type Ground,
  type KeeperClip,
  type KeeperSpot,
  type Obstacle,
  type PathGraph,
} from './keeper'

export type BuyerAnim = 'walk' | 'carry' | 'idle' | 'greet' | 'take' | 'cheer' | 'dance'
export interface BuyerClip extends KeeperClip {
  /** Экранные направления в рядах атласа: у танцев и приветствия — только лицом к камере. */
  dirs: string[]
}
export interface BuyerSkin {
  name: string
  frame: [number, number]
  pivot: [number, number]
  /** Естественная скорость шага клипа walk, м/с. */
  walk_speed: number
  animations: Record<BuyerAnim, BuyerClip>
}
export interface BuyerManifest {
  pixels_per_meter: number
  /** Все восемь направлений по порядку: 0 — вправо (E), 2 — к камере (S)… */
  rows: string[]
  buyers: BuyerSkin[]
}
export interface BuyerPose {
  point: Ground
  anim: BuyerAnim
  frame: number
  /** Ряд в атласе этой анимации. */
  row: number
}

export const BUYER_RULES = {
  walkSpeed: 0.9,
  carrySpeed: 0.8,
  /** Сколько постоять у лавки, прежде чем взять посылку, и сколько ждать пасечника, если он задержался, с. */
  settle: 1,
  handTimeout: 8,
  /** Сколько гости танцуют на празднике, с. */
  party: [28, 40] as [number, number],
}

const dist = (a: Ground, b: Ground) => Math.hypot(a.x - b.x, a.y - b.y)

/** Ряд атласа для направления: если клип снят не во все стороны — ближайшее из снятых (к камере — S). */
export function clipRow(rows: readonly string[], clip: BuyerClip, direction: number) {
  const exact = clip.dirs.indexOf(rows[direction] ?? '')
  if (exact >= 0) return exact
  let best = 0,
    bestTurn = Infinity
  clip.dirs.forEach((name, i) => {
    const d = rows.indexOf(name),
      turn = Math.min((d - direction + 8) % 8, (direction - d + 8) % 8)
    if (turn < bestTurn) {
      best = i
      bestTurn = turn
    }
  })
  return best
}

type Step = 'come' | 'greet' | 'wait' | 'take' | 'leave' | 'cheer' | 'dance' | 'gone'
export interface VisitorOptions {
  graph: PathGraph
  skin: BuyerSkin
  rows: readonly string[]
  /** Откуда приходит и куда уходит: край карты на дорожке. */
  exit: Ground
  /** Где встать и куда смотреть. */
  spot: KeeperSpot
  /** Покупатель ждёт посылку; гость — танцует. */
  /** Гость появляется сразу на месте (праздник начался), покупатель приходит с края карты. */
  kind: 'buyer' | 'guest'
  /** Во сколько раз фигура крупнее атласа — от этого зависит естественная скорость шага. */
  scale?: number
  obstacles?: () => Obstacle[]
  random?: () => number
}

/**
 * Посетитель: покупатель приходит к лавке, машет, ждёт, берёт посылку и уносит её;
 * гость праздника радуется, танцует и уходит. Время — секунды сцены.
 */
export function createVisitor(o: VisitorOptions) {
  const rnd = o.random ?? Math.random,
    scale = o.scale ?? 1
  let point = o.kind === 'guest' ? { ...o.spot.at } : { ...o.exit },
    path: Ground[] = [],
    step: Step = 'come',
    anim: BuyerAnim = 'walk',
    animTime = 0,
    direction = 2,
    waited = 0,
    paid = false,
    handed = false,
    party = BUYER_RULES.party[0] + (BUYER_RULES.party[1] - BUYER_RULES.party[0]) * rnd()
  const play = (next: BuyerAnim) => {
    if (next !== anim) animTime = 0
    anim = next
  }
  const clip = () => o.skin.animations[anim]
  const ended = () => animTime >= clip().frames / clip().fps
  const stride = (speed: number) => speed / (o.skin.walk_speed * scale)
  const face = (target: Ground) => {
    if (dist(point, target) > 1e-3) direction = screenDirection(target.x - point.x, target.y - point.y)
  }
  const go = (target: Ground) => {
    path = detour(point, route(o.graph, point, target), o.obstacles?.() ?? []) ?? [target]
  }
  function walk(dt: number, speed: number) {
    let left = dt * speed
    while (left > 0 && path.length) {
      const target = path[0]!,
        d = dist(point, target)
      face(target)
      if (d <= left) {
        point = { ...target }
        path.shift()
        left -= d
      } else {
        point = { x: point.x + ((target.x - point.x) * left) / d, y: point.y + ((target.y - point.y) * left) / d }
        left = 0
      }
    }
    return path.length === 0
  }
  function leave() {
    step = 'leave'
    go(o.exit)
  }
  if (o.kind === 'buyer') go(o.spot.at)
  else {
    step = 'cheer'
    direction = 2
    play('cheer')
    // гости не начинают хором: кто-то вступает чуть позже
    animTime = -rnd() * 0.8
  }
  return {
    update(dt: number) {
      if (step === 'come') {
        play('walk')
        animTime += dt * stride(BUYER_RULES.walkSpeed)
        if (walk(dt, BUYER_RULES.walkSpeed)) {
          // пришёл: машет в камеру, потом поворачивается к лавке
          step = 'greet'
          direction = 2
          play('greet')
        }
        return
      }
      if (step === 'leave') {
        const speed = paid ? BUYER_RULES.carrySpeed : BUYER_RULES.walkSpeed
        play(paid ? 'carry' : 'walk')
        animTime += dt * stride(speed)
        if (walk(dt, speed)) step = 'gone'
        return
      }
      animTime += dt
      if (step === 'greet') {
        if (!ended()) return
        step = 'wait'
        face(o.spot.face)
        play('idle')
        return
      }
      if (step === 'wait') {
        waited += dt
        play('idle')
        if (paid && waited >= BUYER_RULES.settle && (handed || waited >= BUYER_RULES.handTimeout)) {
          step = 'take'
          face(o.spot.face)
          play('take')
        }
        return
      }
      if (step === 'take') {
        if (ended()) leave()
        return
      }
      if (step === 'cheer') {
        if (animTime >= 0 && ended()) {
          step = 'dance'
          play('dance')
        }
        return
      }
      if (step === 'dance') {
        party -= dt
        if (party <= 0) leave()
      }
    },
    pose(): BuyerPose {
      const c = clip(),
        f = Math.floor(Math.max(0, animTime) * c.fps)
      return {
        point,
        anim,
        row: clipRow(o.rows, c, direction),
        frame: c.loop ? f % c.frames : Math.min(f, c.frames - 1),
      }
    },
    /** Заказ оплачен: посылку можно забирать. */
    pay() {
      paid = true
    },
    /** Пасечник поднёс посылку. */
    hand() {
      handed = true
    },
    /** Заказ отменили: уходит без посылки. */
    cancel() {
      if (paid || step === 'leave' || step === 'gone') return
      leave()
    },
    /** Стоит у лавки и ждёт (пора нести посылку). */
    get waiting() {
      return step === 'wait'
    },
    get paid() {
      return paid
    },
    get done() {
      return step === 'gone'
    },
    get skin() {
      return o.skin.name
    },
  }
}
export type Visitor = ReturnType<typeof createVisitor>

/** Край карты для покупателей: конец дорожки, дальний от дома. */
export function farthestEnd(graph: PathGraph, from: Ground): Ground {
  const degree = graph.nodes.map(() => 0)
  for (const [a, b] of graph.edges) {
    degree[a]!++
    degree[b]!++
  }
  const ends = graph.nodes.filter((_, i) => degree[i] === 1)
  return (ends.length ? ends : graph.nodes).reduce((best, n) => (dist(n, from) > dist(best, from) ? n : best), from)
}

const manifests = import.meta.glob<unknown>('../../assets/blender/buyers/manifest.json', {
  eager: true,
  import: 'default',
})
const images = import.meta.glob<string>('../../assets/blender/buyers/*.webp', {
  query: '?url',
  import: 'default',
})
/** Атласы покупателей; null — комплект не установлен, пасека обходится без них. Картинки грузятся по требованию. */
export function availableBuyerPack() {
  const meta = Object.values(manifests)[0] as BuyerManifest | undefined
  if (!meta?.buyers.length) return null
  const url = (name: string) => {
    const load = images[`../../assets/blender/buyers/${name}`]
    if (!load) throw new Error(`Не найден атлас покупателя: ${name}`)
    return load()
  }
  return { meta, url }
}
