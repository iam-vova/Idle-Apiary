import { Application, Container, Graphics } from 'pixi.js'
import { CONFIG, flowerCapacityOf, honeyCapacity, nectarCapacity } from '../../game/model/config'
import { allObjects, kindOf } from '../../game/world/grid'
import { findSlot, freeSlots } from '../../game/world/slots'
import type { BuildingType, GameState, GridObject, Point } from '../../game/model/state'
import { createBees } from './bees'
import { createCamera } from './camera'
import { createEffects, type Burst } from './effects'
import { CELL, drawDecor, drawPlots, gladeRect } from '../draw/landscape'
import {
  BUILT_LABEL, BUSH_SKIN, EXTRACTOR_SKIN, FALL_MS, SETTLE_MS, SHOP_SKIN,
  drawGhost, drawWet, dropIn, hiveSkin, popIn, removeMissing, squash, syncObject, type ObjectView, type Skin,
} from './objects'
import { createPopups } from './popups'
import { BLOOM_SPOTS, drawExtractor, drawFlowerBed, drawHive, drawHiveBody, drawShop, hiveRoofY } from '../draw/sprites'

// Read-only отрисовка GameState: слои, камера и постройки. Пчёлы — bees.ts, вид построек — objects.ts,
// всплывашки и сценки отклика — popups.ts, частицы — effects.ts.
// Сцена ничего не пишет в state и не знает о командах: подсветку и выделение ей передаёт интерфейс в Overlay.
// Визуальные мелочи между кадрами (новый мёд, надставка, приземление постройки, открытая поляна)
// сцена замечает сама, сравнивая с прошлым кадром; игровые события (сбор, полив, заказы) показывает app/feedback.ts.

export { CELL }
export type { PopupIcon } from './popups'

/** Состояние интерфейса, которое нужно нарисовать поверх мира. Всё в клетках. */
export interface Overlay {
  /** Свободное место открытой поляны под курсором. */
  hoverSlot: string | null
  /** Выбрана покупка в магазине — на свободных местах этого типа силуэты. */
  placing: BuildingType | null
  selection: { kind: 'object'; id: number } | { kind: 'plot'; id: string } | { kind: 'slot'; id: string } | null
  /** Постройка под курсором — у неё видны подробности (шкалы улья). */
  hoverId: number | null
}

/** Что было в прошлом кадре — чтобы заметить визуальные изменения. */
interface Memory {
  ready: boolean // первый кадр после загрузки не анимируем: всё «новое» — просто загруженное
  level: Map<number, number>
  honey: Map<number, number>
  objects: Set<number>
  unlocked: Set<string>
}

/** События сцены для звука: сцена сама их замечает, а что с ними делать — решает UI. */
export type SceneEvent = 'comb' | 'land'

export type Scene = ReturnType<typeof createScene>

