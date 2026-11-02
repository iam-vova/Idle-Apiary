import { Application, Container, Graphics, Text } from 'pixi.js'
import { CONFIG, honeyCapacity, nectarCapacity } from '../game/config'
import { allObjects, centerOf } from '../game/grid'
import type { Bee, BuildingType, FlowerBed, GameState, GridObject, Hive, Point } from '../game/model'
import { beeStateDuration } from '../game/simulation'
import { createCamera } from './camera'
import { createEffects, type Burst } from './effects'
import {
  BLOOM_SPOTS, C, createBee, hexagon, drawBlooms, drawExtractor, drawExtractorHandle, drawFlowerBed, drawHive, drawHiveBody, drawShop, drawWaterBadge,
  type BeeView,
} from './sprites'

// Read-only отрисовка GameState. Сцена ничего не пишет в state и не знает о командах:
// подсветку, ghost и выделение ей передаёт интерфейс в Overlay.
// Изменения state между кадрами (сдача нектара, новый мёд, новые пчёлы и постройки, открытая земля)
// сцена замечает сама, сравнивая с прошлым кадром, и показывает коротким эффектом.

export const CELL = 32 // базовый тайл, px

export type PopupIcon = 'coin' | 'drop' | 'comb'

type ObjectView = { root: Container; dynamic: Graphics; key: string; born: number }

/** Состояние интерфейса, которое нужно нарисовать поверх мира. Всё в клетках. */
export interface Overlay {
  hover: Point | null
  ghost: { type: BuildingType; x: number; y: number; valid: boolean } | null
  selection: { kind: 'object'; id: number } | { kind: 'plot'; id: string } | null
}

/** Что было в прошлом кадре — чтобы заметить события без изменений в ядре. */
interface Memory {
  ready: boolean // первый кадр после загрузки не анимируем: всё «новое» — просто загруженное
  beeState: Map<number, { state: Bee['state']; carrying: number }>
  level: Map<number, number>
  honey: Map<number, number>
  objects: Set<number>
  unlocked: Set<string>
  /** Цветок, к которому летит пчела: свой у каждой, держится весь рейс, чтобы сборщицы не слипались. */
  landing: Map<number, { flowerId: number; spot: number; from: Point; at: Point }>
  /** Последняя сдача нектара в улей — для короткого «вздрагивания». */
  delivered: Map<number, number>
}

/** События сцены для звука: сцена сама их замечает, а что с ними делать — решает UI. */
export type SceneEvent = 'comb'

