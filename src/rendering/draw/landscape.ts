import { Container, Graphics, Rectangle, Sprite, Text, TilingSprite, type Texture, type Renderer } from 'pixi.js'
import { CONFIG, VARIETIES } from '../../game/model/config'
import type { GameState } from '../../game/model/state'
import { allSlots } from '../../game/world/slots'
import { ART, FONT, type DecorName } from './art'
import { grassTexture } from './ground'
import { C } from './sprites'

// Земля пасеки: смежные участки сада в лесной рамке, дорожки соединяют
// дом, производство и будущие участки; закрытые поляны остаются диким садом.
// За лесом — дикая трава далеко во все стороны: при любом зуме края карты не видно пустыми.
// Всё детерминировано по координатам — не прыгает между кадрами и перезагрузками.

export const CELL = 32 // базовый тайл, px
const W = CONFIG.world.w * CELL
const H = CONFIG.world.h * CELL
const EDGE = 14 * CELL // лес вокруг карты
const FAR = 80 * CELL // дикая трава за лесом
const HOME = CONFIG.glades[0]!
const PATH_ROW = HOME.y + HOME.h - 1 // тропинка — нижний ряд дома, через всю карту
const PATH_Y = PATH_ROW * CELL
const TREE_TINT = 0xffffff // деревья уже в общей палитре — без подкраски
const WILD_TINT = 0xc4d0a4 // трава закрытых полян и леса — темнее и суше своей

type Rect = { x: number; y: number; w: number; h: number }
/** Прямоугольник поляны в пикселях мира. */
export const gladeRect = (index: number): Rect => {
  const g = CONFIG.glades[index]!
  return { x: g.x * CELL, y: g.y * CELL, w: g.w * CELL, h: g.h * CELL }
}
const RECTS = CONFIG.glades.map((_, i) => gladeRect(i))
const inRect = (r: Rect, x: number, y: number, pad = 0) => x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad
const inAnyGlade = (x: number, y: number, pad = 0) => RECTS.some((r) => inRect(r, x, y, pad))
const onPath = (y: number) => y > PATH_Y - 4 && y < PATH_Y + CELL + 10

type Kind = 'meadow' | 'forest' | 'flowers' | 'hills'

/** Что растёт на закрытой поляне и какой декор остаётся после покупки — по порядку полян. */
// поляна 1 — лаванда (сиреневые цветы), поляна 2 — гречиха (белые), дальше лес и луг
const THEME: readonly Kind[] = ['meadow', 'hills', 'flowers', 'forest', 'meadow']
const themeOf = (index: number) => THEME[index] ?? 'meadow'

export function hash(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Спрайт, стоящий основанием в точке (x, y); zIndex по основанию — дальнее за ближним. */
function stand(layer: Container, texture: Texture, x: number, y: number, tint = 0xffffff) {
  const s = new Sprite(texture)
  s.anchor.set(0.5, 1)
  s.position.set(Math.round(x), Math.round(y))
  s.zIndex = y
  s.tint = tint
  layer.addChild(s)
  return s
}

const pick = <T,>(items: readonly T[], r: number) => items[Math.floor(r * items.length) % items.length]!

/** Прямоугольники мест (с полями) — там ничего не растёт, чтобы постройки стояли на чистом. */
const SLOT_RECTS = allSlots().map((s) => ({ x0: s.x * CELL - 6, y0: s.y * CELL - 10, x1: (s.x + 2) * CELL + 6, y1: (s.y + 2) * CELL + 4 }))
const inSlot = (x: number, y: number) => SLOT_RECTS.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1)

/** Знак расстояния к травяной кромке; внутри игровых участков всегда отрицательный. */
function clearingEdge(x: number, y: number): number {
  const distance = Math.min(...RECTS.map((r) => Math.hypot(
    Math.max(r.x - x, 0, x - r.x - r.w),
    Math.max(r.y - y, 0, y - r.y - r.h),
  )))
  const spread = 22 + 10 * Math.sin(x * 0.031 + Math.sin(y * 0.019))
    + 7 * Math.cos(y * 0.047 + x * 0.013) + 3 * Math.sin(x * 0.19 - y * 0.11)
  return distance - spread
}