export function createScene(app: Application, onEvent: (e: SceneEvent) => void = () => {}) {
  const camera = new Container()
  const ground = new Container()
  const decor = new Container()
  const world = new Container({ sortableChildren: true }) // постройки, zIndex по основанию
  const beeLayer = new Container() // пчёлы всегда в воздухе — над постройками и грядками
  const effectsLayer = new Container()
  const ghost = new Container()
  const popupLayer = new Container()
  camera.addChild(ground, decor, world, beeLayer, effectsLayer, ghost, popupLayer) // выбранное показывает панель справа — без рамок и колец
  app.stage.addChild(camera)

  const cam = createCamera(app, camera, CELL)
  const fx = createEffects(effectsLayer)
  const bees = createBees(beeLayer, fx)
  const popups = createPopups(popupLayer)
  const objectViews = new Map<number, ObjectView>()
  const memory: Memory = { ready: false, level: new Map(), honey: new Map(), objects: new Set(), unlocked: new Set() }
  let plotsKey = ''
  let decorKey = ''
  let ghostKey = ''

  function render(state: GameState, nowMs: number, ui: Overlay) {
    const focused = (id: number) => ui.hoverId === id || (ui.selection?.kind === 'object' && ui.selection.id === id)
    if (plotsKey !== (plotsKey = state.plots.map((p) => +p.unlocked).join(''))) drawPlots(ground, state, app.renderer)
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
    const sync = (o: GridObject, drawStatic: (g: Graphics) => void, drawDynamic: (g: Graphics) => void, key: string, skin?: Skin) => {
      seen.add(o.id)
      const view = syncObject(world, objectViews, o, drawStatic, drawDynamic, key, nowMs, skin)
      if (memory.ready && !memory.objects.has(o.id)) { // новая постройка падает на место
        view.dropAt = nowMs
        view.landed = false
      }
      if (view.dropAt === null) return popIn(view, nowMs)
      const t = nowMs - view.dropAt
      if (!view.landed && t >= FALL_MS) { // приземлилась: пыль, искры, надпись
        view.landed = true
        fx.burst('dust', (o.x + 1) * CELL, (o.y + 2) * CELL, nowMs)
        for (let i = 0; i < 3; i++) fx.burst('sparkle', (o.x + 0.4 + 0.6 * i) * CELL, (o.y + 0.6) * CELL, nowMs)
        const kind = kindOf(state, o.id)
        if (kind) popups.popup(BUILT_LABEL[kind], { x: o.x + 1, y: o.y - 0.2 }, nowMs)
        onEvent('land')
      }
      if (t >= FALL_MS + SETTLE_MS) {
        view.dropAt = null
        view.root.scale.set(1)
      } else dropIn(view, t)
    }

    for (const hive of state.hives) {
      const look = {
        level: hive.level, honey: hive.honey, honeyCap: honeyCapacity(CONFIG, hive),
        nectar: hive.nectar, nectarCap: nectarCapacity(CONFIG, hive), harvestable: !state.shop && hive.honey > 0,
        focus: focused(hive.id),
      }
      sync(hive, drawHive, (g) => drawHiveBody(g, look), Object.values(look).join(':'), hiveSkin(hive.level))
      squash(objectViews.get(hive.id)!, bees.deliveredAt(hive.id), nowMs)
      const before = memory.honey.get(hive.id)
      if (memory.ready && before !== undefined && hive.honey > before) {
        fx.burst('comb', (hive.x + 1) * CELL, hive.y * CELL + 67, nowMs) // над рамками мёда
        onEvent('comb')
      }
      memory.honey.set(hive.id, hive.honey)
      const wasLevel = memory.level.get(hive.id)
      if (memory.ready && wasLevel !== undefined && hive.level > wasLevel) { // надставка: улей вырос на корпус
        const view = objectViews.get(hive.id)!
        view.born = nowMs
        for (let i = 0; i < 3; i++) fx.burst('sparkle', (hive.x + 0.5 + 0.5 * i) * CELL, hive.y * CELL + hiveRoofY(hive.level) + 6, nowMs)
      }
      memory.level.set(hive.id, hive.level)
    }
    for (const flower of state.flowers) {
      const bloom = Math.ceil((BLOOM_SPOTS.length * flower.nectar) / flowerCapacityOf(CONFIG, flower.variety))
      sync(flower, drawFlowerBed, (g) => {
        if (flower.water > 0) {
          for (const x of [18, 33, 46]) g.rect(x, 44, 1, 3).rect(x - 1, 46, 3, 1).fill(0x8fd8ff)
        }
      }, `${bloom}${flower.variety}${flower.water > 0}`, BUSH_SKIN(flower.variety, flower.id))
      const flowerView = objectViews.get(flower.id)!
      flowerView.skin.alpha = 0.65 + 0.35 * flower.nectar / flowerCapacityOf(CONFIG, flower.variety)
      // влажная грядка видна целиком — мокрая земля и тёмное дерево; последние 15 с полива подсыхает
      drawWet(objectViews.get(flower.id)!, Math.min(1, flower.water / 15))
    }
    const working = state.hives.some((h) => h.processingProgress !== null)
    // медогонка работает — барабан мелко трясётся (крутят ручку)
    if (state.extractor) sync(state.extractor, drawExtractor, () => {}, '', { ...EXTRACTOR_SKIN(), x: 32 + (working ? Math.round(Math.sin(nowMs / 45)) : 0) })
    if (state.shop) sync(state.shop, drawShop, () => {}, '', SHOP_SKIN())
    removeMissing(world, objectViews, seen, (v) => v.root)
    memory.objects = new Set(seen)

    bees.render(state, nowMs, extra, memory.ready)

    // выбрана покупка — на свободных местах этого типа полупрозрачные силуэты будущей постройки;
    // в остальное время места — просто трава
    // выбрано пустое место — на нём силуэт того, что здесь построится
    const chosen = ui.selection?.kind === 'slot' ? findSlot(ui.selection.id) : undefined
    const free = ui.placing ? freeSlots(state, ui.placing) : chosen ? [chosen] : []
    const key = (ui.placing ?? chosen?.id ?? '') + free.map((f) => f.id).join()
    if (key !== ghostKey) {
      ghostKey = key
      for (const child of ghost.removeChildren()) child.destroy({ children: true })
      for (const slot of free) {
        const node = drawGhost(slot.kind)
        node.position.set(slot.x * CELL, slot.y * CELL)
        node.label = slot.id
        ghost.addChild(node)
      }
    }
    const breathe = 0.32 + Math.sin(nowMs / 260) * 0.08
    for (const node of ghost.children) node.alpha = node.label === ui.hoverSlot || chosen ? 0.6 : breathe

    fx.update(nowMs)
    popups.update(nowMs)
    memory.ready = true
  }

  /** Открытый участок: затемнение тает, по краям искры. */
  function noticePlots(state: GameState, nowMs: number) {
    state.plots.forEach((plot, i) => {
      if (!plot.unlocked || memory.unlocked.has(plot.id)) return
      memory.unlocked.add(plot.id)
      if (!memory.ready) return
      const r = gladeRect(i)
      fx.fadeOut(r.x, r.y, r.w, r.h, nowMs)
      for (let k = 0; k < 4; k++) fx.burst('sparkle', r.x + r.w * (0.2 + 0.2 * k), r.y + r.h / 2, nowMs)
    })
  }

  /** Клетки мира → экранные координаты (px канваса). */
  const cellToScreen = (p: Point) => ({ x: p.x * CELL * camera.scale.x + camera.position.x, y: p.y * CELL * camera.scale.y + camera.position.y })

  /** Экранные координаты (px канваса) → клетки мира, дробные. */
  function screenToCell(px: number, py: number): Point {
    return {
      x: (px - camera.position.x) / camera.scale.x / CELL,
      y: (py - camera.position.y) / camera.scale.y / CELL,
    }
  }


  /** Эффект в точке мира (клетки) — для отклика на действия игрока. */
  const burst = (kind: Burst, at: Point, nowMs: number) => fx.burst(kind, at.x * CELL, at.y * CELL, nowMs)

  return {
    render, screenToCell, cellToScreen, burst,
    popup: popups.popup, waterCan: popups.waterCan, honeyJar: popups.honeyJar,
    zoomAt: cam.zoomAt, panBy: cam.panBy, fitAll: cam.fitAll, isOverview: cam.isAuto,
    destroy: () => camera.destroy({ children: true }),
  }
}