export function createScene(app: Application, onEvent: (e: SceneEvent) => void = () => {}) {
  const camera = new Container()
  const ground = new Container()
  const decor = new Graphics()
  const world = new Container({ sortableChildren: true }) // объекты и пчёлы, zIndex по основанию
  const effectsLayer = new Container()
  const overlay = new Container()
  const hoverMark = new Graphics()
  const selectionMark = new Graphics()
  const ghost = new Container()
  const popups = new Container()
  const popupBorn = new Map<Container, number>()
  overlay.addChild(hoverMark, selectionMark, ghost, popups)
  camera.addChild(ground, decor, world, effectsLayer, overlay)
  app.stage.addChild(camera)

  const cam = createCamera(app, camera, CELL)
  const fx = createEffects(effectsLayer)
  const objectViews = new Map<number, ObjectView>()
  const beeViews = new Map<number, BeeView>()
  const memory: Memory = { ready: false, beeState: new Map(), level: new Map(), honey: new Map(), objects: new Set(), unlocked: new Set(), landing: new Map(), delivered: new Map() }
  let plotsKey = ''
  let decorKey = ''
  let ghostKey = ''

  function render(state: GameState, nowMs: number, ui: Overlay) {
    if (plotsKey !== (plotsKey = state.plots.map((p) => +p.unlocked).join(''))) drawPlots(ground, state)
    const layout = plotsKey + allObjects(state).map((o) => `${o.x},${o.y}`).join(';')
    if (decorKey !== layout) {
      decorKey = layout
      drawDecor(decor, state)
    }
    cam.apply(state)
    noticePlots(state, nowMs)

    // Время внутри текущего тика: геймплей шагает по 0.2 с, а полёт рисуем плавно.
    const extra = Math.min(Math.max(nowMs - state.lastUpdatedAt, 0), CONFIG.simulationDtMs) / 1000
    const seen = new Set<number>()
    const sync = (o: GridObject, drawStatic: (g: Graphics) => void, drawDynamic: (g: Graphics) => void, key: string) => {
      seen.add(o.id)
      const view = syncObject(world, objectViews, o, drawStatic, drawDynamic, key, nowMs)
      if (memory.ready && !memory.objects.has(o.id)) { // новая постройка: пыль и «вырастание»
        fx.burst('dust', (o.x + 1) * CELL, (o.y + 2) * CELL, nowMs)
        view.born = nowMs
      }
      popIn(view, nowMs)
    }

    for (const hive of state.hives) {
      const look = {
        level: hive.level, honey: hive.honey, honeyCap: honeyCapacity(CONFIG, hive),
        nectar: hive.nectar, nectarCap: nectarCapacity(CONFIG, hive), harvestable: !state.shop && hive.honey > 0,
      }
      sync(hive, drawHive, (g) => drawHiveBody(g, look), Object.values(look).join(':'))
      squash(objectViews.get(hive.id)!, memory.delivered.get(hive.id), nowMs)
      const before = memory.honey.get(hive.id)
      if (memory.ready && before !== undefined && hive.honey > before) {
        fx.burst('comb', (hive.x + 1) * CELL, (hive.y + 1.8) * CELL, nowMs)
        onEvent('comb')
      }
      memory.honey.set(hive.id, hive.honey)
      const wasLevel = memory.level.get(hive.id)
      if (memory.ready && wasLevel !== undefined && hive.level > wasLevel) { // надставка: улей вырос на корпус
        const view = objectViews.get(hive.id)!
        view.born = nowMs
        for (let i = 0; i < 3; i++) fx.burst('sparkle', (hive.x + 0.5 + 0.5 * i) * CELL, (hive.y + 0.6) * CELL, nowMs)
      }
      memory.level.set(hive.id, hive.level)
    }
    for (const flower of state.flowers) {
      const bloom = Math.ceil((BLOOM_SPOTS.length * flower.nectar) / CONFIG.flowerCapacity)
      const wet = flower.water > 0
      const thirsty = !wet && flower.reservedSlots > 0 // пчёлы здесь, а цветник сухой — полив поможет прямо сейчас
      const waterStep = Math.ceil(flower.water / 2) * 2 // кольцо-таймер обновляется раз в 2 с
      sync(flower, drawFlowerBed, (g) => {
        drawBlooms(g, bloom, wet)
        drawWaterBadge(g, waterStep, thirsty)
      }, `${bloom}:${waterStep}:${thirsty}`)
    }
    const working = state.hives.some((h) => h.processingProgress !== null)
    if (state.extractor) sync(state.extractor, drawExtractor, (g) => drawExtractorHandle(g, working ? nowMs : 0), `${working ? nowMs : 0}`)
    if (state.shop) sync(state.shop, drawShop, () => {}, '')
    removeMissing(world, objectViews, seen, (v) => v.root)
    memory.objects = new Set(seen)

    renderBees(state, nowMs, extra)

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
        label.destroy({ children: true })
        continue
      }
      label.y -= 0.5
      label.alpha = 1 - age * age
    }
    fx.update(nowMs)
    memory.ready = true
  }

  function renderBees(state: GameState, nowMs: number, extra: number) {
    const hives = new Map(state.hives.map((h) => [h.id, h]))
    const flowers = new Map(state.flowers.map((f) => [f.id, f]))
    const seen = new Set<number>()
    // У каждой пчелы улья свой «номер»: своё место на прилётной доске и своё место ожидания над крышей
    const crew = new Map<number, number[]>()
    for (const bee of state.bees) crew.set(bee.hiveId, [...(crew.get(bee.hiveId) ?? []), bee.id])
    for (const bee of state.bees) {
      seen.add(bee.id)
      const hive = hives.get(bee.hiveId)!
      const flower = bee.targetFlowerId === null ? undefined : flowers.get(bee.targetFlowerId)
      const spot = landingFor(bee, flower)
      let view = beeViews.get(bee.id)
      if (!view) {
        view = createBee()
        beeViews.set(bee.id, view)
        world.addChild(view.root)
        if (memory.ready) fx.burst('sparkle', (hive.x + 1) * CELL, (hive.y + 1.5) * CELL, nowMs) // новая пчела
      }

      const members = crew.get(bee.hiveId)!
      const place = { index: members.indexOf(bee.id), count: members.length }

      // сдала нектар: была на возврате с ношей, теперь нет — капля перетекает с пчелы в леток,
      // леток вспыхивает, улей чуть «вздрагивает»
      const prev = memory.beeState.get(bee.id)
      if (memory.ready && prev?.state === 'Returning' && prev.carrying > 0 && bee.state !== 'Returning') {
        const board = boardSlot(hive, place)
        fx.flow((board.x) * CELL, (board.y + 0.25) * CELL, (hive.x + 1) * CELL, (hive.y + 1.45) * CELL, nowMs)
        fx.burst('entrance', (hive.x + 1) * CELL, (hive.y + 1.45) * CELL, nowMs)
        memory.delivered.set(hive.id, nowMs)
      }
      memory.beeState.set(bee.id, { state: bee.state, carrying: bee.carryingNectar })

      const p = beePosition(bee, hive, flower, extra, nowMs, spot, place)
      const bob = Math.sin(nowMs / 90 + bee.id) * 1.5
      view.root.position.set(p.x * CELL, p.y * CELL + bob)
      view.root.zIndex = p.y * CELL + CELL // чуть «выше» земли в точке, где летит
      const dx = beeHeading(bee, hive, spot)
      const s = Math.abs(view.root.scale.y)
      if (dx !== 0) view.root.scale.x = dx > 0 ? s : -s
      view.wings.scale.y = 0.55 + Math.abs(Math.sin(nowMs / 28 + bee.id)) * 0.6 // взмахи
      view.drop.visible = bee.state === 'Returning' && bee.carryingNectar > 0
    }
    removeMissing(world, beeViews, seen, (v) => v.root)
    for (const id of memory.beeState.keys()) if (!seen.has(id)) memory.beeState.delete(id)
    for (const id of memory.landing.keys()) if (!seen.has(id)) memory.landing.delete(id)
  }

  /**
   * Точка посадки пчелы. Пока пчела летит к цветнику или собирает — свободный цветок этого куста,
   * закреплённый на весь рейс. На возврате — та же точка как старт (симуляция стартует из центра куста,
   * и без этого пчела прыгала бы со своего цветка в центр).
   */
  function landingFor(bee: Bee, flower: FlowerBed | undefined): Point | null {
    const held = memory.landing.get(bee.id)
    if (flower) {
      if (held?.flowerId === flower.id) return { x: flower.x + held.at.x, y: flower.y + held.at.y }
      const taken = new Set([...memory.landing.values()].filter((l) => l.flowerId === flower.id).map((l) => l.spot))
      const spot = SPOT_ORDER.find((i) => !taken.has(i)) ?? SPOT_ORDER[bee.id % SPOT_ORDER.length]!
      const [sx, sy] = BLOOM_SPOTS[spot]!
      const at = { x: sx / CELL, y: sy / CELL - 0.15 }
      memory.landing.set(bee.id, { flowerId: flower.id, spot, from: centerOf(flower), at })
      return { x: flower.x + at.x, y: flower.y + at.y }
    }
    if (bee.state === 'Returning' && held && bee.legFrom && bee.legFrom.x === held.from.x && bee.legFrom.y === held.from.y) {
      return { x: held.from.x - 1 + held.at.x, y: held.from.y - 1 + held.at.y }
    }
    memory.landing.delete(bee.id)
    return null
  }

  /** Открытый участок: затемнение тает, по краям искры. */
  function noticePlots(state: GameState, nowMs: number) {
    const size = CONFIG.plotSize * CELL
    for (const plot of state.plots) {
      if (!plot.unlocked || memory.unlocked.has(plot.id)) continue
      memory.unlocked.add(plot.id)
      if (!memory.ready) continue
      fx.fadeOut(plot.x * size, plot.y * size, size, size, nowMs)
      for (let i = 0; i < 4; i++) fx.burst('sparkle', plot.x * size + size * (0.2 + 0.2 * i), plot.y * size + size / 2, nowMs)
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
  function popup(text: string, at: Point, nowMs: number, icon?: PopupIcon) {
    const node = new Container()
    const label = new Text({
      text,
      style: { fontFamily: 'monospace', fontSize: 13, fontWeight: 'bold', fill: icon === 'drop' ? C.water : C.gold, stroke: { color: C.ink, width: 4 } },
    })
    label.anchor.set(0, 1)
    node.addChild(label)
    if (icon) { // иконка ресурса слева: монета, капля, сота — чтобы «+12» не гадать, чего
      const g = new Graphics()
      if (icon === 'coin') g.circle(0, 0, 5).fill(C.gold).stroke({ width: 1.5, color: C.honeyDark }).rect(-0.8, -2.5, 1.6, 5).fill(C.honeyDark)
      if (icon === 'drop') g.poly([0, -6, 4, 0, 0, 5, -4, 0]).fill(C.water).stroke({ width: 1.5, color: C.waterDark })
      if (icon === 'comb') hexagon(g, 0, 0, 5).fill(C.gold).stroke({ width: 1.5, color: C.honeyDark })
      g.position.set(-7, -8)
      node.addChild(g)
      label.x = 0
    }
    node.pivot.set(node.width / 2 - 12, 0)
    node.position.set(at.x * CELL, at.y * CELL)
    popups.addChild(node)
    popupBorn.set(node, nowMs)
  }

  /** Эффект в точке мира (клетки) — для отклика на действия игрока. */
  const burst = (kind: Burst, at: Point, nowMs: number) => fx.burst(kind, at.x * CELL, at.y * CELL, nowMs)

  return {
    render, screenToCell, popup, burst,
    zoomAt: cam.zoomAt, panBy: cam.panBy,
    destroy: () => camera.destroy({ children: true }),
  }
}

/** Улей коротко пружинит, когда в него сдают нектар: 220 мс, от основания. */
function squash(view: ObjectView, at: number | undefined, nowMs: number) {
  if (at === undefined) return
  const k = (nowMs - at) / 220
  if (k < 0 || k >= 1) return
  const w = Math.sin(k * Math.PI)
  view.root.scale.set(1 + 0.025 * w, 1 - 0.035 * w)
}

/** Постройка «вырастает»: 0.6 → 1.08 → 1 за 350 мс, от основания. */
function popIn(view: ObjectView, nowMs: number) {
  const k = (nowMs - view.born) / 350
  if (k >= 1) {
    if (view.root.scale.x !== 1) view.root.scale.set(1)
    return
  }
  const s = k < 0.7 ? 0.6 + (k / 0.7) * 0.48 : 1.08 - ((k - 0.7) / 0.3) * 0.08
  view.root.scale.set(s)
}

// ── позиции пчёл ─────────────────────────────────────────────────────────────

/** Порядок цветков для посадки: сначала далеко разнесённые, чтобы 3 сборщицы не толкались. */
const SPOT_ORDER = [0, 7, 8, 3, 6, 1, 2, 4, 5]

/** Место пчелы на прилётной доске: пчёлы улья распределены вдоль всей передней стенки. */
function boardSlot(hive: Hive, place: { index: number; count: number }): Point {
  const t = place.count > 1 ? place.index / (place.count - 1) : 0.5
  return { x: hive.x + 0.45 + t * 1.1, y: hive.y + 1.62 }
}

/** Место ожидания: дуга над крышей и по бокам улья, с промежутками — не толпа под летком. */
function waitSlot(hive: Hive, place: { index: number; count: number }, bee: Bee, nowMs: number): Point {
  const c = centerOf(hive)
  const t = (place.index + 0.5) / Math.max(1, place.count)
  const a = Math.PI * (1.08 + t * 0.84) // от левого бока через верх к правому
  const drift = Math.sin(nowMs / 900 + bee.id * 1.7)
  const tall = (hive.level - 1) * 0.5 // надставки поднимают крышу — дуга ожидания поднимается вместе с ней
  return { x: c.x + Math.cos(a) * 1.35 + drift * 0.08, y: c.y - 0.15 - tall + Math.sin(a) * (1.05 + tall * 0.5) + Math.cos(nowMs / 700 + bee.id) * 0.06 }
}

function beePosition(
  bee: Bee, hive: Hive, flower: FlowerBed | undefined, extra: number, nowMs: number,
  spot: Point | null, place: { index: number; count: number },
): Point {
  const lerp = (a: Point, b: Point, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
  const duration = beeStateDuration(bee, hive, flower)
  const k = duration > 0 ? Math.min(1, (bee.progress + extra) / duration) : 1
  // траектории тоже свои: дуга разной высоты, чтобы встречные пчёлы не шли по одной линии
  const lift = 0.25 + ((bee.id * 37) % 5) * 0.06
  const arc = (p: Point) => ({ x: p.x, y: p.y - Math.sin(k * Math.PI) * lift })
  const board = boardSlot(hive, place)
  // вылет из улья симуляция считает из центра улья — рисуем со своего места на доске
  const fromHive = bee.legFrom && bee.legFrom.x === hive.x + 1 && bee.legFrom.y === hive.y + 1

  switch (bee.state) {
    case 'FlyingToFlower': return arc(lerp(fromHive ? board : bee.legFrom!, spot ?? centerOf(flower!), k))
    case 'Returning': return arc(lerp(spot ?? bee.legFrom!, board, k))
    case 'Collecting': { // зависла над своим цветком и чуть покачивается
      const at = spot ?? centerOf(flower!)
      const a = nowMs / 160 + bee.id
      return { x: at.x + Math.sin(a) * 0.05, y: at.y + Math.cos(a * 1.7) * 0.04 }
    }
    case 'Idle': return waitSlot(hive, place, bee, nowMs)
  }
}

function beeHeading(bee: Bee, hive: Hive, spot: Point | null): number {
  if (bee.state === 'FlyingToFlower') return (spot?.x ?? bee.legFrom!.x) - bee.legFrom!.x
  if (bee.state === 'Returning') return hive.x + 1 - (spot?.x ?? bee.legFrom!.x)
  return 0
}

// ── объекты ──────────────────────────────────────────────────────────────────

function syncObject(
  world: Container, views: Map<number, ObjectView>, o: GridObject,
  drawStatic: (g: Graphics) => void, drawDynamic: (g: Graphics) => void, key: string, nowMs: number,
): ObjectView {
  let view = views.get(o.id)
  if (!view) {
    const root = new Container()
    root.pivot.set(CELL, 2 * CELL) // масштаб «вырастания» — от середины основания
    const base = new Graphics()
    drawStatic(base)
    const dynamic = new Graphics()
    root.addChild(base, dynamic)
    world.addChild(root)
    view = { root, dynamic, key: '\0', born: nowMs - 1000 }
    views.set(o.id, view)
  }
  view.root.position.set((o.x + 1) * CELL, (o.y + 2) * CELL)
  view.root.zIndex = (o.y + 2) * CELL // основание объекта 2×2
  if (view.key !== key) {
    view.key = key
    view.dynamic.clear()
    drawDynamic(view.dynamic)
  }
  return view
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

// ── интерфейс поверх мира ────────────────────────────────────────────────────

const STATIC_DRAW: Record<BuildingType, (g: Graphics) => void> = {
  hive: (g) => {
    drawHive(g)
    const lvl = CONFIG.hiveLevels[0]!
    drawHiveBody(g, { level: 1, honey: 0, honeyCap: lvl.honey, nectar: 0, nectarCap: lvl.nectar, harvestable: false })
  },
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
      g.rect(0, 0, size, size).fill({ color: 0x1f2a1c, alpha: 0.3 }) // пейзаж виден, но читается как «ещё не твоё»
      g.rect(2, 2, size - 4, size - 4).stroke({ width: 3, color: C.lockedEdge, alpha: 0.8 })
      const name = new Text({
        text: theme.name,
        style: { fontFamily: 'monospace', fontSize: 13, fontWeight: 'bold', fill: C.cream, stroke: { color: C.ink, width: 3 } },
      })
      const price = new Text({
        text: `${CONFIG.plotPrices[plot.id] ?? 0} мон.`,
        style: { fontFamily: 'monospace', fontSize: 10, fill: C.gold, stroke: { color: C.ink, width: 3 } },
      })
      name.anchor.set(0.5, 1)
      price.anchor.set(0.5, 0)
      name.position.set(focus.x, focus.y)
      price.position.set(focus.x, focus.y + 1)
      node.addChild(name, price)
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

