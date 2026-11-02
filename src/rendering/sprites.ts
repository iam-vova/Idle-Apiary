import { Container, Graphics } from 'pixi.js'
import { CONFIG } from '../game/config'

// Векторные «спрайты» объектов 64×64 (объект 2×2 клетки по 32 px). Цель — узнаваемый силуэт
// без подписей: деревянный улей, кусты с цветами, бочка медогонки с ручкой, лавка под навесом.

export const C = {
  grassA: 0x8fd05a, grassB: 0x84c652, lockedEdge: 0x2f4f26,
  ink: 0x2b1d14, wood: 0x8b5a2b, woodDark: 0x5c3a1e, woodLight: 0xc08a50,
  honey: 0xf0a020, honeyDark: 0xc06a1e, gold: 0xffcc33,
  soil: 0x6b4423, stem: 0x4a9a3a, leaf: 0x3f8f3a, leafLight: 0x5fb24a, leafDark: 0x2f6b2f,
  metal: 0x7a7088, metalLight: 0xc2c3c7, metalDark: 0x4e4858,
  red: 0xe8504a, cream: 0xfff1e8, water: 0x8fd8ff, waterDark: 0x3a7ad0,
  petals: [0xc79cf0, 0xfff1e8, 0xe8504a, 0x8a5cc8, 0xffcc33],
}

const shadow = (g: Graphics, w = 26) => g.ellipse(32, 59, w, 5).fill({ color: 0x000000, alpha: 0.2 })

// ── улей ─────────────────────────────────────────────────────────────────────

export function drawHive(g: Graphics) {
  shadow(g)
  // ножки
  g.rect(14, 52, 4, 8).fill(C.woodDark)
  g.rect(46, 52, 4, 8).fill(C.woodDark)
  // два корпуса из досок
  for (const [y, h] of [[34, 18], [18, 16]] as const) {
    g.rect(11, y, 42, h).fill(C.honey).stroke({ width: 2, color: C.ink })
    g.rect(12, y + h / 2, 40, 1.5).fill({ color: C.honeyDark, alpha: 0.7 })
    g.rect(11, y, 42, 3).fill({ color: 0xffffff, alpha: 0.18 }) // блик на верхней доске
  }
  // плоская крышка с выносом
  g.rect(7, 10, 50, 9).fill(C.wood).stroke({ width: 2, color: C.ink })
  g.rect(8, 11, 48, 2).fill(C.woodLight)
  // леток и прилётная доска
  g.roundRect(25, 45, 14, 5, 2).fill(C.ink)
  g.rect(22, 50, 20, 3).fill(C.woodDark)
}

/** Медовые рамки под ульем: каждая — honeyPerFrame мёда. Значок над крышей — «можно собрать». */
export function drawFrames(g: Graphics, honey: number, harvestable: boolean) {
  const frames = CONFIG.hiveHoneyCapacity / CONFIG.honeyPerFrame
  const w = 8
  for (let i = 0; i < frames; i++) {
    const x = 10 + i * (w + 1)
    const fill = Math.min(1, Math.max(0, (honey - i * CONFIG.honeyPerFrame) / CONFIG.honeyPerFrame))
    g.rect(x, 60, w, 7).fill(C.woodDark)
    if (fill > 0) g.rect(x + 1, 61 + 5 * (1 - fill), w - 2, 5 * fill).fill(fill >= 1 ? C.gold : C.honey)
  }
  if (harvestable) {
    g.circle(54, 6, 8).fill(C.cream).stroke({ width: 2, color: C.ink })
    hexagon(g, 54, 6, 4.5).fill(C.gold).stroke({ width: 1, color: C.honeyDark })
  }
}

export function hexagon(g: Graphics, cx: number, cy: number, r: number) {
  const pts: number[] = []
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  return g.poly(pts)
}

// ── цветник: три куста с цветами ────────────────────────────────────────────

const BUSHES = [[20, 38, 15], [44, 38, 15], [32, 24, 14]] as const
/** Места цветков (по кустам). Порядок важен: при убыли нектара гаснут с конца. */
export const BLOOM_SPOTS = [
  [32, 16], [24, 22], [40, 22], [14, 32], [26, 34], [38, 34], [50, 32], [20, 44], [44, 44],
] as const

export function drawFlowerBed(g: Graphics) {
  shadow(g, 28)
  g.ellipse(32, 48, 27, 9).fill(C.soil) // приствольный круг
  for (const [x, y, r] of BUSHES) {
    g.circle(x, y + 2, r).fill(C.leafDark)
    g.circle(x, y, r).fill(C.leaf).stroke({ width: 2, color: C.ink })
    g.circle(x - r * 0.35, y - r * 0.35, r * 0.4).fill({ color: C.leafLight, alpha: 0.8 }) // объём
  }
}

