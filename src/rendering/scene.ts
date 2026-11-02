import { Application, Container, Graphics, Text } from 'pixi.js'
import { CONFIG } from '../game/config'
import { allObjects, centerOf } from '../game/grid'
import type { Bee, BuildingType, FlowerBed, GameState, GridObject, Hive, Point } from '../game/model'
import { beeStateDuration } from '../game/simulation'

// Read-only отрисовка GameState. Сцена ничего не пишет в state и не знает о командах:
// подсветку, ghost и выделение ей передаёт интерфейс в Overlay.
// Временная векторная графика: силуэты и цвета по мини-гайду, спрайты заменят её позже.

export const CELL = 32 // базовый тайл, px

const C = {
  grassA: 0x8fd05a, grassB: 0x84c652, lockedEdge: 0x2f4f26,
  ink: 0x2b1d14, wood: 0x8b5a2b, woodDark: 0x5c3a1e, honey: 0xf0a020, honeyDark: 0xc06a1e, gold: 0xffcc33,
  soil: 0x6b4423, stem: 0x4a9a3a, metal: 0x7a7088, metalLight: 0xc2c3c7, red: 0xe8504a, cream: 0xfff1e8,
  petals: [0xc79cf0, 0xfff1e8, 0xe8504a, 0x8a5cc8],
}

type ObjectView = { root: Container; dynamic: Graphics; key: string }

/** Состояние интерфейса, которое нужно нарисовать поверх мира. Всё в клетках. */
export interface Overlay {
  hover: Point | null
  ghost: { type: BuildingType; x: number; y: number; valid: boolean } | null
  selection: { kind: 'object'; id: number } | { kind: 'plot'; id: string } | null
}

