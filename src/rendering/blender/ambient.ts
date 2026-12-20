import type { AmbientRigName } from '../spine/ambient'

/**
 * Жизнь окружения карты: кто где летает, плавает и дымит. Только логика — координаты в пикселях карты,
 * рисует сцена (скелеты из art-src/ambient). На телефоне существ меньше, при «уменьшении движения» — никого.
 */
type Point = { x: number; y: number }
export interface AmbientOptions {
  /** Телефон: меньше существ, без птиц-стай, стрекоз и листьев. */
  mobile: boolean
  random?: () => number
  /** Где цветут клумбы (над цветами): между ними летают бабочки. */
  flowers: () => Point[]
  chimney: Point | null
  waterfall: Point | null
  /** Точки на воде ручья. */
  stream: readonly Point[]
  /** Кроны: откуда падают листья. */
  canopy: readonly Point[]
  width: number
  height: number
}
/** Что нарисовать: скелет в точке карты (flip — отражение по X), только эти слоты или без них. */
export interface AmbientSprite {
  rig: AmbientRigName
  skin?: string
  anim: string
  time: number
  x: number
  y: number
  flip?: boolean
  alpha?: number
  only?: string
  skip?: string
}
export interface CloudShadow {
  index: number
  x: number
  y: number
}

const BUTTERFLY_SKINS = ['White', 'Yellow', 'Lilac'],
  BIRD_SKINS = ['Sparrow', 'Swallow'],
  FISH_SKINS = ['Carp', 'Trout'],
  DRAGONFLY_SKINS = ['Blue', 'Green'],
  LEAF_SKINS = ['Green', 'Yellow', 'Orange']
/** Сколько чего: на телефоне — заметно меньше. */
const BUDGET = {
  desktop: {
    butterflies: 4,
    glints: 6,
    dragonflies: 2,
    clouds: 3,
    flock: [3, 5],
    flockEvery: [22, 40],
    fishEvery: [6, 15],
    leafEvery: [4, 9],
  },
  mobile: {
    butterflies: 2,
    glints: 3,
    dragonflies: 0,
    clouds: 2,
    flock: [0, 0],
    flockEvery: [0, 0],
    fishEvery: [12, 24],
    leafEvery: [0, 0],
  },
} as const
/** Длительности клипов набора, с. */
const CLIP = {
  flap: 0.5,
  glide: 1,
  fly: 0.35,
  rest: 2,
  smoke: 3,
  jump: 1.2,
  glints: 1.6,
  hover: 0.3,
  splash: 1.2,
  flutter: 2,
}
/** Тень птицы на земле — так в превью набора. */
const BIRD_SHADOW = { x: 35, y: 107 }

