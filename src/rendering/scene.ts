import { Application, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js'
import { CONFIG, honeyCapacity, nectarCapacity } from '../game/config'
import { allObjects, centerOf, kindOf } from '../game/grid'
import { findSlot, freeSlots } from '../game/slots'
import type { Bee, BuildingType, FlowerBed, GameState, GridObject, Hive, Point } from '../game/model'
import { beeStateDuration } from '../game/simulation'
import { createCamera } from './camera'
import { createEffects, type Burst } from './effects'
import { ART, FONT } from './art'
import { CELL, drawDecor, drawPlots } from './landscape'
import {
  BLOOM_SPOTS, BUSH_AT, C, HIVE_BASE, hiveRoofY, createBee, hexagon, drawBlooms, drawExtractor, drawFlowerBed, drawHive, drawHiveBody, drawShop,
  type BeeView,
} from './sprites'

// Read-only отрисовка GameState. Сцена ничего не пишет в state и не знает о командах:
// подсветку, ghost и выделение ей передаёт интерфейс в Overlay.
// Изменения state между кадрами (сдача нектара, новый мёд, новые пчёлы и постройки, открытая земля)
// сцена замечает сама, сравнивая с прошлым кадром, и показывает коротким эффектом.

export { CELL }

export type PopupIcon = 'coin' | 'drop' | 'comb'

/** born — «вырастание» (надставка); dropAt — новая постройка падает на место. */
type ObjectView = { root: Container; skin: Sprite; dynamic: Graphics; key: string; born: number; dropAt: number | null; landed: boolean; dew?: Graphics }
/** Спрайт объекта: текстура и точка привязки (anchor) в координатах объекта 64×64. */
type Skin = { texture: Texture; x: number; y: number; ax: number; ay: number }

/** Состояние интерфейса, которое нужно нарисовать поверх мира. Всё в клетках. */
export interface Overlay {
  /** Свободное место открытой поляны под курсором. */
  hoverSlot: string | null
  /** Выбрана покупка в магазине — свободные места этого типа подсвечены, над местом под курсором — превью. */
  placing: BuildingType | null
  selection: { kind: 'object'; id: number } | { kind: 'plot'; id: string } | { kind: 'slot'; id: string } | null
  /** Постройка под курсором — у неё видны подробности (шкалы улья, таймер полива). */
  hoverId: number | null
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
export type SceneEvent = 'comb' | 'land'

export function createScene(app: Application, onEvent: (e: SceneEvent) => void = () => {}) {
  const camera = new Container()
  const ground = new Container()
  const decor = new Container()
  const world = new Container({ sortableChildren: true }) // объекты и пчёлы, zIndex по основанию
  const effectsLayer = new Container()
  const overlay = new Container()
  const hoverMark = new Graphics()
  const selectionMark = new Graphics()
  const ghost = new Container()
  const popups = new Container()
  const popupBorn = new Map<Container, number>()
  overlay.addChild(hoverMark, selectionMark, ghost, popups)
  // пчёлы всегда в воздухе — над постройками и грядками, а не за ними
  const beeLayer = new Container()
  camera.addChild(ground, decor, world, beeLayer, effectsLayer, overlay)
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
    const focused = (id: number) => ui.hoverId === id || (ui.selection?.kind === 'object' && ui.selection.id === id)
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
        if (kind) popup(BUILT_LABEL[kind], { x: o.x + 1, y: o.y - 0.2 }, nowMs)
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
      squash(objectViews.get(hive.id)!, memory.delivered.get(hive.id), nowMs)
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
      const bloom = Math.ceil((BLOOM_SPOTS.length * flower.nectar) / CONFIG.flowerCapacity)
      const wet = flower.water > 0
      sync(flower, drawFlowerBed, (g) => drawBlooms(g, bloom, flower.id), `${bloom}`, BUSH_SKIN())
      // влажная грядка видна целиком: темнее и прохладнее, на листьях блестит роса; последние 15 с — подсыхает
      const view = objectViews.get(flower.id)!
      const wetness = Math.min(1, flower.water / 15)
      view.skin.tint = mix(0xffffff, 0x8aa2d8, wetness)
      drawDew(view, wetness, nowMs, flower.id)
    }
    const working = state.hives.some((h) => h.processingProgress !== null)
    // медогонка работает — барабан мелко трясётся (крутят ручку)
    if (state.extractor) sync(state.extractor, drawExtractor, () => {}, '', { ...EXTRACTOR_SKIN(), x: 32 + (working ? Math.round(Math.sin(nowMs / 45)) : 0) })
    if (state.shop) sync(state.shop, drawShop, () => {}, '', SHOP_SKIN())
    removeMissing(world, objectViews, seen, (v) => v.root)
    memory.objects = new Set(seen)

    renderBees(state, nowMs, extra)

    drawHover(hoverMark, ui)
    drawSelection(selectionMark, state, ui, nowMs)
    // выбрана покупка — на свободных местах этого типа полупрозрачные силуэты будущей постройки;
    // в остальное время места — просто трава
    const free = ui.placing ? freeSlots(state, ui.placing) : []
    const key = ui.placing ? ui.placing + free.map((f) => f.id).join() : ''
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
    for (const node of ghost.children) node.alpha = node.label === ui.hoverSlot ? 0.85 : breathe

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
    updateProps(nowMs)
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
        beeLayer.addChild(view.root)
        if (memory.ready) fx.burst('sparkle', hive.x * CELL + ENTRANCE.x, hive.y * CELL + ENTRANCE.y, nowMs) // новая пчела — у летка
      }

      const members = crew.get(bee.hiveId)!
      const place = { index: members.indexOf(bee.id), count: members.length }

      // сдала нектар: была на возврате с ношей, теперь нет — капля перетекает с пчелы в леток,
      // леток вспыхивает, улей чуть «вздрагивает»
      const prev = memory.beeState.get(bee.id)
      if (memory.ready && prev?.state === 'Returning' && prev.carrying > 0 && bee.state !== 'Returning') {
        const board = boardSlot(hive, place)
        fx.flow((board.x) * CELL, (board.y + 0.25) * CELL, hive.x * CELL + ENTRANCE.x, hive.y * CELL + ENTRANCE.y, nowMs)
        fx.burst('entrance', hive.x * CELL + ENTRANCE.x, hive.y * CELL + ENTRANCE.y, nowMs) // леток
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
    removeMissing(beeLayer, beeViews, seen, (v) => v.root)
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
    const w = CONFIG.gladeWidth * CELL, h = CONFIG.gladeHeight * CELL
    state.plots.forEach((plot, i) => {
      if (!plot.unlocked || memory.unlocked.has(plot.id)) return
      memory.unlocked.add(plot.id)
      if (!memory.ready) return
      fx.fadeOut(i * w, 0, w, h, nowMs)
      for (let k = 0; k < 4; k++) fx.burst('sparkle', i * w + w * (0.2 + 0.2 * k), h / 2, nowMs)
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

  /** Всплывающий текст над точкой мира (клетки): «+15», «Полито». Чисто визуально, state не трогает. */
  function popup(text: string, at: Point, nowMs: number, icon?: PopupIcon) {
    const node = new Container()
    const label = new Text({ resolution: 3,
      text,
      style: { fontFamily: FONT, fontSize: 13, fill: icon === 'drop' ? C.water : C.gold, stroke: { color: C.ink, width: 4 } },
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

  // ── короткие сценки отклика: лейка над грядкой, баночка из улья ────────────
  const props: { node: Sprite; born: number; kind: 'can' | 'jar'; at: Point }[] = []

  /** Полив: лейка появляется над грядкой, наклоняется и льёт, потом исчезает. */
  function waterCan(at: Point, nowMs: number) {
    const node = new Sprite(ART.can)
    node.anchor.set(0.3, 0.8)
    popups.addChild(node)
    props.push({ node, born: nowMs, kind: 'can', at })
  }

  /** Сбор мёда: баночка выпрыгивает из улья, крутится и тает — следом монетки летят в счётчик. */
  function honeyJar(at: Point, nowMs: number) {
    const node = new Sprite(ART.jar)
    node.anchor.set(0.5, 1)
    popups.addChild(node)
    props.push({ node, born: nowMs, kind: 'jar', at })
  }

  function updateProps(nowMs: number) {
    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i]!
      const k = (nowMs - p.born) / (p.kind === 'can' ? 1100 : 900)
      if (k >= 1) {
        p.node.destroy()
        props.splice(i, 1)
        continue
      }
      const x = p.at.x * CELL, y = p.at.y * CELL
      if (p.kind === 'can') {
        const tilt = k < 0.25 ? k / 0.25 : k > 0.8 ? (1 - k) / 0.2 : 1
        p.node.position.set(Math.round(x - 14), Math.round(y - 6 - (1 - Math.min(1, k * 4)) * 8))
        p.node.rotation = tilt * 0.55
        p.node.alpha = k > 0.85 ? (1 - k) / 0.15 : Math.min(1, k * 6)
      } else {
        const up = Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * 26
        p.node.position.set(Math.round(x), Math.round(y - up))
        p.node.rotation = Math.sin(k * Math.PI * 3) * 0.15
        p.node.scale.set(k < 0.15 ? 0.5 + k * 3.3 : 1)
        p.node.alpha = k > 0.6 ? (1 - k) / 0.4 : 1
      }
    }
  }

  /** Эффект в точке мира (клетки) — для отклика на действия игрока. */
  const burst = (kind: Burst, at: Point, nowMs: number) => fx.burst(kind, at.x * CELL, at.y * CELL, nowMs)

  return {
    render, screenToCell, cellToScreen, popup, burst, waterCan, honeyJar,
    zoomAt: cam.zoomAt, panBy: cam.panBy, focus: cam.focus, currentGlade: cam.current, reachable: cam.reachable,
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
/** Смесь двух цветов 0xRRGGBB: k = 0 — a, k = 1 — b. */
function mix(a: number, b: number, k: number) {
  const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k) << shift
  return ch(16) | ch(8) | ch(0)
}

/** Роса на политой грядке: капли на кустах мерцают по очереди, на земле между кустами — отблески воды. */
const DEW_SPOTS = [[16, 13], [24, 22], [44, 12], [50, 21], [15, 33], [23, 40], [43, 31], [51, 39], [34, 26]] as const
function drawDew(view: ObjectView, wetness: number, nowMs: number, seed: number) {
  if (wetness <= 0) {
    if (view.dew) view.dew.visible = false
    return
  }
  if (!view.dew) {
    view.dew = new Graphics()
    view.root.addChild(view.dew)
  }
  const g = view.dew
  g.visible = true
  g.clear()
  g.rect(30, 19, 4, 1).rect(29, 33, 5, 1).rect(14, 47, 6, 1).rect(42, 48, 7, 1).fill({ color: 0x8fd8ff, alpha: 0.55 * wetness }) // вода на земле
  DEW_SPOTS.forEach(([x, y], i) => {
    const twinkle = Math.max(0, Math.sin(nowMs / 320 + i * 1.9 + seed))
    g.rect(x, y, 2, 2).fill({ color: 0xbfe9ff, alpha: (0.35 + 0.65 * twinkle) * wetness })
    if (twinkle > 0.8) g.rect(x + 0.5, y - 1, 1, 1).rect(x + 0.5, y + 2, 1, 1).fill({ color: 0xffffff, alpha: wetness })
  })
}

const FALL_MS = 300
const SETTLE_MS = 280
const BUILT_LABEL: Record<BuildingType, string> = { hive: 'Новый улей!', flower: 'Новая грядка!', extractor: 'Медогонка готова!', shop: 'Лавка открыта!' }

/** Падение сверху с ускорением, затем «пружинка»: сплющилась, подпрыгнула, встала. */
function dropIn(view: ObjectView, t: number) {
  if (t < FALL_MS) {
    const k = t / FALL_MS
    view.root.position.y -= Math.round(60 * (1 - k * k))
    view.root.scale.set(0.92, 1.08)
    return
  }
  const q = (t - FALL_MS) / SETTLE_MS
  const sy = 1 - 0.2 * Math.sin(q * Math.PI * 2) * (1 - q)
  view.root.scale.set(2 - sy, sy)
}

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
const SPOT_ORDER = [0, 3, 1, 2, 5, 6, 4, 7] // углы грядки накрест, потом внутренние

/** Место пчелы на прилётной доске: пчёлы улья распределены вдоль всей передней стенки. */
function boardSlot(hive: Hive, place: { index: number; count: number }): Point {
  const t = place.count > 1 ? place.index / (place.count - 1) : 0.5
  // прилётная доска спрайта — от 17 до 47 px по x, верх на 53 px объекта
  return { x: hive.x + (17 + t * 30) / CELL, y: hive.y + 53 / CELL }
}

/** Место ожидания: дуга над крышей и по бокам улья, с промежутками — не толпа под летком. */
function waitSlot(hive: Hive, place: { index: number; count: number }, bee: Bee, nowMs: number): Point {
  const c = centerOf(hive)
  const t = (place.index + 0.5) / Math.max(1, place.count)
  const a = Math.PI * (1.08 + t * 0.84) // от левого бока через верх к правому
  const drift = Math.sin(nowMs / 900 + bee.id * 1.7)
  const tall = (hive.level - 1) * 0.33 // надставки поднимают крышу — дуга ожидания поднимается вместе с ней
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
  // дуга + лёгкое «петляние» в полёте: пчёлы не летят по линейке
  const arc = (p: Point) => ({ x: p.x + Math.sin(k * Math.PI * 4 + bee.id) * 0.07 * Math.sin(k * Math.PI), y: p.y - Math.sin(k * Math.PI) * lift })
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
  drawStatic: (g: Graphics) => void, drawDynamic: (g: Graphics) => void, key: string, nowMs: number, skin?: Skin,
): ObjectView {
  let view = views.get(o.id)
  if (!view) {
    const root = new Container()
    root.pivot.set(CELL, 2 * CELL) // масштаб «вырастания» — от середины основания
    const base = new Graphics()
    drawStatic(base)
    const sprite = new Sprite()
    const dynamic = new Graphics()
    root.addChild(base, sprite, dynamic)
    world.addChild(root)
    view = { root, skin: sprite, dynamic, key: '\0', born: nowMs - 1000, dropAt: null, landed: true }
    views.set(o.id, view)
  }
  view.root.position.set((o.x + 1) * CELL, (o.y + 2) * CELL)
  if (skin) {
    view.skin.texture = skin.texture
    view.skin.anchor.set(skin.ax, skin.ay)
    view.skin.position.set(skin.x, skin.y)
  }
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

/** Леток на спрайте улья, px объекта. */
const ENTRANCE = { x: 32, y: 51 }
const hiveSkin = (level: number): Skin => ({ texture: ART.hive[level - 1]!, x: 32, y: HIVE_BASE, ax: 0.5, ay: 1 })
const EXTRACTOR_SKIN = (): Skin => ({ texture: ART.extractor, x: 32, y: 61, ax: 0.5, ay: 1 })
const SHOP_SKIN = (): Skin => ({ texture: ART.shop, x: 32, y: 61, ax: 0.5, ay: 1 })
const BUSH_SKIN = (): Skin => ({ texture: ART.bed, x: BUSH_AT.x, y: BUSH_AT.y, ax: 0, ay: 0 })

const STATIC_DRAW: Record<BuildingType, (g: Graphics) => void> = {
  hive: (g) => {
    drawHive(g)
    const lvl = CONFIG.hiveLevels[0]!
    drawHiveBody(g, { level: 1, honey: 0, honeyCap: lvl.honey, nectar: 0, nectarCap: lvl.nectar, harvestable: false, focus: false })
  },
  flower: (g) => { drawFlowerBed(g); drawBlooms(g, BLOOM_SPOTS.length) },
  extractor: drawExtractor,
  shop: drawShop,
}

function drawGhost(type: BuildingType): Container {
  const g = new Graphics()
  STATIC_DRAW[type](g)
  const skin = { hive: hiveSkin(1), flower: BUSH_SKIN(), extractor: EXTRACTOR_SKIN(), shop: SHOP_SKIN() }[type]
  const sprite = new Sprite(skin.texture)
  sprite.anchor.set(skin.ax, skin.ay)
  sprite.position.set(skin.x, skin.y)
  const node = new Container()
  node.addChild(sprite, g)
  return node
}

const slotFrame = (g: Graphics, slot: { x: number; y: number }) => g.roundRect(slot.x * CELL - 3, slot.y * CELL - 3, 2 * CELL + 6, 2 * CELL + 6, 6)

/** Свободное место под курсором — светлая рамка (в режиме покупки вместо неё ярче силуэт). */
function drawHover(g: Graphics, ui: Overlay) {
  g.clear()
  const slot = ui.hoverSlot && !ui.placing ? findSlot(ui.hoverSlot) : undefined
  if (slot) slotFrame(g, slot).fill({ color: C.cream, alpha: 0.12 }).stroke({ width: 2, color: C.cream, alpha: 0.7 })
}

function drawSelection(g: Graphics, state: GameState, ui: Overlay, nowMs: number) {
  g.clear()
  const sel = ui.selection
  if (!sel) return
  const pulse = 0.65 + Math.sin(nowMs / 200) * 0.35
  if (sel.kind === 'object') {
    const o = allObjects(state).find((x) => x.id === sel.id)
    if (o) g.roundRect(o.x * CELL - 3, o.y * CELL - 3, 2 * CELL + 6, 2 * CELL + 6, 6).stroke({ width: 3, color: C.gold, alpha: pulse })
  } else if (sel.kind === 'slot') {
    const slot = findSlot(sel.id)
    if (slot) slotFrame(g, slot).stroke({ width: 3, color: C.gold, alpha: pulse })
  } else {
    const i = state.plots.findIndex((p) => p.id === sel.id)
    const w = CONFIG.gladeWidth * CELL
    if (i >= 0) g.rect(i * w + 4, 4, w - 8, CONFIG.gladeHeight * CELL - 8).stroke({ width: 4, color: C.gold, alpha: pulse })
  }
}
