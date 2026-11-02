import { Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import { CONFIG } from '../game/config'
import { allObjects } from '../game/grid'
import type { GameState, Plot } from '../game/model'
import { ART, type DecorName } from './art'
import { grassTexture } from './ground'
import { C } from './sprites'

// Земля: трава, лес вокруг, забор по краю своей земли, закрытые участки и декор на свободных клетках.
// Всё детерминировано по координатам — не прыгает между кадрами и перезагрузками.

export const CELL = 32 // базовый тайл, px
const PLOT = CONFIG.plotSize * CELL
const TREE_TINT = 0xbfe6b4 // деревья PixelLab желтоваты — чуть зеленее, в тон траве
const WILD_TINT = 0xc4d0a4 // трава за забором темнее и суше своей

type Kind = 'meadow' | 'forest' | 'flowers' | 'pond' | 'hills'

/** Характер участка: что растёт на нём под замком и какой декор остаётся после покупки. */
const PLOT_THEME: Record<string, { name: string; kind: Kind }> = {
  center: { name: 'Поляна', kind: 'meadow' },
  north: { name: 'Лес', kind: 'forest' },
  east: { name: 'Цветущий луг', kind: 'flowers' },
  south: { name: 'Пруд', kind: 'pond' },
  west: { name: 'Холмы', kind: 'hills' },
}
const themeOf = (id: string) => PLOT_THEME[id] ?? PLOT_THEME.center!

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

// ── участки ─────────────────────────────────────────────────────────────────

export function drawPlots(ground: Container, state: GameState) {
  for (const child of ground.removeChildren()) child.destroy({ children: true })
  const xs = state.plots.map((p) => p.x), ys = state.plots.map((p) => p.y)
  const minX = Math.min(...xs) - 1, maxX = Math.max(...xs) + 1, minY = Math.min(...ys) - 1, maxY = Math.max(...ys) + 1

  // дикая трава под всем миром, своя земля поверх
  const wild = new TilingSprite({ texture: grassTexture(), width: (maxX - minX + 1) * PLOT, height: (maxY - minY + 1) * PLOT })
  wild.position.set(minX * PLOT, minY * PLOT)
  wild.tilePosition.set(-minX * PLOT, -minY * PLOT)
  wild.tint = WILD_TINT
  ground.addChild(wild)
  const plotAt = (x: number, y: number) => state.plots.find((p) => p.x === x && p.y === y)
  for (const plot of state.plots) {
    if (!plot.unlocked) continue
    const grass = new TilingSprite({ texture: grassTexture(), width: PLOT, height: PLOT })
    grass.position.set(plot.x * PLOT, plot.y * PLOT)
    grass.tilePosition.set(-plot.x * PLOT, -plot.y * PLOT) // фактура непрерывна через границы
    ground.addChild(grass)
  }

  const things = new Container()
  things.sortableChildren = true
  const water = new Graphics() // пруд — под всеми спрайтами
  ground.addChild(water, things)
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const plot = plotAt(px, py)
      if (plot?.unlocked) continue
      wildPlot(things, water, px, py, plot ? themeOf(plot.id).kind : 'forest', focusOf(px, py))
    }
  }
  for (const plot of state.plots) if (plot.unlocked) fence(things, plot, (x, y) => plotAt(x, y)?.unlocked ?? false)
  for (const plot of state.plots) if (!plot.unlocked) ground.addChild(lockBadge(plot))
}

/** Камера видит только край закрытого участка у своей земли — туда и тянем главное. */
const focusOf = (px: number, py: number) => ({
  x: px * PLOT + PLOT / 2 - Math.sign(px) * 2.2 * CELL,
  y: py * PLOT + PLOT / 2 - Math.sign(py) * 2.2 * CELL,
})