/** Кусты и пучки травы перебивают линию маски, не закрывая места построек. */
function drawForestEdge(layer: Container) {
  for (let y = -32; y < H + 32; y += 18) {
    for (let x = -32; x < W + 32; x += 20) {
      const px = x + hash(x, y, 91) * 14, py = y + hash(x, y, 92) * 14
      if (Math.abs(clearingEdge(px, py)) > 12 || inAnyGlade(px, py, 3) || inSlot(px, py)) continue
      const name = pick(['bush-s', 'grass-2', 'bush-white', 'grass-1'] as const, hash(x, y, 93))
      stand(layer, ART.decor[name], px, py + 7)
    }
  }
}

// ── поляны ───────────────────────────────────────────────────────────────────

export function drawPlots(ground: Container, state: GameState, renderer: Renderer) {
  for (const child of ground.removeChildren()) child.destroy({ children: true })

  const wild = new TilingSprite({ texture: grassTexture(), width: W + 2 * FAR, height: H + 2 * FAR })
  wild.position.set(-FAR, -FAR)
  wild.tilePosition.set(FAR, FAR)
  wild.tint = WILD_TINT
  ground.addChild(wild)
  // Повторяемый дальний лес покрывает обзор любого соотношения сторон.
  const distant = new TilingSprite({ texture: forestTexture(renderer), width: W + 2 * FAR, height: H + 2 * FAR })
  distant.position.set(-FAR, -FAR)
  ground.addChild(distant)
  // Одна поверхность и одна общая маска: административные зоны не окрашивают землю.
  const grass = new TilingSprite({ texture: grassTexture(), width: W + 96, height: H + 96 })
  grass.position.set(-48, -48)
  grass.tilePosition.set(48, 48)
  const lawn = new Graphics()
  // Неровная пиксельная опушка вместо скруглённых прямоугольников.
  // Прямоугольники игровых зон полностью внутри; меняется только наружный край.
  const step = 4
  for (let y = -44; y < H + 44; y += step) {
    let start: number | null = null
    for (let x = -44; x <= W + 44; x += step) {
      const inside = x < W + 44 && clearingEdge(x + step / 2, y + step / 2) <= 0
      if (inside && start === null) start = x
      if (!inside && start !== null) {
        lawn.rect(start, y, x - start, step).fill(0xffffff)
        start = null
      }
    }
  }
  grass.mask = lawn
  ground.addChild(grass, lawn)

  const path = new Graphics()
  const openCount = state.plots.filter((p) => p.unlocked).length
  const trail = [
    [HOME.x * CELL + 44, HOME.y * CELL + 120],
    [HOME.x * CELL + 58, PATH_Y - 4],
    [HOME.x * CELL + 185, PATH_Y + 4],
    [14 * CELL, PATH_Y - 10], [19 * CELL, PATH_Y + 8],
    [21 * CELL, 14 * CELL], [16 * CELL, 17 * CELL],
    [10 * CELL, 17.5 * CELL], [9 * CELL, 23 * CELL],
  ]
  drawTrail(path, trail.slice(0, [4, 5, 7, 8, 9][openCount - 1]!))
  ground.addChild(path)

  const things = new Container()
  things.sortableChildren = true
  ground.addChild(things)
  forest(things)
  drawForestEdge(things)
  gardenFences(things, state)
  homestead(things)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) wildGlade(things, i)
  })
  const next = state.plots.findIndex((p) => !p.unlocked)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) ground.addChild(lockBadge(i, i === next))
  })
}

let distantForest: Texture | undefined
function forestTexture(renderer: Renderer): Texture {
  if (distantForest) return distantForest
  const tile = new Container()
  tile.addChild(new Graphics().rect(0, 0, 256, 256).fill(0x45632d))
  // Соседние копии одного мотива создают бесшовную лесную массу.
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 48) {
      const tx = (x + hash(x, y) * 18) % 256, ty = y + hash(x, y, 2) * 12
      const texture = pick(ART.trees, hash(x, y, 3))
      for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
        stand(tile, texture, tx + dx, ty + dy, 0xb6c89c)
      }
    }
  }
  distantForest = renderer.generateTexture({ target: tile, frame: new Rectangle(0, 0, 256, 256), resolution: 1 })
  distantForest.source.scaleMode = 'nearest'
  tile.destroy({ children: true })
  return distantForest
}

