import { Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import { CONFIG } from '../game/config'
import type { BuildingType, GameState } from '../game/model'
import { allSlots, isPlotOpen, occupant } from '../game/slots'
import { ART, FONT, type DecorName } from './art'
import { grassTexture } from './ground'
import { C } from './sprites'

// Земля ленты полян: трава, тропинка по нижнему ряду, лес сверху, снизу и по краям ленты,
// закрытые поляны «дикими» по своей теме, разметка свободных мест и декор между ними.
// Всё детерминировано по координатам — не прыгает между кадрами и перезагрузками.

export const CELL = 32 // базовый тайл, px
const GW = CONFIG.gladeWidth * CELL
const GH = CONFIG.gladeHeight * CELL
const EDGE = 4 * CELL // лес вокруг ленты
const PATH_Y = (CONFIG.gladeHeight - 1) * CELL // тропинка — нижний ряд поляны
const TREE_TINT = 0xffffff // деревья уже в общей палитре — без подкраски
const WILD_TINT = 0xc4d0a4 // трава закрытых полян и леса — темнее и суше своей

type Kind = 'meadow' | 'forest' | 'flowers' | 'hills'

/** Что растёт на закрытой поляне и какой декор остаётся после покупки — по порядку полян. */
const THEME: readonly Kind[] = ['meadow', 'flowers', 'forest', 'hills', 'meadow']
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
  const count = state.plots.length
  const worldW = count * GW

  const wild = new TilingSprite({ texture: grassTexture(), width: worldW + 2 * EDGE, height: GH + 2 * EDGE })
  wild.position.set(-EDGE, -EDGE)
  wild.tilePosition.set(EDGE, EDGE)
  wild.tint = WILD_TINT
  ground.addChild(wild)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) return
    const grass = new TilingSprite({ texture: grassTexture(), width: GW, height: GH })
    grass.position.set(i * GW, 0)
    grass.tilePosition.set(-i * GW, 0) // фактура непрерывна через границы
    ground.addChild(grass)
  })

  const path = new Graphics()
  drawPath(path, -EDGE, worldW + EDGE)
  ground.addChild(path)

  const things = new Container()
  things.sortableChildren = true
  ground.addChild(things)
  forest(things, worldW)
  homestead(things)
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) wildGlade(things, i)
  })
  state.plots.forEach((plot, i) => {
    if (!plot.unlocked) ground.addChild(lockBadge(plot.id, i, i === state.plots.findIndex((p) => !p.unlocked)))
  })
}

/** Тропинка вдоль всей ленты: утоптанная земля с неровным краем и камешками. */
function drawPath(g: Graphics, from: number, to: number) {
  for (let x = from; x < to; x += 4) {
    const top = PATH_Y + 8 + Math.round(hash(x, 1) * 3), bottom = PATH_Y + CELL - 6 + Math.round(hash(x, 2) * 3)
    g.rect(x, top - 1, 4, bottom - top + 2).fill(0xa98352) // тёмная кромка
    g.rect(x, top, 4, bottom - top).fill(0xd8b77c)
    if (hash(x, 3) < 0.35) g.rect(x + 1, top + 2 + Math.round(hash(x, 4) * (bottom - top - 5)), 2, 1).fill(0xb8955f)
    if (hash(x, 5) < 0.12) g.rect(x + 1, top + 3 + Math.round(hash(x, 6) * (bottom - top - 7)), 2, 2).fill(0xece0c0)
  }
}

/** Лес вокруг ленты: опушка сверху, кусты и деревья под тропинкой, густой лес слева и справа. */
function forest(layer: Container, worldW: number) {
  const tree = (x: number, y: number, salt: number) => stand(layer, pick(ART.trees, hash(x, y, salt)), x, y, TREE_TINT)
  // опушка сверху: основания деревьев на краю поляны, кроны уходят за кадр
  for (let x = -EDGE + 14; x < worldW + EDGE; x += 34) {
    tree(x + (hash(x, 1) - 0.5) * 14, 6 + hash(x, 2) * 10, 3)
    tree(x + 17 + (hash(x, 4) - 0.5) * 14, -28 + hash(x, 5) * 12, 6)
  }
  // под тропинкой: кусты и редкие деревья
  for (let x = -EDGE + 10; x < worldW + EDGE; x += 26) {
    const y = GH + 14 + hash(x, 7) * 12
    if (hash(x, 8) < 0.3) tree(x, y + 30, 9)
    else stand(layer, ART.decor[pick(['bush-s', 'bush-white', 'grass-2', 'bush-s', 'flowers-white'] as const, hash(x, 10))], x, y)
  }
  // слева и справа от ленты — сплошной лес
  for (const [x0, x1] of [[-EDGE, -6], [worldW + 6, worldW + EDGE]] as const) {
    for (let y = 30; y < GH + 40; y += 30) {
      for (let x = x0 + 14; x < x1; x += 32) tree(x + (hash(x, y) - 0.5) * 12, y, 11)
    }
  }
}