/** Цветки по запасу нектара; полив — мокрая земля, капли и яркие листья. */
export function drawBlooms(g: Graphics, bloom: number, wet: boolean) {
  if (wet) {
    g.ellipse(32, 48, 27, 9).fill({ color: 0x1e3a6a, alpha: 0.45 })
    for (const [x, y] of [[8, 46], [57, 44], [50, 54], [14, 55]]) g.ellipse(x!, y!, 2.5, 3.5).fill(C.water).stroke({ width: 1, color: C.waterDark })
    for (const [x, y, r] of BUSHES) g.circle(x - r * 0.35, y - r * 0.35, r * 0.25).fill({ color: 0xffffff, alpha: 0.35 })
  }
  BLOOM_SPOTS.forEach(([x, y], i) => {
    if (i < bloom) {
      const petal = C.petals[i % C.petals.length]!
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5
        g.circle(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.6).fill(petal)
      }
      g.circle(x, y, 2).fill(C.honeyDark)
    } else {
      g.circle(x, y, 2).fill(C.leafLight).stroke({ width: 1, color: C.leafDark }) // бутон: нектар восстанавливается
    }
  })
}

// ── медогонка: бочка на ножках с ручкой и краником ───────────────────────────

export function drawExtractor(g: Graphics) {
  shadow(g, 22)
  g.rect(16, 50, 4, 9).fill(C.metalDark)
  g.rect(44, 50, 4, 9).fill(C.metalDark)
  g.rect(14, 18, 36, 34).fill(C.metalLight).stroke({ width: 2, color: C.ink })
  g.rect(14, 18, 8, 34).fill({ color: 0xffffff, alpha: 0.25 }) // блик
  g.rect(14, 26, 36, 3).fill(C.metal)
  g.rect(14, 42, 36, 3).fill(C.metal)
  g.ellipse(32, 18, 18, 5).fill(C.metal).stroke({ width: 2, color: C.ink })
  // краник с каплей мёда
  g.rect(48, 44, 7, 4).fill(C.metalDark)
  g.ellipse(55, 51, 2, 3).fill(C.honey)
}

/** Ручка крутится, пока в любом улье идёт переработка. */
export function drawExtractorHandle(g: Graphics, t: number) {
  const a = t / 220
  const hx = 32 + Math.cos(a) * 10
  const hy = 14 + Math.sin(a) * 3
  g.rect(31, 6, 2, 10).fill(C.metalDark)
  g.moveTo(32, 8).lineTo(hx, hy - 4).stroke({ width: 3, color: C.metalDark })
  g.circle(hx, hy - 4, 3).fill(C.woodDark).stroke({ width: 1, color: C.ink })
}

// ── лавка ────────────────────────────────────────────────────────────────────

export function drawShop(g: Graphics) {
  shadow(g, 28)
  g.rect(8, 22, 4, 34).fill(C.woodDark)
  g.rect(52, 22, 4, 34).fill(C.woodDark)
  g.rect(6, 36, 52, 20).fill(C.wood).stroke({ width: 2, color: C.ink })
  g.rect(6, 36, 52, 3).fill(C.woodLight)
  for (let i = 0; i < 6; i++) g.rect(4 + i * 9.33, 12, 9.33, 12).fill(i % 2 ? C.cream : C.red)
  for (let i = 0; i < 6; i++) g.circle(8.7 + i * 9.33, 24, 4.6).fill(i % 2 ? C.cream : C.red) // фестоны навеса
  g.rect(4, 12, 56, 12).stroke({ width: 2, color: C.ink })
  for (const x of [14, 28, 42]) { // баночки мёда
    g.roundRect(x, 27, 9, 10, 2).fill(C.honey).stroke({ width: 1.5, color: C.ink })
    g.rect(x + 1, 25, 7, 3).fill(C.cream).stroke({ width: 1, color: C.ink })
  }
}

// ── пчела ────────────────────────────────────────────────────────────────────

export interface BeeView {
  root: Container
  wings: Graphics
  drop: Graphics
}

/** Пчела крупнее клеточного масштаба, чтобы читалась как персонаж: крылья машут, с нектаром — капля. */
export function createBee(): BeeView {
  const root = new Container()
  const wings = new Graphics()
  wings.ellipse(-2, -6, 4.5, 3).fill({ color: C.cream, alpha: 0.85 }).stroke({ width: 1, color: C.ink, alpha: 0.5 })
  wings.ellipse(2.5, -6.5, 3.5, 2.5).fill({ color: C.cream, alpha: 0.75 })
  const body = new Graphics()
  body.ellipse(0, 0, 7.5, 5).fill(C.gold).stroke({ width: 1.5, color: C.ink })
  body.rect(-3, -4.5, 2.2, 9).fill(C.ink)
  body.rect(1.2, -4.5, 1.8, 9).fill(C.ink)
  body.circle(6.8, -0.8, 1.3).fill(C.ink) // глаз смотрит по ходу полёта
  body.moveTo(-7.5, 0).lineTo(-10, 0.5).stroke({ width: 1.5, color: C.ink }) // жало
  const drop = new Graphics()
  drop.circle(0, 8.5, 3).fill(C.honey).stroke({ width: 1, color: C.honeyDark })
  drop.circle(-1, 7.5, 0.9).fill({ color: 0xffffff, alpha: 0.7 })
  drop.visible = false
  root.addChild(wings, body, drop)
  root.scale.set(1.25)
  return { root, wings, drop }
}
