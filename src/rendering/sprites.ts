import { Container, Graphics, Sprite, Texture } from 'pixi.js'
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

/** Тень улья — неизменная часть; корпус рисуется по уровню в drawHiveBody. */
export function drawHive(g: Graphics) {
  shadow(g)
}

/** Высота корпуса улья над основанием для уровня — значок «можно собрать» встаёт над крышей. */
export const hiveRoofY = (level: number) => 52 - 16 * (level + 1) - 8

export interface HiveLook {
  level: number
  honey: number
  honeyCap: number
  nectar: number
  nectarCap: number
  harvestable: boolean
}

/**
 * Улей по уровню: каждая надставка — ещё один корпус сверху. Рядом шкала нектара, под ульем рамки мёда
 * (honeyPerFrame мёда в каждой), над крышей — значок «можно собрать».
 */
export function drawHiveBody(g: Graphics, h: HiveLook) {
  // ножки
  g.rect(14, 52, 4, 8).fill(C.woodDark)
  g.rect(46, 52, 4, 8).fill(C.woodDark)
  const boxes = h.level + 1
  for (let i = 0; i < boxes; i++) {
    const y = 52 - 16 * (i + 1)
    g.rect(11, y, 42, 16).fill(i > 1 ? 0xf6b13a : C.honey).stroke({ width: 2, color: C.ink }) // надставки чуть светлее — новые доски
    g.rect(12, y + 8, 40, 1.5).fill({ color: C.honeyDark, alpha: 0.7 })
    g.rect(11, y, 42, 3).fill({ color: 0xffffff, alpha: 0.18 })
  }
  const roof = hiveRoofY(h.level)
  g.rect(7, roof, 50, 9).fill(C.wood).stroke({ width: 2, color: C.ink })
  g.rect(8, roof + 1, 48, 2).fill(C.woodLight)
  // леток и прилётная доска
  g.roundRect(25, 45, 14, 5, 2).fill(C.ink)
  g.rect(22, 50, 20, 3).fill(C.woodDark)

  // шкала нектара на боку: сколько сырья ждёт переработки и сколько ещё влезет
  const gaugeTop = 52 - 16 * boxes + 2
  const gaugeH = 50 - gaugeTop
  const k = Math.min(1, h.nectar / h.nectarCap)
  g.roundRect(2, gaugeTop, 6, gaugeH, 2).fill(C.cream).stroke({ width: 1.5, color: C.ink })
  if (k > 0) g.rect(3.5, gaugeTop + 1.5 + (gaugeH - 3) * (1 - k), 3, (gaugeH - 3) * k).fill(k >= 1 ? C.red : C.honeyDark)

  // рамки мёда
  const frames = Math.round(h.honeyCap / CONFIG.honeyPerFrame)
  const w = (44 - (frames - 1)) / frames
  for (let i = 0; i < frames; i++) {
    const x = 10 + i * (w + 1)
    const fill = Math.min(1, Math.max(0, (h.honey - i * CONFIG.honeyPerFrame) / CONFIG.honeyPerFrame))
    g.rect(x, 60, w, 7).fill(C.woodDark)
    if (fill > 0) g.rect(x + 0.8, 61 + 5 * (1 - fill), w - 1.6, 5 * fill).fill(fill >= 1 ? C.gold : C.honey)
  }
  if (h.harvestable) {
    g.circle(54, roof - 4, 8).fill(C.cream).stroke({ width: 2, color: C.ink })
    hexagon(g, 54, roof - 4, 4.5).fill(C.gold).stroke({ width: 1, color: C.honeyDark })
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
    g.circle(x, y, r).fill(C.leaf).stroke({ width: 1.5, color: C.ink, alpha: 0.6 }) // окружение — мягче контур, чем у персонажей
    g.circle(x - r * 0.35, y - r * 0.35, r * 0.4).fill({ color: C.leafLight, alpha: 0.8 }) // объём
  }
}

/**
 * Значок полива над кустом. Пчёлы собирают, а цветник сухой — капля «полей меня».
 * Полит — кольцо-таймер: сколько ещё действует полив.
 */
