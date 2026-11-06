import type { Container } from 'pixi.js'
import { CONFIG } from '../../game/model/config'
import { centerOf } from '../../game/world/grid'
import type { Bee, FlowerBed, GameState, Hive, Point } from '../../game/model/state'
import { beeStateDuration } from '../../game/systems/simulation'
import type { Effects } from './effects'
import { CELL } from '../draw/landscape'
import { ENTRANCE } from './objects'
import { BLOOM_SPOTS, createBee, type BeeView } from '../draw/sprites'

// Пчёлы: где нарисовать каждую по её состоянию в симуляции, плавные перелёты между расчётными точками,
// свой цветок на грядке и своё место на прилётной доске. Сдачу нектара пчёлы замечают сами
// (была с ношей — стала без) и показывают каплей, влетающей в леток.

export function createBees(layer: Container, fx: Effects) {
  const views = new Map<number, BeeView>()
  /** Что было в прошлом кадре — чтобы заметить сдачу нектара. */
  const lastState = new Map<number, { state: Bee['state']; carrying: number }>()
  /** Цветок, к которому летит пчела: свой у каждой, держится весь рейс, чтобы сборщицы не слипались. */
  const landing = new Map<number, { flowerId: number; spot: number; from: Point; at: Point }>()
  /** Последняя сдача нектара в улей — для короткого «вздрагивания» улья. */
  const delivered = new Map<number, number>()

  /** ready — не первый кадр: на первом всё «новое» — просто загруженное, без эффектов. */
  function render(state: GameState, nowMs: number, extra: number, ready: boolean) {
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
      let view = views.get(bee.id)
      if (!view) {
        view = createBee()
        views.set(bee.id, view)
        layer.addChild(view.root)
        if (ready) fx.burst('sparkle', hive.x * CELL + ENTRANCE.x, hive.y * CELL + ENTRANCE.y, nowMs) // новая пчела — у летка
      }

      const members = crew.get(bee.hiveId)!
      const place = { index: members.indexOf(bee.id), count: members.length }

      // сдала нектар: была на возврате с ношей, теперь нет — капля перетекает с пчелы в леток,
      // леток вспыхивает, улей чуть «вздрагивает»
      const prev = lastState.get(bee.id)
      if (ready && prev?.state === 'Returning' && prev.carrying > 0 && bee.state !== 'Returning') {
        const board = boardSlot(hive, place)
        fx.flow((board.x) * CELL, (board.y + 0.25) * CELL, hive.x * CELL + ENTRANCE.x, hive.y * CELL + ENTRANCE.y, nowMs)
        fx.burst('entrance', hive.x * CELL + ENTRANCE.x, hive.y * CELL + ENTRANCE.y, nowMs) // леток
        delivered.set(hive.id, nowMs)
      }
      lastState.set(bee.id, { state: bee.state, carrying: bee.carryingNectar })

      const target = beePosition(bee, hive, flower, extra, nowMs, spot, place)
      // Расчётная точка может прыгнуть: вернулась на доску → место ожидания над крышей, ожидание → доска при вылете.
      // Рисуем пчелу догоняющей эту точку со скоростью полёта — она перелетает, а не исчезает в одном месте
      // и появляется в другом. В обычном полёте точка движется плавно, и пчела идёт по ней почти без отставания.
      const dt = Math.min(0.1, Math.max(0, (nowMs - view.lastMs) / 1000))
      view.lastMs = nowMs
      const p = view.at ?? { ...target }
      const mx = target.x - p.x, my = target.y - p.y, dist = Math.hypot(mx, my)
      const step = Math.max(dist * Math.min(1, dt * 14), CONFIG.beeSpeed * 1.5 * dt)
      const catching = dist > 0.15 // догоняет — смотрит туда, куда летит
      if (dist <= step) Object.assign(p, target)
      else Object.assign(p, { x: p.x + (mx / dist) * step, y: p.y + (my / dist) * step })
      view.at = p
      const bob = Math.sin(nowMs / 90 + bee.id) * 1.5
      view.root.position.set(p.x * CELL, p.y * CELL + bob)
      view.root.zIndex = p.y * CELL + CELL // чуть «выше» земли в точке, где летит
      const dx = catching ? mx : beeHeading(bee, hive, spot)
      const s = Math.abs(view.root.scale.y)
      if (dx !== 0) view.root.scale.x = dx > 0 ? s : -s
      view.wings.scale.y = 0.55 + Math.abs(Math.sin(nowMs / 28 + bee.id)) * 0.6 // взмахи
      view.drop.visible = bee.state === 'Returning' && bee.carryingNectar > 0
    }
    for (const [id, view] of views) {
      if (seen.has(id)) continue
      view.root.destroy({ children: true })
      views.delete(id)
    }
    for (const id of lastState.keys()) if (!seen.has(id)) lastState.delete(id)
    for (const id of landing.keys()) if (!seen.has(id)) landing.delete(id)
  }

  /**
   * Точка посадки пчелы. Пока пчела летит к цветнику или собирает — свободный цветок этого куста,
   * закреплённый на весь рейс. На возврате — та же точка как старт (симуляция стартует из центра куста,
   * и без этого пчела прыгала бы со своего цветка в центр).
   */
  function landingFor(bee: Bee, flower: FlowerBed | undefined): Point | null {
    const held = landing.get(bee.id)
    if (flower) {
      if (held?.flowerId === flower.id) return { x: flower.x + held.at.x, y: flower.y + held.at.y }
      const taken = new Set([...landing.values()].filter((l) => l.flowerId === flower.id).map((l) => l.spot))
      const spot = SPOT_ORDER.find((i) => !taken.has(i)) ?? SPOT_ORDER[bee.id % SPOT_ORDER.length]!
      const [sx, sy] = BLOOM_SPOTS[spot]!
      const at = { x: sx / CELL, y: sy / CELL - 0.15 }
      landing.set(bee.id, { flowerId: flower.id, spot, from: centerOf(flower), at })
      return { x: flower.x + at.x, y: flower.y + at.y }
    }
    if (bee.state === 'Returning' && held && bee.legFrom && bee.legFrom.x === held.from.x && bee.legFrom.y === held.from.y) {
      return { x: held.from.x - 1 + held.at.x, y: held.from.y - 1 + held.at.y }
    }
    landing.delete(bee.id)
    return null
  }

  return { render, deliveredAt: (hiveId: number) => delivered.get(hiveId) }
}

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