/** Домик пасечника слева на Медовой поляне — якорь сцены — и мелочи у крыльца. */
function homestead(layer: Container) {
  stand(layer, ART.house, 46, 3.6 * CELL)
  stand(layer, ART.decor.bucket, 20, 4.4 * CELL)
  stand(layer, ART.decor['bush-pink'], 76, 4.3 * CELL)
  stand(layer, ART.decor.pot, 40, 6.2 * CELL)
  stand(layer, ART.decor['flowers-yellow'], 14, 7.3 * CELL)
  stand(layer, ART.decor.log, 44, 7.6 * CELL)
}

/** Закрытая поляна: густо растёт то, что обещает тема, но не на местах и не на тропинке. */
function wildGlade(layer: Container, index: number) {
  const ox = index * GW
  const decor = (name: DecorName, x: number, y: number) => stand(layer, ART.decor[name], x, y)
  const scatter = (step: number, put: (x: number, y: number, roll: number) => void) => {
    for (let y = step * 0.8; y < PATH_Y; y += step) {
      for (let x = step / 2; x < GW; x += step) {
        const wx = ox + x + (hash(ox + x, y, 1) - 0.5) * step * 0.7, wy = y + (hash(ox + x, y, 2) - 0.5) * step * 0.5
        put(wx, wy, hash(ox + x, y, 3))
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

/** Плашка закрытой поляны в её центре: название, замок и цена. Следующая к покупке — ярче. */
function lockBadge(id: string, index: number, next: boolean): Container {
  const glade = CONFIG.glades.find((g) => g.id === id)!
  const node = new Container()
  node.position.set(Math.round(index * GW + GW / 2), Math.round(GH / 2 - CELL / 2))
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
  return node
}

// ── свободные места и декор на открытых полянах ─────────────────────────────

const PIX = { blade: 0x557f2a, bladeTip: 0xc4d96a, petals: [0xff8fb8, 0xc79cf0, 0xffe066, 0xfff7ee] }

const DECOR_BY_KIND: Record<Kind, readonly DecorName[]> = {
  meadow: ['flowers-white', 'flowers-yellow', 'grass-1', 'flowers-white', 'bush-s'],
  forest: ['grass-2', 'stump', 'mushroom', 'bush-s', 'grass-1'],
  flowers: ['flowers-white', 'flowers-yellow', 'flowers-white', 'bush-white', 'grass-1'],
  hills: ['rock', 'flowers-purple', 'grass-1', 'bush-s'],
}

/** Разметка пустого места: по ней видно, что здесь можно построить. Координаты — объект 64×64. */
export function drawSlotMark(g: Graphics, kind: BuildingType) {
  if (kind === 'flower') { // вскопанная пустая грядка
    g.rect(4, 26, 56, 32).fill(0x6e4f33)
    g.rect(6, 28, 52, 28).fill(0x8a6844)
    for (let x = 10; x < 56; x += 8) g.rect(x, 33 + (x % 16 === 2 ? 8 : 0), 4, 2).fill(0x6e4f33).rect(x, 46, 4, 2).fill(0x6e4f33)
  } else if (kind === 'hive') { // деревянная подставка под улей
    g.rect(12, 50, 40, 6).fill(0x704b2f)
    g.rect(12, 48, 40, 4).fill(0xb0824e)
    g.rect(14, 56, 4, 5).rect(46, 56, 4, 5).fill(0x704b2f)
  } else { // каменная площадка
    for (const [x, y, w] of [[8, 46, 22], [32, 44, 24], [14, 54, 20], [36, 54, 18]] as const) {
      g.rect(x, y, w, 8).fill(0x8e8b80)
      g.rect(x, y, w, 2).fill(0xbdb9ab)
    }
  }
}

/** Свободные клетки открытых полян: изредка спрайт декора, чаще — мелкие травинки и цветочки; места — с разметкой. */
export function drawDecor(layer: Container, state: GameState) {
  for (const child of layer.removeChildren()) child.destroy({ children: true })
  const marks = new Graphics()
  const tufts = new Graphics()
  const sprites = new Container()
  sprites.sortableChildren = true
  layer.addChild(marks, tufts, sprites)

  for (const slot of allSlots()) {
    if (!isPlotOpen(state, slot.plot) || occupant(state, slot)) continue
    const mark = new Graphics()
    drawSlotMark(mark, slot.kind)
    mark.position.set(slot.x * CELL, slot.y * CELL)
    mark.alpha = 0.85
    marks.addChild(mark)
  }

  state.plots.forEach((plot, index) => {
    if (!plot.unlocked) return
    const kind = themeOf(index)
    for (let cy = 0; cy < CONFIG.gladeHeight - 1; cy++) {
      for (let cx = 0; cx < CONFIG.gladeWidth; cx++) {
        const gx = index * CONFIG.gladeWidth + cx, gy = cy
        const x = Math.round(gx * CELL + 8 + hash(gx, gy, 1) * 16), y = Math.round(gy * CELL + 10 + hash(gx, gy, 2) * 16)
        if (inSlot(x, y) || (index === 0 && cx < 3)) continue // слева на первой поляне — двор домика
        const roll = hash(gx, gy)
        if (roll < 0.1 && cy > 0) {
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