export function drawWaterBadge(g: Graphics, waterLeft: number, thirsty: boolean) {
  const x = 54, y = 6
  if (waterLeft > 0) {
    const k = waterLeft / CONFIG.waterDuration
    g.circle(x, y, 7).fill({ color: C.cream, alpha: 0.85 }).stroke({ width: 1.5, color: C.ink, alpha: 0.4 })
    g.moveTo(x, y).arc(x, y, 7, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2).lineTo(x, y).fill({ color: C.water, alpha: 0.9 })
    g.poly([x, y - 4, x + 2.6, y, x, y + 3, x - 2.6, y]).fill(C.waterDark)
  } else if (thirsty) {
    g.circle(x, y, 8).fill(C.cream).stroke({ width: 2, color: C.ink })
    g.poly([x, y - 5, x + 3.6, y + 0.5, x, y + 4.5, x - 3.6, y + 0.5]).fill(C.water).stroke({ width: 1.2, color: C.waterDark })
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
        g.circle(x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4, 2).fill(petal)
      }
      g.circle(x, y, 1.6).fill(C.honeyDark)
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

// ── пчела: пиксельный спрайт ────────────────────────────────────────────────

/**
 * Пиксельная пчела собирается из простых форм на сетке 18×13 (1 пиксель = 1 px мира),
 * контур обводится автоматически. Смотрит вправо; разворот — scale.x = −1.
 */
const BEE_PALETTE: Record<string, string> = {
  K: '#3b1f1a', Y: '#ffcc33', y: '#ffe98a', B: '#5c3a1e', O: '#f08a24', o: '#f6b25c', H: '#c8841c', E: '#1a0f0c', g: '#fff1e8',
  W: '#fffaf2', w: '#d9e9f2', L: '#7d6a72',
}

function rasterize(w: number, h: number, paint: (x: number, y: number) => string | null, outline: string | null): string[] {
  const grid: (string | null)[][] = []
  for (let y = 0; y < h; y++) {
    grid.push([])
    for (let x = 0; x < w; x++) grid[y]!.push(paint(x + 0.5, y + 0.5))
  }
  if (outline) {
    const filled = (x: number, y: number) => grid[y]?.[x] != null && grid[y]![x] !== outline
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (grid[y]![x] == null && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) grid[y]![x] = outline
      }
    }
  }
  return grid.map((row) => row.map((c) => c ?? '.').join(''))
}

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1

export const BEE_BODY = rasterize(18, 13, (x, y) => {
  if (inEllipse(x, y, 14.2, 6.2, 2.3, 2.3)) { // голова
    if (y > 4.6 && y < 6.6 && x > 14.6 && x < 16) return y < 5.5 ? 'g' : 'E'
    return 'H'
  }
  if (inEllipse(x, y, 10.6, 6.8, 2.5, 2.6)) return y < 5.8 ? 'o' : 'O' // грудь
  if (inEllipse(x, y, 5.6, 7.4, 4.6, 3.3)) { // брюшко с полосами
    const band = Math.floor(x)
    if (band === 3 || band === 6) return 'B'
    return y < 5.6 ? 'y' : 'Y'
  }
  if ((x > 0.6 && x < 1.6 && y > 8 && y < 9)) return 'K' // жало
  if (y > 9.6 && y < 11.6 && (Math.floor(x) === 8 || Math.floor(x) === 11 || Math.floor(x) === 12 && y < 10.6)) return 'K' // лапки
  if ((Math.floor(x) === 15 && Math.floor(y) === 3) || (Math.floor(x) === 16 && Math.floor(y) === 2)) return 'K' // усик
  return null
}, 'K')

export const BEE_WINGS = rasterize(12, 7, (x, y) => {
  if (inEllipse(x, y, 4, 4, 3.4, 2.4) || inEllipse(x, y, 8.2, 3.4, 2.6, 2)) return y > 4.6 ? 'w' : 'W'
  return null
}, 'L')

function textureOf(rows: string[]): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = rows[0]!.length
  canvas.height = rows.length
  const ctx = canvas.getContext('2d')!
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return
    ctx.fillStyle = BEE_PALETTE[ch]!
    ctx.fillRect(x, y, 1, 1)
  }))
  const texture = Texture.from(canvas)
  texture.source.scaleMode = 'nearest'
  return texture
}

let beeTextures: { body: Texture; wings: Texture } | null = null

export interface BeeView {
  root: Container
  wings: Sprite
  drop: Graphics
}

/** Пчела ~18 px мира: заметна, но не перекрывает куст. Крылья машут (scale.y), с нектаром — капля. */
export function createBee(): BeeView {
  beeTextures ??= { body: textureOf(BEE_BODY), wings: textureOf(BEE_WINGS) }
  const root = new Container()
  const wings = new Sprite(beeTextures.wings)
  wings.anchor.set(0.5, 1)
  wings.position.set(0.5, -1.5)
  wings.alpha = 0.9
  const body = new Sprite(beeTextures.body)
  body.anchor.set(0.55, 0.55)
  const drop = new Graphics()
  drop.circle(0.5, 7.5, 2.4).fill(C.honey).stroke({ width: 1, color: C.honeyDark })
  drop.rect(-0.5, 6.2, 1, 1).fill({ color: 0xffffff, alpha: 0.8 })
  drop.visible = false
  root.addChild(body, wings, drop)
  return { root, wings, drop }
}