/** Дорожка с неровной кромкой связывает участки сада. */
function drawTrail(g: Graphics, points: number[][]) {
  // Catmull–Rom: нормали берутся по касательной кривой, поэтому на поворотах нет изломов.
  const samples: { x: number; y: number; nx: number; ny: number }[] = []
  const at = (n: number, t: number) => {
    const a = points[Math.max(0, n - 1)]!, b = points[n]!
    const c = points[n + 1]!, d = points[Math.min(points.length - 1, n + 2)]!
    return [0, 1].map((axis) => 0.5 * ((2 * b[axis]!) + (-a[axis]! + c[axis]!) * t
      + (2 * a[axis]! - 5 * b[axis]! + 4 * c[axis]! - d[axis]!) * t * t
      + (-a[axis]! + 3 * b[axis]! - 3 * c[axis]! + d[axis]!) * t * t * t))
  }
  for (let n = 0; n < points.length - 1; n++) {
    const steps = Math.ceil(Math.hypot(points[n + 1]![0]! - points[n]![0]!, points[n + 1]![1]! - points[n]![1]!) / 5)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = at(n, t)
      const before = at(n, Math.max(0, t - 0.01)), after = at(n, Math.min(1, t + 0.01))
      const dx = after[0]! - before[0]!, dy = after[1]! - before[1]!, len = Math.hypot(dx, dy) || 1
      samples.push({ x: p[0]!, y: p[1]!, nx: -dy / len, ny: dx / len })
    }
  }
  const polygon = (width: number) => {
    const side = (sign: number) => samples.flatMap((p, i) => {
      const taper = Math.min(1, (samples.length - i) / 7)
      const w = (width + Math.sin(i * 0.43) * 0.7) * taper
      return [Math.round(p.x + p.nx * w * sign), Math.round(p.y + p.ny * w * sign)]
    })
    const right = side(-1), reversed: number[] = []
    for (let i = right.length - 2; i >= 0; i -= 2) reversed.push(right[i]!, right[i + 1]!)
    return [...side(1), ...reversed]
  }
  g.poly(polygon(9)).fill({ color: 0xb49b60, alpha: 0.45 })
  g.poly(polygon(7)).fill(0xc9af76)
  for (const [i, p] of samples.entries()) {
    if (i % 5 === 0) g.rect(Math.round(p.x + p.nx * 3), Math.round(p.y + p.ny * 3), 2, 1).fill(0xb39a65)
    if (i % 13 === 0) g.rect(Math.round(p.x - p.nx * 6), Math.round(p.y - p.ny * 6), 2, 2).fill(0x86a448)
  }
}

/** Изгородь исчезает при открытии участка, объединяя его с садом. */
function gardenFences(layer: Container, state: GameState) {
  const next = state.plots.findIndex((p) => !p.unlocked)
  if (next < 0) return
  const r = RECTS[next]!
  const fence = new Graphics(), cx = r.x + r.w / 2, y = r.y + r.h / 2 + 46
  // Только небольшая калитка у входа; границы участков не обводим.
  for (const offset of [-54, -30, 30]) {
    const x = cx + offset
    fence.rect(x, y - 12, 24, 3).rect(x, y - 5, 24, 3).fill(0x8b5a2b)
    fence.rect(x, y - 17, 3, 22).fill(0xb07a45)
  }
  fence.zIndex = y
  layer.addChild(fence)
}

/**
 * Лес: кольцом вокруг карты и в углах между полянами. Дерево не встаёт на поляну, на тропинку и туда,
 * где его крона закрыла бы поляну выше (основание — внизу спрайта, крона растёт вверх).
 */
function forest(layer: Container) {
  const step = 38
  for (let y = -EDGE + 20; y < H + EDGE; y += step) {
    for (let x = -EDGE + 10; x < W + EDGE; x += step) {
      const tx = x + (hash(x, y, 1) - 0.5) * 16, ty = y + (hash(x, y, 2) - 0.5) * 12
      if ((onPath(ty) && tx > HOME.x * CELL && tx < W - 2 * CELL) || inAnyGlade(tx, ty, 18) || inAnyGlade(tx, ty - 38, 4)) continue
      const roll = hash(x, y, 3)
      if (roll < 0.82) stand(layer, pick(ART.trees, hash(x, y, 4)), tx, ty, TREE_TINT)
      else stand(layer, ART.decor[pick(['bush-s', 'bush-white', 'grass-2', 'stump'] as const, hash(x, y, 5))], tx, ty)
    }
  }
}