export function createAmbient(o: AmbientOptions) {
  const rnd = o.random ?? Math.random
  const b = o.mobile ? BUDGET.mobile : BUDGET.desktop
  const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!
  const span = ([lo, hi]: readonly [number, number]) => lo + (hi - lo) * rnd()
  let clock = 0

  type Butterfly = {
    skin: string
    at: Point
    from: Point
    to: Point
    t: number
    dur: number
    rest: number
    phase: number
  }
  const butterflies: Butterfly[] = []
  const flowerSpot = () => {
    const list = o.flowers()
    if (!list.length) return null
    const f = pick(list)
    return { x: f.x + (rnd() - 0.5) * 40, y: f.y + (rnd() - 0.5) * 14 }
  }
  function fly(bf: Butterfly) {
    const to = flowerSpot()
    if (!to) return
    bf.from = { ...bf.at }
    bf.to = to
    bf.t = 0
    bf.dur = Math.max(1.2, Math.hypot(to.x - bf.at.x, to.y - bf.at.y) / 55)
    bf.rest = 0
  }

  const glints = Array.from({ length: Math.min(b.glints, o.stream.length) }, (_, i) => ({
    at: o.stream[Math.floor((i * o.stream.length) / Math.max(1, b.glints))]!,
    phase: rnd() * CLIP.glints,
  }))
  type Bird = { skin: string; x: number; y: number; dir: 1 | -1; speed: number; phase: number; wave: number }
  let birds: Bird[] = []
  let flockIn = b.flock[1] ? span(b.flockEvery) * 0.4 : Infinity
  type Fish = { skin: string; at: Point; t: number; flip: boolean }
  let fish: Fish[] = []
  let fishIn = span(b.fishEvery) * 0.5
  type Dragonfly = { skin: string; at: Point; from: Point; to: Point; t: number; wait: number }
  const dragonflies: Dragonfly[] = Array.from({ length: o.stream.length ? b.dragonflies : 0 }, () => {
    const p = pick(o.stream),
      at = { x: p.x, y: p.y - 40 }
    return { skin: pick(DRAGONFLY_SKINS), at, from: at, to: at, t: 1, wait: rnd() * 2 }
  })
  type Leaf = { skin: string; x0: number; y0: number; t: number; life: number; phase: number }
  let leaves: Leaf[] = []
  let leafIn = b.leafEvery[1] ? span(b.leafEvery) : Infinity
  const clouds: (CloudShadow & { speed: number })[] = Array.from({ length: b.clouds }, (_, i) => ({
    index: i % 3,
    x: ((i + rnd() * 0.6) / b.clouds) * o.width,
    y: 200 + rnd() * (o.height - 400),
    speed: 6 + rnd() * 5,
  }))

  return {
    update(dt: number) {
      if (dt <= 0) return
      clock += dt
      // бабочки: появляются у клумб, когда клумбы есть; перелетают и отдыхают на цветах
      while (butterflies.length < b.butterflies) {
        const at = flowerSpot()
        if (!at) break
        const bf: Butterfly = {
          skin: pick(BUTTERFLY_SKINS),
          at,
          from: at,
          to: at,
          t: 1,
          dur: 1,
          rest: 1 + rnd() * 4,
          phase: rnd() * 10,
        }
        butterflies.push(bf)
      }
      for (const bf of butterflies) {
        if (bf.rest > 0) {
          bf.rest -= dt
          if (bf.rest <= 0) fly(bf)
          continue
        }
        bf.t = Math.min(1, bf.t + dt / bf.dur)
        const k = bf.t,
          arc = Math.sin(Math.PI * k) * 40
        bf.at = {
          x: bf.from.x + (bf.to.x - bf.from.x) * k,
          y: bf.from.y + (bf.to.y - bf.from.y) * k - arc + Math.sin((clock + bf.phase) * 9) * 4,
        }
        if (k >= 1) bf.rest = 2.5 + rnd() * 4
      }
      // стая птиц изредка пролетает над картой
      if ((flockIn -= dt) <= 0) {
        flockIn = span(b.flockEvery)
        const dir = rnd() < 0.5 ? 1 : -1,
          y = 70 + rnd() * 260,
          n = Math.round(span(b.flock)),
          skin = pick(BIRD_SKINS)
        for (let i = 0; i < n; i++)
          birds.push({
            skin,
            dir,
            x: dir > 0 ? -80 - i * 60 - rnd() * 40 : o.width + 80 + i * 60 + rnd() * 40,
            y: y + (i % 2 ? 26 : -18) * Math.ceil(i / 2) + rnd() * 10,
            speed: 150 + rnd() * 20,
            phase: rnd() * 3,
            wave: rnd() * 6,
          })
      }
      for (const bd of birds) bd.x += bd.dir * bd.speed * dt
      birds = birds.filter((bd) => bd.x > -200 && bd.x < o.width + 200)
      // рыбка выпрыгивает из ручья
      if (o.stream.length && (fishIn -= dt) <= 0) {
        fishIn = span(b.fishEvery)
        fish.push({ skin: pick(FISH_SKINS), at: pick(o.stream), t: 0, flip: rnd() < 0.5 })
      }
      for (const f of fish) f.t += dt
      fish = fish.filter((f) => f.t < CLIP.jump)
      // стрекозы зависают над водой и рывком перелетают
      for (const d of dragonflies) {
        if (d.t < 1) {
          d.t = Math.min(1, d.t + dt / 0.45)
          const e = 1 - Math.pow(1 - d.t, 3)
          d.at = { x: d.from.x + (d.to.x - d.from.x) * e, y: d.from.y + (d.to.y - d.from.y) * e }
        } else if ((d.wait -= dt) <= 0) {
          const near = pick(o.stream)
          d.from = { ...d.at }
          d.to = { x: d.at.x + Math.max(-140, Math.min(140, near.x - d.at.x)), y: near.y - 30 - rnd() * 30 }
          d.t = 0
          d.wait = 1.5 + rnd() * 2.5
        }
      }
      // листья падают с крон
      if (o.canopy.length && (leafIn -= dt) <= 0) {
        leafIn = span(b.leafEvery)
        const p = pick(o.canopy)
        leaves.push({ skin: pick(LEAF_SKINS), x0: p.x, y0: p.y, t: 0, life: 3 + rnd() * 1.5, phase: rnd() * 6 })
      }
      for (const l of leaves) l.t += dt
      leaves = leaves.filter((l) => l.t < l.life)
      for (const c of clouds) {
        c.x += c.speed * dt
        c.y += c.speed * 0.3 * dt
        if (c.x > o.width + 600) {
          c.x = -600
          c.y = 200 + rnd() * (o.height - 400)
        }
      }
    },
    /** Кадр: тени облаков отдельно (их рисуют картинками), существа — скелетами. */
    clouds(): readonly CloudShadow[] {
      return clouds
    },
    sprites(): AmbientSprite[] {
      const out: AmbientSprite[] = []
      if (o.chimney)
        out.push({ rig: 'smoke', anim: 'loop', time: clock % CLIP.smoke, x: o.chimney.x, y: o.chimney.y + 8 })
      if (o.waterfall)
        out.push({
          rig: 'splash',
          anim: 'loop',
          time: clock % CLIP.splash,
          x: o.waterfall.x + 32,
          y: o.waterfall.y + 8,
        })
      for (const g of glints)
        out.push({ rig: 'glints', anim: 'loop', time: (clock + g.phase) % CLIP.glints, x: g.at.x, y: g.at.y })
      for (const f of fish)
        out.push({ rig: 'fish', skin: f.skin, anim: 'jump', time: f.t, x: f.at.x, y: f.at.y, flip: f.flip })
      for (const l of leaves) {
        const fade = Math.min(1, l.t / 0.4, (l.life - l.t) / 0.8)
        out.push({
          rig: 'leaf',
          skin: l.skin,
          anim: 'flutter',
          time: (l.t + l.phase) % CLIP.flutter,
          x: l.x0 + Math.sin(l.t * 1.7 + l.phase) * 22 + l.t * 14,
          y: l.y0 + l.t * 60,
          alpha: fade,
        })
      }
      for (const bf of butterflies) {
        const resting = bf.rest > 0
        out.push({
          rig: 'butterfly',
          skin: bf.skin,
          anim: resting ? 'rest' : 'fly',
          time: resting ? (clock + bf.phase) % CLIP.rest : (clock + bf.phase) % CLIP.fly,
          x: bf.at.x,
          y: bf.at.y,
          flip: bf.to.x < bf.from.x,
        })
      }
      for (const d of dragonflies)
        out.push({
          rig: 'dragonfly',
          skin: d.skin,
          anim: 'hover',
          time: (clock + d.wait) % CLIP.hover,
          x: d.at.x,
          y: d.at.y,
          flip: d.to.x < d.from.x,
        })
      for (const bd of birds) {
        // машет и иногда планирует
        const cycle = (clock + bd.phase) % 2.5,
          glide = cycle > 1.5
        const pose = {
          rig: 'bird' as const,
          skin: bd.skin,
          anim: glide ? 'glide' : 'flap',
          time: glide ? (cycle - 1.5) % CLIP.glide : cycle % CLIP.flap,
          flip: bd.dir < 0,
        }
        const y = bd.y + Math.sin(clock * 1.3 + bd.wave) * 8
        out.push({ ...pose, x: bd.x + BIRD_SHADOW.x, y: y + BIRD_SHADOW.y, only: 'shadow', alpha: 0.6 })
        out.push({ ...pose, x: bd.x, y, skip: 'shadow' })
      }
      return out
    },
  }
}
export type Ambient = ReturnType<typeof createAmbient>