export function createScene(app: Application) {
  const camera = new Container()
  const ground = new Container()
  const world = new Container({ sortableChildren: true }) // объекты и пчёлы, zIndex по основанию
  const overlay = new Container()
  const hoverMark = new Graphics()
  const selectionMark = new Graphics()
  const ghost = new Container()
  const popups = new Container()
  const popupBorn = new Map<Text, number>()
  overlay.addChild(hoverMark, selectionMark, ghost, popups)
  const decor = new Graphics()
  camera.addChild(ground, decor, world, overlay)
  let decorKey = ''
  app.stage.addChild(camera)
  let ghostKey = ''

  const objectViews = new Map<number, ObjectView>()
  const beeViews = new Map<number, Graphics>()
  let plotsKey = ''

  function render(state: GameState, nowMs: number, ui: Overlay) {
    if (plotsKey !== (plotsKey = state.plots.map((p) => +p.unlocked).join(''))) drawPlots(ground, state)
    const layout = plotsKey + allObjects(state).map((o) => `${o.x},${o.y}`).join(';')
    if (decorKey !== layout) {
      decorKey = layout
      drawDecor(decor, state)
    }
    fitCamera(camera, app, state)

    // Время внутри текущего тика: геймплей шагает по 0.2 с, а полёт рисуем плавно.
    const extra = Math.min(Math.max(nowMs - state.lastUpdatedAt, 0), CONFIG.simulationDtMs) / 1000
    const seen = new Set<number>()

    for (const hive of state.hives) {
      seen.add(hive.id)
      const harvestable = !state.shop && hive.honey > 0
      syncObject(world, objectViews, hive, drawHive, (g) => drawFrames(g, hive.honey, harvestable), `${hive.honey}:${harvestable}`)
    }
    for (const flower of state.flowers) {
      seen.add(flower.id)
      const bloom = Math.ceil((9 * flower.nectar) / CONFIG.flowerCapacity)
      const wet = flower.water > 0
      syncObject(world, objectViews, flower, drawFlowerBed, (g) => drawBlooms(g, bloom, wet), `${bloom}:${wet}`)
    }
    const working = state.hives.some((h) => h.processingProgress !== null)
    if (state.extractor) {
      seen.add(state.extractor.id)
      syncObject(world, objectViews, state.extractor, drawExtractor, (g) => drawExtractorHandle(g, working ? nowMs : 0), `${working ? nowMs : 0}`)
    }
    if (state.shop) {
      seen.add(state.shop.id)
      syncObject(world, objectViews, state.shop, drawShop, () => {}, '')
    }
    removeMissing(world, objectViews, seen, (v) => v.root)

    const hives = new Map(state.hives.map((h) => [h.id, h]))
    const flowers = new Map(state.flowers.map((f) => [f.id, f]))
    seen.clear()
    for (const bee of state.bees) {
      seen.add(bee.id)
      let view = beeViews.get(bee.id)
      if (!view) {
        view = drawBee()
        beeViews.set(bee.id, view)
        world.addChild(view)
      }
      const hive = hives.get(bee.hiveId)!
      const flower = bee.targetFlowerId === null ? undefined : flowers.get(bee.targetFlowerId)
      const p = beePosition(bee, hive, flower, extra, nowMs)
      const bob = Math.sin(nowMs / 90 + bee.id) * 1.5
      view.position.set(p.x * CELL, p.y * CELL + bob)
      view.zIndex = p.y * CELL + CELL // чуть «выше» земли в точке, где летит
      const dx = beeHeading(bee, hive, flower)
      if (dx !== 0) view.scale.x = dx > 0 ? 1 : -1
    }
    removeMissing(world, beeViews, seen, (v) => v)

    drawHover(hoverMark, ui)
    drawSelection(selectionMark, state, ui, nowMs)
    const key = ui.ghost ? `${ui.ghost.type}:${ui.ghost.valid}` : ''
    if (key !== ghostKey) {
      ghostKey = key
      for (const child of ghost.removeChildren()) child.destroy({ children: true })
      if (ui.ghost) ghost.addChild(drawGhost(ui.ghost.type, ui.ghost.valid))
    }
    if (ui.ghost) ghost.position.set(ui.ghost.x * CELL, ui.ghost.y * CELL)

    for (const [label, born] of popupBorn) {
      const age = (nowMs - born) / 1000
      if (age >= 1) {
        popupBorn.delete(label)
        label.destroy()
        continue
      }
      label.y -= 0.5
      label.alpha = 1 - age * age
    }
  }

  /** Экранные координаты (px канваса) → клетки мира, дробные. */
  function screenToCell(px: number, py: number): Point {
    return {
      x: (px - camera.position.x) / camera.scale.x / CELL,
      y: (py - camera.position.y) / camera.scale.y / CELL,
    }
  }

  /** Всплывающий текст над точкой мира (клетки): «+15», «Полито». Чисто визуально, state не трогает. */
  function popup(text: string, at: Point, nowMs: number) {
    const label = new Text({
      text,
      style: { fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold', fill: C.gold, stroke: { color: C.ink, width: 4 } },
    })
    label.anchor.set(0.5, 1)
    label.position.set(at.x * CELL, at.y * CELL)
    popups.addChild(label)
    popupBorn.set(label, nowMs)
  }

  return { render, screenToCell, popup, destroy: () => camera.destroy({ children: true }) }
}

// ── позиции пчёл ─────────────────────────────────────────────────────────────

function beePosition(bee: Bee, hive: Hive, flower: FlowerBed | undefined, extra: number, nowMs: number): Point {
  const lerp = (a: Point, b: Point, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
  const duration = beeStateDuration(bee, hive, flower)
  const k = duration > 0 ? Math.min(1, (bee.progress + extra) / duration) : 1

  switch (bee.state) {
    case 'FlyingToFlower': return lerp(bee.legFrom!, centerOf(flower!), k)
    case 'Returning': return lerp(bee.legFrom!, centerOf(hive), k)
    case 'Collecting': { // кружит над цветником
      const c = centerOf(flower!)
      const a = nowMs / 400 + bee.id * 2.1
      return { x: c.x + Math.cos(a) * 0.45, y: c.y + Math.sin(a * 1.3) * 0.3 }
    }
    case 'Idle': { // ждёт у летка
      const c = centerOf(hive)
      const a = nowMs / 600 + bee.id
      return { x: c.x + Math.cos(a) * 0.6, y: c.y + 0.6 + Math.sin(a) * 0.15 }
    }
  }
}

function beeHeading(bee: Bee, hive: Hive, flower: FlowerBed | undefined): number {
  if (bee.state === 'FlyingToFlower') return centerOf(flower!).x - bee.legFrom!.x
  if (bee.state === 'Returning') return centerOf(hive).x - bee.legFrom!.x
  return 0
}

// ── объекты ──────────────────────────────────────────────────────────────────

function syncObject(
  world: Container, views: Map<number, ObjectView>, o: GridObject,
  drawStatic: (g: Graphics) => void, drawDynamic: (g: Graphics) => void, key: string,
) {
  let view = views.get(o.id)
  if (!view) {
    const root = new Container()
    const base = new Graphics()
    drawStatic(base)
    const dynamic = new Graphics()
    root.addChild(base, dynamic)
    world.addChild(root)
    view = { root, dynamic, key: '\0' }
    views.set(o.id, view)
  }
  view.root.position.set(o.x * CELL, o.y * CELL)
  view.root.zIndex = (o.y + 2) * CELL // основание объекта 2×2
  if (view.key !== key) {
    view.key = key
    view.dynamic.clear()
    drawDynamic(view.dynamic)
  }
}

function removeMissing<V>(world: Container, views: Map<number, V>, seen: Set<number>, nodeOf: (v: V) => Container) {
  for (const [id, view] of views) {
    if (seen.has(id)) continue
    const node = nodeOf(view)
    world.removeChild(node)
    node.destroy({ children: true })
    views.delete(id)
  }
}

const shadow = (g: Graphics, w = 26) => g.ellipse(32, 59, w, 5).fill({ color: 0x000000, alpha: 0.18 })

function drawHive(g: Graphics) {
  shadow(g)
  g.rect(12, 52, 40, 6).fill(C.woodDark)
  g.rect(10, 24, 44, 30).fill(C.honey).stroke({ width: 2, color: C.ink })
  g.rect(11, 32, 42, 3).fill(C.honeyDark)
  g.rect(11, 42, 42, 3).fill(C.honeyDark)
  g.poly([4, 26, 32, 6, 60, 26]).fill(C.wood).stroke({ width: 2, color: C.ink })
  g.rect(26, 46, 12, 5).fill(C.ink) // леток
}

/** Медовые рамки под ульем: каждая — honeyPerFrame мёда. Значок над крышей — «можно собрать». */
function drawFrames(g: Graphics, honey: number, harvestable: boolean) {
  const frames = CONFIG.hiveHoneyCapacity / CONFIG.honeyPerFrame
  const w = 8
  for (let i = 0; i < frames; i++) {
    const x = 10 + i * (w + 1)
    const fill = Math.min(1, Math.max(0, (honey - i * CONFIG.honeyPerFrame) / CONFIG.honeyPerFrame))
    g.rect(x, 59, w, 8).fill(C.woodDark)
    if (fill > 0) g.rect(x + 1, 60 + 6 * (1 - fill), w - 2, 6 * fill).fill(fill >= 1 ? C.gold : C.honey)
  }
  if (harvestable) {
    g.circle(54, 6, 8).fill(C.cream).stroke({ width: 2, color: C.ink })
    g.poly([54, 1, 58.5, 3.5, 58.5, 8.5, 54, 11, 49.5, 8.5, 49.5, 3.5]).fill(C.gold).stroke({ width: 1, color: C.honeyDark })
  }
}

const BLOOM_SPOTS = [[16, 20], [32, 18], [48, 20], [14, 34], [32, 34], [50, 34], [18, 48], [32, 50], [46, 48]]

function drawFlowerBed(g: Graphics) {
  shadow(g, 28)
  g.roundRect(4, 10, 56, 48, 8).fill(C.soil).stroke({ width: 2, color: C.ink })
}

function drawBlooms(g: Graphics, bloom: number, wet: boolean) {
  if (wet) { // мокрая земля и капли — цветник полит
    g.roundRect(6, 12, 52, 44, 7).fill({ color: 0x1e3a6a, alpha: 0.5 })
    for (const [x, y] of [[9, 54], [57, 15], [55, 54], [8, 16]]) g.ellipse(x!, y!, 3, 4).fill(0x8fd8ff).stroke({ width: 1, color: 0x3a7ad0 })
  }
  BLOOM_SPOTS.forEach(([x, y], i) => {
    g.rect(x! - 1, y!, 2, 7).fill(C.stem)
    if (i < bloom) {
      g.circle(x!, y!, 5).fill(C.petals[i % C.petals.length]!).stroke({ width: 1, color: C.ink })
      g.circle(x!, y!, 2).fill(C.gold)
    } else {
      g.circle(x!, y! + 1, 2.5).fill(C.stem) // отцвёл — нектар восстанавливается
    }
  })
}

function drawExtractor(g: Graphics) {
  shadow(g)
  g.circle(32, 34, 22).fill(C.metal).stroke({ width: 2, color: C.ink })
  g.circle(32, 34, 13).fill(C.metalLight).stroke({ width: 2, color: C.ink })
}

function drawExtractorHandle(g: Graphics, t: number) {
  const a = t / 250
  g.moveTo(32, 34).lineTo(32 + Math.cos(a) * 11, 34 + Math.sin(a) * 11).stroke({ width: 3, color: C.woodDark })
}

function drawShop(g: Graphics) {
  shadow(g, 28)
  g.rect(8, 22, 4, 34).fill(C.woodDark)
  g.rect(52, 22, 4, 34).fill(C.woodDark)
  g.rect(6, 34, 52, 22).fill(C.wood).stroke({ width: 2, color: C.ink })
  for (let i = 0; i < 6; i++) g.rect(4 + i * 9.33, 12, 9.33, 12).fill(i % 2 ? C.cream : C.red)
  g.rect(4, 12, 56, 12).stroke({ width: 2, color: C.ink })
  for (const x of [14, 26, 38]) g.rect(x, 28, 8, 8).fill(C.gold).stroke({ width: 1, color: C.ink })
}

function drawBee(): Graphics {
  const g = new Graphics()
  g.ellipse(-1, -5, 3.5, 2.5).fill({ color: C.cream, alpha: 0.9 }) // крыло
  g.ellipse(0, 0, 6, 4).fill(C.gold).stroke({ width: 1.5, color: C.ink })
  g.rect(-2.5, -3.5, 2, 7).fill(C.ink)
  g.rect(1, -3.5, 1.5, 7).fill(C.ink)
  g.circle(5.5, -0.5, 1).fill(C.ink) // глаз — по направлению полёта
  return g
}

// ── интерфейс поверх мира ────────────────────────────────────────────────────

const STATIC_DRAW: Record<BuildingType, (g: Graphics) => void> = {
  hive: drawHive,
  flower: (g) => { drawFlowerBed(g); drawBlooms(g, BLOOM_SPOTS.length, false) },
  extractor: drawExtractor,
  shop: drawShop,
}

function drawGhost(type: BuildingType, valid: boolean): Container {
  const node = new Container()
  const frame = new Graphics()
  const color = valid ? 0x3ad06a : C.red
  frame.rect(0, 0, 2 * CELL, 2 * CELL).fill({ color, alpha: 0.3 }).stroke({ width: 3, color })
  const body = new Graphics()
  STATIC_DRAW[type](body)
  body.alpha = 0.6
  node.addChild(frame, body)
  return node
}

function drawHover(g: Graphics, ui: Overlay) {
  g.clear()
  if (!ui.hover || ui.ghost) return
  g.rect(Math.floor(ui.hover.x) * CELL, Math.floor(ui.hover.y) * CELL, CELL, CELL)
    .fill({ color: C.cream, alpha: 0.18 }).stroke({ width: 2, color: C.cream, alpha: 0.6 })
}

function drawSelection(g: Graphics, state: GameState, ui: Overlay, nowMs: number) {
  g.clear()
  const sel = ui.selection
  if (!sel) return
  const pulse = 0.65 + Math.sin(nowMs / 200) * 0.35
  if (sel.kind === 'object') {
    const o = allObjects(state).find((x) => x.id === sel.id)
    if (o) g.roundRect(o.x * CELL - 3, o.y * CELL - 3, 2 * CELL + 6, 2 * CELL + 6, 6).stroke({ width: 3, color: C.gold, alpha: pulse })
  } else {
    const plot = state.plots.find((p) => p.id === sel.id)
    const size = CONFIG.plotSize * CELL
    if (plot) g.rect(plot.x * size + 4, plot.y * size + 4, size - 8, size - 8).stroke({ width: 4, color: C.gold, alpha: pulse })
  }
}

// ── земля и камера ───────────────────────────────────────────────────────────

/** Характер участка: пейзаж под замком и декор на его свободных клетках после покупки. */
const PLOT_THEME: Record<string, { name: string; kind: 'meadow' | 'forest' | 'flowers' | 'pond' | 'hills' }> = {
  center: { name: 'Поляна', kind: 'meadow' },
  north: { name: 'Лес', kind: 'forest' },
  east: { name: 'Цветущий луг', kind: 'flowers' },
  south: { name: 'Пруд', kind: 'pond' },
  west: { name: 'Холмы', kind: 'hills' },
}
const themeOf = (id: string) => PLOT_THEME[id] ?? PLOT_THEME.center!

/** Детерминированный «случай» по координатам: декор не прыгает между кадрами и перезагрузками. */
function hash(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function drawPlots(ground: Container, state: GameState) {
  for (const child of ground.removeChildren()) child.destroy({ children: true })
  const size = CONFIG.plotSize * CELL

  for (const plot of state.plots) {
    const node = new Container()
    node.position.set(plot.x * size, plot.y * size)
    const g = new Graphics()
    node.addChild(g)
    for (let cy = 0; cy < CONFIG.plotSize; cy++) {
      for (let cx = 0; cx < CONFIG.plotSize; cx++) {
        g.rect(cx * CELL, cy * CELL, CELL, CELL).fill((cx + cy) % 2 ? C.grassA : C.grassB)
      }
    }
    if (!plot.unlocked) {
      const theme = themeOf(plot.id)
      // камера видит только край закрытого участка, обращённый к открытой земле — туда и тянем главное
      const focus = { x: size / 2 - Math.sign(plot.x) * 2.2 * CELL, y: size / 2 - Math.sign(plot.y) * 2.2 * CELL }
      drawLandscape(g, theme.kind, plot.x, plot.y, size, focus)
      const mask = new Graphics().rect(0, 0, size, size).fill(0xffffff)
      node.addChild(mask)
      g.mask = mask
      g.rect(0, 0, size, size).fill({ color: 0x1f2a1c, alpha: 0.45 })
      g.rect(2, 2, size - 4, size - 4).stroke({ width: 4, color: C.lockedEdge })
      const label = new Text({
        text: `${theme.name}\n${CONFIG.plotPrices[plot.id] ?? 0} мон.`,
        style: { fontFamily: 'monospace', fontSize: 16, fontWeight: 'bold', fill: C.cream, align: 'center', stroke: { color: C.ink, width: 4 } },
      })
      label.anchor.set(0.5)
      label.position.set(focus.x, focus.y)
      node.addChild(label)
    }
    ground.addChild(node)
  }
}

/** Пейзаж закрытого участка — чтобы хотелось открыть не только ради клеток. */
function drawLandscape(g: Graphics, kind: string, px: number, py: number, size: number, focus: Point) {
  const r = (i: number, salt: number) => hash(px * 31 + i, py * 17 + i * 7, salt)
  if (kind === 'forest') {
    g.rect(0, 0, size, size).fill({ color: 0x3f7a34, alpha: 0.7 })
    for (let i = 0; i < 26; i++) {
      const x = r(i, 1) * size, y = r(i, 2) * size, s = 10 + r(i, 3) * 8
      g.rect(x - 2, y, 4, s * 0.8).fill(C.woodDark)
      g.circle(x, y - s * 0.2, s).fill(i % 3 ? 0x2f6b2f : 0x3a8a3a).stroke({ width: 2, color: C.ink })
    }
  } else if (kind === 'flowers') {
    for (let i = 0; i < 90; i++) {
      const x = r(i, 1) * size, y = r(i, 2) * size
      g.circle(x, y, 3 + r(i, 3) * 2).fill(C.petals[i % C.petals.length]!)
    }
  } else if (kind === 'pond') {
    const { x: fx, y: fy } = focus
    g.ellipse(fx, fy, size * 0.34, size * 0.22).fill(0x3a7ad0).stroke({ width: 4, color: 0x8fd8ff })
    g.ellipse(fx - size * 0.1, fy - size * 0.05, size * 0.1, size * 0.03).fill({ color: 0x8fd8ff, alpha: 0.6 })
    for (let i = 0; i < 14; i++) {
      const a = r(i, 1) * Math.PI * 2, x = fx + Math.cos(a) * size * 0.38, y = fy + Math.sin(a) * size * 0.26
      g.rect(x, y - 10, 2, 12).fill(C.stem)
      g.rect(x - 1, y - 14, 4, 6).fill(C.woodDark)
    }
  } else if (kind === 'hills') {
    for (let i = 0; i < 4; i++) {
      g.ellipse(r(i, 1) * size, size * (0.3 + r(i, 2) * 0.5), size * 0.28, size * 0.16).fill(i % 2 ? 0x6fae4a : 0x7cbc52).stroke({ width: 2, color: 0x4a7a34 })
    }
    for (let i = 0; i < 12; i++) g.ellipse(r(i, 4) * size, r(i, 5) * size, 7, 5).fill(C.metalLight).stroke({ width: 2, color: C.metal })
  }
}

/** Мелкий декор на свободных открытых клетках: трава, цветочки, камешки — по характеру участка. */
function drawDecor(g: Graphics, state: GameState) {
  g.clear()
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
        if (roll > 0.42) continue
        const x = gx * CELL + 6 + hash(gx, gy, 1) * 20, y = gy * CELL + 8 + hash(gx, gy, 2) * 18
        const pick = hash(gx, gy, 3)
        if (pick < 0.45) { // пучок травы
          g.moveTo(x - 3, y + 4).lineTo(x - 4, y - 2).moveTo(x, y + 4).lineTo(x, y - 4).moveTo(x + 3, y + 4).lineTo(x + 4, y - 2)
          g.stroke({ width: 2, color: C.stem })
        } else if (pick < 0.7 || kind === 'flowers') { // цветочек
          g.rect(x - 1, y, 2, 5).fill(C.stem)
          g.circle(x, y, 2.5).fill(C.petals[Math.floor(hash(gx, gy, 4) * C.petals.length)]!)
        } else if (kind === 'forest') { // гриб
          g.rect(x - 1, y, 3, 4).fill(C.cream)
          g.ellipse(x + 0.5, y, 4, 2.5).fill(C.red)
        } else if (kind === 'pond') { // камыш
          g.rect(x, y - 6, 2, 10).fill(C.stem)
          g.rect(x - 1, y - 9, 4, 5).fill(C.woodDark)
        } else { // камешек
          g.ellipse(x, y + 2, 4, 3).fill(C.metalLight).stroke({ width: 1, color: C.metal })
        }
      }
    }
  }
}

/**
 * Камера: открытая земля плюс по получастка закрытой вокруг — видно, что можно купить.
 * Масштаб целый, когда экран позволяет ×2 и больше; ниже — дробный, чтобы всё влезло.
 */
function fitCamera(camera: Container, app: Application, state: GameState) {
  const size = CONFIG.plotSize * CELL
  const margin = (CONFIG.plotSize / 2) * CELL
  const open = state.plots.filter((p) => p.unlocked)
  const xs = open.map((p) => p.x)
  const ys = open.map((p) => p.y)
  const minX = Math.min(...xs) * size - margin
  const minY = Math.min(...ys) * size - margin
  const w = (Math.max(...xs) + 1) * size + margin - minX
  const h = (Math.max(...ys) + 1) * size + margin - minY

  const { width, height } = app.screen
  const fit = Math.min(width / w, height / h)
  const scale = fit >= 2 ? Math.floor(fit) : fit
  camera.scale.set(scale)
  camera.position.set(Math.round((width - w * scale) / 2 - minX * scale), Math.round((height - h * scale) / 2 - minY * scale))
}