/** Домик пасечника слева на Медовой поляне — якорь сцены — и мелочи у крыльца. */
function homestead(layer: Container) {
  const ox = HOME.x * CELL, oy = HOME.y * CELL
  stand(layer, ART.house, ox + 46, oy + 3.6 * CELL)
  stand(layer, ART.decor.bucket, ox + 20, oy + 4.4 * CELL)
  stand(layer, ART.decor['bush-pink'], ox + 76, oy + 4.3 * CELL)
  stand(layer, ART.decor.pot, ox + 40, oy + 6.2 * CELL)
  stand(layer, ART.decor['flowers-yellow'], ox + 14, oy + 7.3 * CELL)
  stand(layer, ART.decor.log, ox + 44, oy + 7.6 * CELL)
}

/** Закрытая поляна: густо растёт то, что обещает тема, но не на тропинке. */
function wildGlade(layer: Container, index: number) {
  const r = RECTS[index]!
  const decor = (name: DecorName, x: number, y: number) => stand(layer, ART.decor[name], x, y)
  const scatter = (step: number, put: (x: number, y: number, roll: number) => void) => {
    for (let y = r.y + step * 0.8; y < r.y + r.h; y += step) {
      for (let x = r.x + step / 2; x < r.x + r.w; x += step) {
        const wx = x + (hash(x, y, 1) - 0.5) * step * 0.7, wy = y + (hash(x, y, 2) - 0.5) * step * 0.5
        if (!onPath(wy)) put(wx, wy, hash(x, y, 3))
      }
    }
  }
  const kind = themeOf(index)
  if (kind === 'forest') {
    scatter(48, (x, y, roll) => {
      if (roll < 0.55) stand(layer, pick(ART.trees.slice(0, 2), hash(x, y, 7)), x, y + 14, TREE_TINT)
      else if (roll < 0.8) decor(pick(['bush-s', 'stump', 'mushroom', 'grass-2'] as const, hash(x, y, 8)), x, y)
    })
  } else if (kind === 'flowers') {
    scatter(41, (x, y, roll) => {
      if (roll < 0.7) decor(pick(['flowers-white', 'flowers-white', 'flowers-yellow', 'bush-white'] as const, hash(x, y, 8)), x, y)
      else if (roll < 0.85) decor('grass-1', x, y)
    })
  } else if (kind === 'hills') {
    scatter(43, (x, y, roll) => {
      if (roll < 0.25) decor(pick(['rock-big', 'rock'] as const, hash(x, y, 8)), x, y)
      else if (roll < 0.6) decor(pick(['flowers-purple', 'flowers-purple', 'bush-s', 'grass-1'] as const, hash(x, y, 8)), x, y)
    })
  } else {
    scatter(30, (x, y, roll) => {
      if (roll < 0.5) decor(pick(['grass-1', 'grass-2', 'flowers-yellow', 'bush-s'] as const, hash(x, y, 8)), x, y)
      else if (roll < 0.6) stand(layer, pick(ART.trees, hash(x, y, 7)), x, y + 12, TREE_TINT)
    })
  }
}

