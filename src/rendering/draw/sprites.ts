import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import type { Variety } from '../../game/model/config'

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
  /** Наведение или выбор — показать шкалы; в остальное время улей без лишних деталей. */
  focus: boolean
}

/**
 * Поверх спрайта улья. Всегда — только маленькая сота, когда есть мёд: заливка показывает, насколько полон склад,
 * полный — красная обводка. При наведении или выборе — тонкие шкалы: нектар слева, мёд справа.
 */
export function drawHiveBody(g: Graphics, h: HiveLook) {
  const roof = hiveRoofY(h.level)
  if (h.focus) {
    const top = roof + 12, bottom = HIVE_BASE - 4, hgt = bottom - top
    const bar = (x: number, k: number, color: number) => {
      g.rect(x - 1, top - 1, 5, hgt + 2).fill({ color: C.ink, alpha: 0.75 })
      if (k > 0) g.rect(x, top + hgt * (1 - k), 3, hgt * k).fill(color)
    }
    const n = Math.min(1, h.nectar / h.nectarCap), m = Math.min(1, h.honey / h.honeyCap)
    bar(9, n, n >= 1 ? C.red : C.water)
    bar(53, m, m >= 1 ? C.red : C.gold)
  }
  if (h.harvestable) {
    const k = Math.min(1, h.honey / h.honeyCap)
    const cx = 48, cy = roof - 1
    g.circle(cx, cy, 6.5).fill(C.cream).stroke({ width: 1.5, color: k >= 1 ? C.red : C.ink })
    hexagon(g, cx, cy, 4).fill(0xe8d3a0)
    g.rect(cx - 4, cy + 3.5 - 7 * k, 8, 7 * k).fill(C.gold) // мёд поднимается в соте
    hexagon(g, cx, cy, 4).stroke({ width: 1, color: C.honeyDark })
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

/** Цвета цветков по сорту: клевер — розово-белый, лаванда — сиреневая, гречиха — бело-розовая. */
const PETALS: Record<Variety, readonly number[]> = {
  clover: [0xff8fb8, 0xfff7ee, 0xff8fb8, 0xffc2d6],
  lavender: [0x9b6fd6, 0xb48ee0, 0x8a5cc8],
  buckwheat: [0xfff7ee, 0xffd9e4, 0xfff7ee],
}

/** Цветки по запасу нектара. Сорт виден по форме: клевер — шарик, лаванда — колосок, гречиха — зонтик. */
/** seed — у каждой грядки своё сочетание цветов: сцена не выглядит конвейером. */
export function drawBlooms(g: Graphics, bloom: number, seed = 0, variety: Variety = 'clover') {
  const petals = PETALS[variety]
  BLOOM_SPOTS.forEach(([x, y], i) => {
    if (i < bloom) {
      const petal = petals[(i + seed * 2) % petals.length]!
      if (variety === 'lavender') {
        g.rect(x, y - 6, 1, 8).fill(0x557f2a) // стебель и колосок
        g.rect(x - 1, y - 5, 3, 2).rect(x - 1, y - 2, 3, 2).rect(x, y - 7, 1, 1).fill(petal)
        g.rect(x - 1, y - 5, 1, 1).fill(0xd8c3f2)
      } else if (variety === 'buckwheat') {
        g.rect(x, y - 1, 1, 4).fill(0xb04a4a) // красноватый стебель
        g.rect(x - 2, y - 3, 5, 2).rect(x - 1, y - 4, 3, 1).fill(petal)
        g.rect(x - 2, y - 3, 1, 1).rect(x + 2, y - 3, 1, 1).fill(0xff9fb8)
      } else {
        g.rect(x - 1, y - 3, 3, 2).rect(x - 1, y + 2, 3, 2).rect(x - 3, y - 1, 2, 3).rect(x + 2, y - 1, 2, 3).fill(petal)
        g.rect(x - 1, y - 1, 3, 3).fill(C.honey)
        g.rect(x - 1, y - 1, 1, 1).fill(0xffffff)
      }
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
  /** Где пчела нарисована сейчас (клетки) — догоняет расчётную точку, чтобы не телепортироваться. */
  at: { x: number; y: number } | null
  lastMs: number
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
  return { root, wings, drop, at: null, lastMs: 0 }
}
