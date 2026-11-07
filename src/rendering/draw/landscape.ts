import { Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import { CONFIG, VARIETIES } from '../../game/model/config'
import type { GameState } from '../../game/model/state'
import { allSlots } from '../../game/world/slots'
import { ART, FONT, type DecorName } from './art'
import { grassTexture } from './ground'
import { C } from './sprites'

// Земля пасеки: поляны крестом вокруг дома, лес в углах между ними и кольцом вокруг карты, тропинка через всю
// карту по нижнему ряду дома, закрытые поляны «дикими» по своей теме, декор на открытых.
// За лесом — дикая трава далеко во все стороны: при любом зуме края карты не видно пустыми.
// Всё детерминировано по координатам — не прыгает между кадрами и перезагрузками.

export const CELL = 32 // базовый тайл, px
const W = CONFIG.world.w * CELL
const H = CONFIG.world.h * CELL
const EDGE = 5 * CELL // лес вокруг карты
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

// ── поляны ───────────────────────────────────────────────────────────────────

export function drawPlots(ground: Container, state: GameState) {
  for (const child of ground.removeChildren()) child.destroy({ children: true })

  const wild = new TilingSprite({ texture: grassTexture(), width: W + 2 * FAR, height: H + 2 * FAR })
  wild.position.set(-FAR, -FAR)
  wild.tilePosition.set(FAR, FAR)
  wild.tint = WILD_TINT
  ground.addChild(wild)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) return
    const r = RECTS[i]!
    const grass = new TilingSprite({ texture: grassTexture(), width: r.w, height: r.h })
    grass.position.set(r.x, r.y)
    grass.tilePosition.set(-r.x, -r.y) // фактура непрерывна через границы
    ground.addChild(grass)
  })

  const path = new Graphics()
  drawPath(path, -EDGE, W + EDGE)
  ground.addChild(path)

  const things = new Container()
  things.sortableChildren = true
  ground.addChild(things)
  forest(things)
  homestead(things)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) wildGlade(things, i)
  })
  const next = state.plots.findIndex((p) => !p.unlocked)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) ground.addChild(lockBadge(i, i === next))
  })
}

/** Тропинка через всю карту: утоптанная земля с неровным краем и камешками. */
function drawPath(g: Graphics, from: number, to: number) {
  for (let x = from; x < to; x += 4) {
    const top = PATH_Y + 8 + Math.round(hash(x, 1) * 3), bottom = PATH_Y + CELL - 6 + Math.round(hash(x, 2) * 3)
    g.rect(x, top - 1, 4, bottom - top + 2).fill(0xa98352) // тёмная кромка
    g.rect(x, top, 4, bottom - top).fill(0xd8b77c)
    if (hash(x, 3) < 0.35) g.rect(x + 1, top + 2 + Math.round(hash(x, 4) * (bottom - top - 5)), 2, 1).fill(0xb8955f)
    if (hash(x, 5) < 0.12) g.rect(x + 1, top + 3 + Math.round(hash(x, 6) * (bottom - top - 7)), 2, 2).fill(0xece0c0)
  }
}

/**
 * Лес: кольцом вокруг карты и в углах между полянами. Дерево не встаёт на поляну, на тропинку и туда,
 * где его крона закрыла бы поляну выше (основание — внизу спрайта, крона растёт вверх).
 */
function forest(layer: Container) {
  const step = 30
  for (let y = -EDGE + 20; y < H + EDGE; y += step) {
    for (let x = -EDGE + 10; x < W + EDGE; x += step) {
      const tx = x + (hash(x, y, 1) - 0.5) * 16, ty = y + (hash(x, y, 2) - 0.5) * 12
      if (onPath(ty) || inAnyGlade(tx, ty, 10) || inAnyGlade(tx, ty - 72, 6)) continue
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
    scatter(40, (x, y, roll) => {
      if (roll < 0.55) stand(layer, pick(ART.trees.slice(0, 2), hash(x, y, 7)), x, y + 14, TREE_TINT)
      else if (roll < 0.8) decor(pick(['bush-s', 'stump', 'mushroom', 'grass-2'] as const, hash(x, y, 8)), x, y)
    })
  } else if (kind === 'flowers') {
    scatter(28, (x, y, roll) => {
      if (roll < 0.7) decor(pick(['flowers-white', 'flowers-white', 'flowers-yellow', 'bush-white'] as const, hash(x, y, 8)), x, y)
      else if (roll < 0.85) decor('grass-1', x, y)
    })
  } else if (kind === 'hills') {
    scatter(32, (x, y, roll) => {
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