/** Плашка закрытой поляны в её центре: название, замок и цена, под ней — какие семена откроет. Следующая к покупке — ярче. */
function lockBadge(index: number, next: boolean): Container {
  const glade = CONFIG.glades[index]!
  const r = RECTS[index]!
  const node = new Container()
  node.position.set(Math.round(r.x + r.w / 2), Math.round(r.y + r.h / 2 - CELL / 2))
  node.alpha = next ? 1 : 0.75
  const name = new Text({ resolution: 3, text: glade.name, style: { fontFamily: FONT, fontSize: 14, fill: C.cream, stroke: { color: C.ink, width: 3 } } })
  name.anchor.set(0.5, 1)
  name.position.set(0, -16)
  const price = new Text({ resolution: 3, text: next ? `${glade.price}` : 'позже', style: { fontFamily: FONT, fontSize: 15, fill: C.cream } })
  price.anchor.set(0, 0.5)
  const w = 34 + price.width
  const g = new Graphics()
  g.roundRect(-w / 2, -13, w, 26, 7).fill({ color: 0x3b2a1c, alpha: 0.9 }).stroke({ width: 2, color: next ? 0xf3d9a4 : 0x9a8466 })
  const lx = -w / 2 + 9 // замок: дужка и корпус
  g.rect(lx + 2, -8, 6, 2).rect(lx + 1, -7, 2, 4).rect(lx + 7, -7, 2, 4).fill(0xd8d8d8)
  g.rect(lx, -4, 10, 9).fill(C.gold).rect(lx + 4, -2, 2, 3).fill(C.ink)
  price.position.set(lx + 16, 0)
  node.addChild(g, price, name)
  const seed = VARIETIES.find((v) => CONFIG.varieties[v].glade === index)
  if (seed) {
    const sub = new Text({ resolution: 3, text: `семена: ${CONFIG.varieties[seed].name.toLowerCase()}`, style: { fontFamily: FONT, fontSize: 11, fill: C.cream, stroke: { color: C.ink, width: 3 } } })
    sub.anchor.set(0.5, 0)
    sub.position.set(0, 16)
    node.addChild(sub)
  }
  return node
}

// ── декор на открытых полянах ───────────────────────────────────────────────

const PIX = { blade: 0x557f2a, bladeTip: 0xc4d96a, petals: [0xff8fb8, 0xc79cf0, 0xffe066, 0xfff7ee] }

const DECOR_BY_KIND: Record<Kind, readonly DecorName[]> = {
  meadow: ['flowers-white', 'flowers-yellow', 'grass-1', 'flowers-white', 'bush-s'],
  forest: ['grass-2', 'stump', 'mushroom', 'bush-s', 'grass-1'],
  flowers: ['flowers-white', 'flowers-yellow', 'flowers-white', 'bush-white', 'grass-1'],
  hills: ['rock', 'flowers-purple', 'grass-1', 'bush-s'],
}

/** Свободные клетки открытых полян: изредка спрайт декора, чаще — мелкие травинки и цветочки. Места построек — чистая трава. */
export function drawDecor(layer: Container, state: GameState) {
  for (const child of layer.removeChildren()) child.destroy({ children: true })
  const tufts = new Graphics()
  const sprites = new Container()
  sprites.sortableChildren = true
  layer.addChild(tufts, sprites)

  state.plots.forEach((plot, index) => {
    if (!plot.unlocked) return
    const glade = CONFIG.glades[index]!
    const kind = themeOf(index)
    for (let gy = glade.y; gy < glade.y + glade.h; gy++) {
      if (gy === PATH_ROW) continue
      for (let gx = glade.x; gx < glade.x + glade.w; gx++) {
        const x = Math.round(gx * CELL + 8 + hash(gx, gy, 1) * 16), y = Math.round(gy * CELL + 10 + hash(gx, gy, 2) * 16)
        if (inSlot(x, y) || (index === 0 && gx < glade.x + 3)) continue // слева на Медовой — двор домика
        const roll = hash(gx, gy)
        if (roll < 0.1 && gy > glade.y) {
          stand(sprites, ART.decor[pick(DECOR_BY_KIND[kind], hash(gx, gy, 3))], x, y + 6)
        } else if (roll < 0.4) {
          const px = (dx: number, dy: number, w: number, h: number, color: number) => tufts.rect(x + dx, y + dy, w, h).fill(color)
          if (hash(gx, gy, 3) < 0.6) { // пучок травы
            for (const [dx, h] of [[-3, 4], [0, 6], [3, 4]] as const) {
              px(dx, -h, 1, h, PIX.blade)
              px(dx, -h, 1, 1, PIX.bladeTip)
            }
          } else { // цветочек
            const petal = pick(PIX.petals, hash(gx, gy, 4))
            px(0, -1, 1, 4, PIX.blade)
            px(-1, -4, 3, 1, petal); px(-1, -2, 3, 1, petal); px(-2, -3, 1, 1, petal); px(2, -3, 1, 1, petal)
            px(0, -3, 1, 1, C.honey)
          }
        }
      }
    }
  })
}
