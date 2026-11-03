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

/** Тень улья — неизменная часть; сам улей — спрайт по уровню (ART.hive), поверх — шкалы и значки. */
export function drawHive(g: Graphics) {
  shadow(g, 30)
}

/** Верх крыши улья для уровня: спрайт стоит на y = HIVE_BASE, высота по уровням 41 / 51 / 62 px. */
export const HIVE_BASE = 62
export const hiveRoofY = (level: number) => HIVE_BASE - [41, 51, 62][level - 1]!

export interface HiveLook {
  level: number
  honey: number
  honeyCap: number
  nectar: number
  nectarCap: number
  harvestable: boolean
}

/**
 * Поверх спрайта улья: слева шкала нектара, справа столбик рамок мёда (honeyPerFrame мёда в каждой),
 * над крышей — значок «можно собрать».
 */
export function drawHiveBody(g: Graphics, h: HiveLook) {
  const roof = hiveRoofY(h.level)
  // шкала нектара сбоку: сколько сырья ждёт переработки и сколько ещё влезет
  const gaugeTop = roof + 8
  const gaugeH = HIVE_BASE - 6 - gaugeTop
  const k = Math.min(1, h.nectar / h.nectarCap)
  g.roundRect(5, gaugeTop, 6, gaugeH, 2).fill(C.cream).stroke({ width: 1.5, color: C.ink })
  if (k > 0) g.rect(6.5, gaugeTop + 1.5 + (gaugeH - 3) * (1 - k), 3, (gaugeH - 3) * k).fill(k >= 1 ? C.red : C.honeyDark)

  // рамки мёда — столбиком справа от улья, снизу вверх (под ульем — грядка)
  const frames = Math.round(h.honeyCap / CONFIG.honeyPerFrame)
  for (let i = 0; i < frames; i++) {
    const y = HIVE_BASE - 6 - i * 5
    const fill = Math.min(1, Math.max(0, (h.honey - i * CONFIG.honeyPerFrame) / CONFIG.honeyPerFrame))
    g.rect(53, y, 7, 4).fill(C.woodDark)
    if (fill > 0) g.rect(54, y + 1, 5 * fill, 2).fill(fill >= 1 ? C.gold : C.honey)
  }
  if (h.harvestable) {
    g.circle(50, roof - 2, 8).fill(C.cream).stroke({ width: 2, color: C.ink })
    hexagon(g, 50, roof - 2, 4.5).fill(C.gold).stroke({ width: 1, color: C.honeyDark })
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

// ── цветник: грядка-спрайт (ART.bed), цветки поверх — по запасу нектара ─────

/** Места цветков на четырёх кустах грядки (центры (18,17), (45,17), (18,35), (45,35)). При убыли нектара гаснут с конца. */
export const BLOOM_SPOTS = [
  [14, 14], [49, 14], [14, 32], [49, 32], [22, 19], [41, 19], [22, 37], [41, 37],
] as const

/** Левый верхний угол спрайта грядки в координатах объекта 64×64: низ ящика — на 62. */
export const BUSH_AT = { x: 3, y: 8 }

export function drawFlowerBed(g: Graphics) {
  shadow(g, 28)
}

/**
 * Значок полива над кустом. Пчёлы собирают, а цветник сухой — капля «полей меня».
 * Полит — кольцо-таймер: сколько ещё действует полив.
 */
export function drawWaterBadge(g: Graphics, waterLeft: number, thirsty: boolean) {
  const x = 66, y = 30 // правый бок грядки: сверху — улей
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

const PETALS = [0xff8fb8, 0xc79cf0, 0xffe066, 0xfff7ee, 0xff6f61]

/** Цветки по запасу нектара — пиксельные «плюсики»; полив — капли на земле (затемнение — тинтом спрайта). */
export function drawBlooms(g: Graphics, bloom: number, wet: boolean) {
  if (wet) for (const [x, y] of [[31, 12], [31, 30], [8, 24], [55, 26]]) g.rect(x!, y!, 2, 3).fill(C.water).rect(x!, y! + 3, 2, 1).fill(C.waterDark)
  BLOOM_SPOTS.forEach(([x, y], i) => {
    if (i < bloom) {
      const petal = PETALS[i % PETALS.length]!
      g.rect(x - 1, y - 3, 3, 2).rect(x - 1, y + 2, 3, 2).rect(x - 3, y - 1, 2, 3).rect(x + 2, y - 1, 2, 3).fill(petal)
      g.rect(x - 1, y - 1, 3, 3).fill(C.honey)
      g.rect(x - 1, y - 1, 1, 1).fill(0xffffff)
    } else {
      g.rect(x - 1, y - 1, 2, 2).fill(0x9fd16a) // бутон: нектар восстанавливается
    }
  })
}

// ── медогонка и лавка: спрайты (ART.extractor, ART.shop), здесь — только тени ──

export function drawExtractor(g: Graphics) {
  shadow(g, 22)
}

export function drawShop(g: Graphics) {
  shadow(g, 28)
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