/** Закрытый участок или лес за краем мира: густо растёт то, что обещает тема. */
function wildPlot(layer: Container, water: Graphics, px: number, py: number, kind: Kind, focus: { x: number; y: number }) {
  const ox = px * PLOT, oy = py * PLOT
  const r = (i: number, salt: number) => hash(px * 97 + i, py * 61 + i * 13, salt)
  const decor = (name: DecorName, x: number, y: number) => stand(layer, ART.decor[name], x, y)
  // сетка с разбросом: шаг — по размеру того, что растёт
  const scatter = (step: number, put: (x: number, y: number, roll: number, i: number) => void) => {
    let i = 0
    for (let y = step / 2; y < PLOT; y += step) {
      for (let x = step / 2; x < PLOT; x += step, i++) put(ox + x + (r(i, 1) - 0.5) * step * 0.7, oy + y + (r(i, 2) - 0.5) * step * 0.6, r(i, 3), i)
    }
  }

  if (kind === 'forest') {
    scatter(38, (x, y, roll) => {
      if (roll < 0.82) stand(layer, pick(ART.trees.slice(0, 4), r(x, 7)), x, y + 12, TREE_TINT)
      else decor(pick(['bush-s', 'stump', 'mushroom', 'grass-2'] as const, r(x, 8)), x, y)
    })
  } else if (kind === 'flowers') {
    scatter(26, (x, y, roll) => {
      if (roll < 0.75) decor(pick(['flowers-purple', 'flowers-white', 'flowers-yellow', 'bush-pink', 'bush-white'] as const, r(x, 8)), x, y)
      else if (roll < 0.8) stand(layer, ART.trees[4]!, x, y + 10, TREE_TINT)
      else decor('grass-1', x, y)
    })
  } else if (kind === 'hills') {
    scatter(34, (x, y, roll) => {
      if (roll < 0.3) decor(pick(['rock-big', 'rock'] as const, r(x, 8)), x, y)
      else if (roll < 0.55) decor(pick(['bush-s', 'grass-1', 'grass-2'] as const, r(x, 8)), x, y)
      else if (roll < 0.7) stand(layer, pick(ART.trees, r(x, 7)), x, y + 10, TREE_TINT)
    })
  } else if (kind === 'pond') {
    const rx = PLOT * 0.34, ry = PLOT * 0.22
    water.ellipse(focus.x, focus.y + 4, rx + 3, ry + 3).fill(0x6b5a34) // берег
    water.ellipse(focus.x, focus.y, rx, ry).fill(0x4a8fd0)
    water.ellipse(focus.x, focus.y - 2, rx - 6, ry - 6).fill(0x5aa2dc)
    for (let i = 0; i < 6; i++) water.rect(Math.round(focus.x - rx * 0.6 + r(i, 4) * rx * 1.2), Math.round(focus.y - ry * 0.5 + r(i, 5) * ry), 6 + Math.round(r(i, 6) * 8), 1).fill(0xbfe6ff) // блики
    scatter(30, (x, y, roll) => {
      if (((x - focus.x) / (rx + 14)) ** 2 + ((y - focus.y) / (ry + 14)) ** 2 < 1) return // в воде ничего не растёт
      if (roll < 0.45) decor(pick(['grass-1', 'grass-2', 'rock'] as const, r(x, 8)), x, y)
      else if (roll < 0.6) stand(layer, pick(ART.trees, r(x, 7)), x, y + 10, TREE_TINT)
    })
  }
}

/** Забор по краю своей земли: жерди вдоль горизонтали, столбики вдоль вертикали. */
function fence(layer: Container, plot: Plot, open: (x: number, y: number) => boolean) {
  const ox = plot.x * PLOT, oy = plot.y * PLOT
  const STEP = 21
  const row = (y: number) => {
    for (let x = 0; x < PLOT; x += STEP) {
      const s = stand(layer, ART.fence, ox + x + 15, y + 2)
      s.zIndex = y + 1000 // забор поверх деревьев у самого края
    }
  }
  const column = (x: number) => {
    const rail = new Graphics()
    rail.rect(x - 1, oy, 3, PLOT).fill(0x8b5a2b).rect(x - 1, oy, 1, PLOT).fill(0x5c3a1e)
    rail.zIndex = oy - 1
    layer.addChild(rail)
    for (let y = 16; y <= PLOT; y += 16) stand(layer, ART.fencePost, x, oy + y).zIndex = oy + y + 1000
  }
  if (!open(plot.x, plot.y - 1)) row(oy)
  if (!open(plot.x, plot.y + 1)) row(oy + PLOT)
  if (!open(plot.x - 1, plot.y)) column(ox)
  if (!open(plot.x + 1, plot.y)) column(ox + PLOT)
}

