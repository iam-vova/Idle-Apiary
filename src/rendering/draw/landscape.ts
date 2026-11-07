import { Container, Graphics, Rectangle, Sprite, Text, TilingSprite, type Texture, type Renderer } from 'pixi.js'
import { CONFIG, VARIETIES } from '../../game/model/config'
import type { GameState } from '../../game/model/state'
import { allSlots } from '../../game/world/slots'
import { ART, FONT, type DecorName } from './art'
import { grassTexture } from './ground'
import { C } from './sprites'

// Земля пасеки — один нарисованный двор (assets/art/yard.png, PixelLab по подмалёвку раскладки): домик,
// дорожки, изгороди, трава со светом и тенью, лес по краям. Места построек на нём — пустая трава.
// Закрытые уголки двора поверх картинки зарастают по своей теме (лаванда, гречиха) и подписаны замком.
// За краем картинки — дальний лес и дикая трава: при любом соотношении сторон экрана пустоты нет.
// Всё детерминировано по координатам — не прыгает между кадрами и перезагрузками.

export const CELL = 32 // базовый тайл, px
const W = CONFIG.world.w * CELL
const H = CONFIG.world.h * CELL
const FAR = 80 * CELL // дикая трава за лесом
const WILD_TINT = 0xc4d0a4 // трава за краем двора — темнее и суше

type Rect = { x: number; y: number; w: number; h: number }
/** Прямоугольник поляны в пикселях мира. */
export const gladeRect = (index: number): Rect => {
  const g = CONFIG.glades[index]!
  return { x: g.x * CELL, y: g.y * CELL, w: g.w * CELL, h: g.h * CELL }
}
const RECTS = CONFIG.glades.map((_, i) => gladeRect(i))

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

/** Места построек с полями — заросли закрытого уголка гуще всего именно там, где потом встанут ульи и грядки. */
const SLOT_RECTS = allSlots().map((s) => ({ plot: s.plot, x0: s.x * CELL, y0: s.y * CELL, x1: (s.x + 2) * CELL, y1: (s.y + 2) * CELL }))

// ── двор ─────────────────────────────────────────────────────────────────────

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
  ground.addChild(new Sprite(ART.yard))

  const things = new Container()
  things.sortableChildren = true
  ground.addChild(things)
  const next = state.plots.findIndex((p) => !p.unlocked)
  state.plots.forEach((plot, i) => {
    if (plot.unlocked) return
    overgrowth(ground, things, i)
    ground.addChild(lockBadge(i, i === next))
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

/** Что растёт в закрытом уголке — обещание его сорта: лаванда, гречиха. */
const OVERGROWTH: Record<string, readonly DecorName[]> = {
  g1: ['flowers-purple', 'flowers-purple', 'bush-s', 'grass-2', 'flowers-purple', 'grass-1'],
  g2: ['flowers-white', 'flowers-white', 'bush-white', 'grass-2', 'flowers-yellow', 'grass-1'],
}

/** Закрытый уголок: трава притенена, густые заросли по теме — плотнее на будущих местах построек. */
function overgrowth(ground: Container, layer: Container, index: number) {
  const r = RECTS[index]!
  const id = CONFIG.glades[index]!.id
  ground.addChild(new Graphics().rect(r.x, r.y, r.w, r.h).fill({ color: 0x23361a, alpha: 0.28 }))
  const names = OVERGROWTH[id] ?? OVERGROWTH.g1!
  const step = 22
  for (let y = r.y + 14; y < r.y + r.h + 4; y += step * 0.7) {
    for (let x = r.x + 8; x < r.x + r.w; x += step) {
      const px = x + (hash(x, y, 1) - 0.5) * step * 0.8, py = y + (hash(x, y, 2) - 0.5) * step * 0.5
      const onSlot = SLOT_RECTS.some((s) => s.plot === id && px > s.x0 && px < s.x1 && py > s.y0 && py < s.y1 + 6)
      if (!onSlot && hash(x, y, 3) < 0.35) continue
      stand(layer, ART.decor[pick(names, hash(x, y, 4))], px, py)
    }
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
