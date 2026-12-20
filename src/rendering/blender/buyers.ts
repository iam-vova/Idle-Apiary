/**
 * Покупатели и гости праздника на карте: приходят по дорожкам, ждут заказ, уносят посылку, танцуют на фестивале.
 * Только картинка — на игру не влияют. Нарисованы на Spine, как пасечник: скин — экранное направление.
 */
import {
  blocked,
  segmentClear,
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
  /** Экранные направления, в которые снят клип: у радости и танца — только лицом к камере. */
  dirs: string[]
}
export interface BuyerSkin {
  name: string
  /** Естественная скорость шага клипа walk, м/с, до умножения на масштаб фигуры. */
  walk_speed: number
  animations: Record<BuyerAnim, BuyerClip>
}
export interface BuyerPose {
  point: Ground
  anim: BuyerAnim
  frame: number
  /** Номер направления среди снятых у клипа (clip.dirs). */
  row: number
  /** Секунды от начала клипа. */
  time: number
}
/** Описание персонажа на Spine (manifest.json экспорта): скины-направления, шаг за цикл, клипы «<клип>-<направление>». */
export interface BuyerSpine {
  skins: string[]
  fps: number
  strideMeters?: number
  animations: Record<string, { duration: number; loop: boolean }>
}
const BUYER_ANIMS: BuyerAnim[] = ['walk', 'carry', 'idle', 'greet', 'take', 'cheer', 'dance']
/** Покупатель из Spine-манифеста; scale — во сколько раз фигура крупнее (шаг в манифесте уже на карте). */
export function buyerSkin(name: string, spine: BuyerSpine, scale: number): BuyerSkin {
  const clip = (anim: BuyerAnim): BuyerClip => {
    const dirs = spine.skins.filter((d) => spine.animations[`${anim}-${d}`])
    const first = spine.animations[`${anim}-${dirs[0]}`]
    if (!first) throw new Error(`У покупателя ${name} нет клипа ${anim}`)
    return { frames: Math.round(first.duration * spine.fps), fps: spine.fps, loop: first.loop, dirs }
  }
  return {
    name,
    walk_speed: (spine.strideMeters ?? 0.7) / scale,
    animations: Object.fromEntries(BUYER_ANIMS.map((a) => [a, clip(a)])) as Record<BuyerAnim, BuyerClip>,
  }
}

export const BUYER_RULES = {
  walkSpeed: 0.9,
  carrySpeed: 0.8,
  /** Сколько постоять у лавки, прежде чем взять посылку, и сколько ждать пасечника, если он задержался, с. */
  settle: 1,
  handTimeout: 25,
  /** Во сколько раз быстрее исходника играет «взять посылку» и на какой доле клипа посылка уже в руках (событие handOff — 1 с из 3). */
  takeSpeed: 2,
  handOff: 0.34,
  /** Сдвиг вправо по ходу, м: встречные идут по разным сторонам дорожки и не проходят друг сквозь друга. */
  lane: 0.3,
  /** Пределы скорости, когда покупатель подстраивается под время прихода из игры, м/с. */
  pace: [0.5, 2.4] as [number, number],
  /** Сколько гости танцуют на празднике, с. */
  party: [28, 40] as [number, number],
}

const dist = (a: Ground, b: Ground) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Промежуточные точки пути — правее по ходу на BUYER_RULES.lane, если смещённый путь ничего не задевает.
 * Конец пути — как есть.
 */
export function keepRight(from: Ground, way: Ground[], obstacles: readonly Obstacle[] = []): Ground[] {
  const out: Ground[] = []
  way.forEach((p, i) => {
    if (i === way.length - 1) return out.push(p)
    const a = i === 0 ? from : way[i - 1]!,
      b = way[i + 1]!,
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy)
    if (d < 1e-6) return out.push(p)
    // правая сторона по ходу на земле: поворот направления на −90°
    const q = { x: p.x + (dy / d) * BUYER_RULES.lane, y: p.y - (dx / d) * BUYER_RULES.lane }
    const before = i === 0 ? from : out[i - 1]!
    const ok = !blocked(q, obstacles) && segmentClear(before, q, obstacles) && segmentClear(q, b, obstacles)
    out.push(ok ? q : p)
  })
  return out
}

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
  /** Откуда приходит и куда уходит: край карты на дорожке. Функция — точка ухода считается заново, когда пора уходить. */
  exit: Ground | (() => Ground)
  /** Где встать и куда смотреть. */
  spot: KeeperSpot
  /** Покупатель ждёт посылку; гость — танцует. */
  /** Гость появляется сразу на месте (праздник начался), покупатель приходит с края карты. */
  kind: 'buyer' | 'guest'
  /** Во сколько раз фигура крупнее — от этого зависит естественная скорость шага. */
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
  const exit = () => (typeof o.exit === 'function' ? o.exit() : o.exit)
  let point = o.kind === 'guest' ? { ...o.spot.at } : { ...exit() },
    path: Ground[] = [],
    step: Step = 'come',
    anim: BuyerAnim = 'walk',
    animTime = 0,
    direction = 2,
    waited = 0,
    /** Машет в ответ на нажатие игрока (пока ждёт у лавки). */
    waving = false,
    paid = false,
    handed = false,
    /** Сколько секунд до прихода по часам игры; null — идёт своим шагом. */
    eta: number | null = null,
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
    const obstacles = o.obstacles?.() ?? []
    const way = detour(point, route(o.graph, point, target), obstacles) ?? [target]
    path = keepRight(point, way, obstacles)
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
    go(exit())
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
        // в игре покупатель приходит к сроку — на карте он подстраивает шаг, чтобы прийти тогда же
        let speed = BUYER_RULES.walkSpeed
        if (eta !== null) {
          const left = path.reduce((sum, p, i) => sum + dist(i ? path[i - 1]! : point, p), 0)
          const [slow, fast] = BUYER_RULES.pace
          speed = Math.min(fast, Math.max(slow, left / Math.max(0.2, eta)))
          eta = Math.max(0, eta - dt)
        }
        play('walk')
        animTime += dt * stride(speed)
        if (walk(dt, speed)) {
          // пришёл: машет пасечнику (тому, кто отдаёт посылку)
          step = 'greet'
          face(o.spot.face)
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
      // посылку берёт быстрее, чем в исходной анимации: долгое «взять» тормозит передачу
      animTime += dt * (anim === 'take' ? BUYER_RULES.takeSpeed : 1)
      if (step === 'greet') {
        if (!ended()) return
        step = 'wait'
        face(o.spot.face)
        play('idle')
        return
      }
      if (step === 'wait') {
        waited += dt
        if (waving && ended()) waving = false
        if (!waving) play('idle')
        if (paid && waited >= BUYER_RULES.settle && (handed || waited >= BUYER_RULES.handTimeout)) {
          waving = false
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
        time: c.loop ? Math.max(0, animTime) % (c.frames / c.fps) : Math.min(Math.max(0, animTime), c.frames / c.fps),
      }
    },
    /** Через сколько секунд покупатель приходит по часам игры. */
    arriveIn(seconds: number) {
      eta = seconds
    },
    /** Посылка уже у покупателя (середина «взять» пройдена): пасечник может опустить руки. */
    get took() {
      if (!paid) return false
      if (step === 'take') return animTime * clip().fps >= clip().frames * BUYER_RULES.handOff
      return step === 'leave' || step === 'gone'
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
    /** Игрок нажал на покупателя: стоит и ждёт — машет в ответ. false — идёт или занят посылкой. */
    poke() {
      if (step !== 'wait' || waving) return false
      waving = true
      face(o.spot.face)
      play('greet')
      return true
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