/** Плашка закрытого участка: название и замок с ценой. */
function lockBadge(plot: Plot): Container {
  const node = new Container()
  const { x, y } = focusOf(plot.x, plot.y)
  node.position.set(Math.round(x), Math.round(y))
  const name = new Text({
    text: themeOf(plot.id).name,
    style: { fontFamily: 'monospace', fontSize: 12, fontWeight: 'bold', fill: C.cream, stroke: { color: C.ink, width: 3 } },
  })
  name.anchor.set(0.5, 1)
  name.position.set(0, -14)
  const price = new Text({ text: `${CONFIG.plotPrices[plot.id] ?? 0}`, style: { fontFamily: 'monospace', fontSize: 13, fontWeight: 'bold', fill: C.cream } })
  price.anchor.set(0, 0.5)
  const w = 30 + price.width
  const g = new Graphics()
  g.roundRect(-w / 2, -11, w, 22, 6).fill({ color: 0x3b2a1c, alpha: 0.88 }).stroke({ width: 2, color: 0xf3d9a4 })
  // замок: дужка и корпус
  const lx = -w / 2 + 8
  g.rect(lx + 2, -7, 6, 2).rect(lx + 1, -6, 2, 4).rect(lx + 7, -6, 2, 4).fill(0xd8d8d8)
  g.rect(lx, -3, 10, 8).fill(C.gold).rect(lx + 4, -1, 2, 3).fill(C.ink)
  price.position.set(lx + 15, 0)
  node.addChild(g, price, name)
  return node
}

// ── декор на своей земле ────────────────────────────────────────────────────

const PIX = { blade: 0x557f2a, bladeTip: 0xc4d96a, petals: [0xff8fb8, 0xc79cf0, 0xffe066, 0xfff7ee] }

const DECOR_BY_KIND: Record<Kind, readonly DecorName[]> = {
  meadow: ['flowers-white', 'flowers-yellow', 'grass-1', 'flowers-white', 'bush-s'],
  forest: ['grass-2', 'stump', 'mushroom', 'bush-s', 'grass-1'],
  flowers: ['flowers-purple', 'flowers-white', 'flowers-yellow', 'bush-pink', 'grass-1'],
  pond: ['grass-1', 'grass-2', 'rock', 'flowers-white'],
  hills: ['rock', 'rock-big', 'grass-1', 'bush-s'],
}

/** Свободные клетки своей земли: изредка спрайт декора, чаще — мелкие пиксельные травинки и цветочки. */
export function drawDecor(layer: Container, state: GameState) {
  for (const child of layer.removeChildren()) child.destroy({ children: true })
  const tufts = new Graphics()
  const sprites = new Container()
  sprites.sortableChildren = true
  layer.addChild(tufts, sprites)
  const busy = new Set<string>()
  for (const o of allObjects(state)) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) busy.add(`${o.x + dx},${o.y + dy}`)

  for (const plot of state.plots) {
    if (!plot.unlocked) continue
    const kind = themeOf(plot.id).kind
    for (let cy = 0; cy < CONFIG.plotSize; cy++) {
      for (let cx = 0; cx < CONFIG.plotSize; cx++) {
        const gx = plot.x * CONFIG.plotSize + cx, gy = plot.y * CONFIG.plotSize + cy
        if (busy.has(`${gx},${gy}`)) continue
        const roll = hash(gx, gy)
        const x = Math.round(gx * CELL + 8 + hash(gx, gy, 1) * 16), y = Math.round(gy * CELL + 10 + hash(gx, gy, 2) * 16)
        const edge = cy === 0 || cy === CONFIG.plotSize - 1 // у забора — только мелочь, чтобы не перекрывать жерди
        if (roll < 0.06 && !edge) {
          stand(sprites, ART.decor[pick(DECOR_BY_KIND[kind], hash(gx, gy, 3))], x, y + 6)
        } else if (roll < 0.36) {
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
  }
}
