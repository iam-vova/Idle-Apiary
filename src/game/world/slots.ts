import { CONFIG, type Config } from '../model/config'
import { allObjects } from './grid'
import type { BuildingType, GameState, GridObject, Plot } from '../model/state'

// Места под постройки. Поляны идут лентой слева направо, каждая — gladeWidth × gladeHeight клеток.
// Внутри поляны всё расставлено заранее: ряды 0–1 — опушка (деревья, домик), ульи в рядах 2–3,
// под каждым ульем грядки в рядах 4–5 и 6–7 (первый рейс — 2 клетки), ряд 8 — тропинка.
// На первой поляне справа — места медогонки и лавки. Объект 2×2 стоит левым верхним углом в (x, y);
// место занято, если на его координатах стоит объект — отдельного поля «место» у объекта нет.

export interface Slot {
  id: string // 'g0:h1'
  kind: BuildingType
  plot: string // id поляны
  x: number // клетки мира
  y: number
}

type Local = readonly [kind: BuildingType, x: number, y: number]

// Координаты — доли клеток: места чуть сдвинуты, чтобы ряды не выглядели конвейером. Ограничения разметки:
// ульи y ≤ 2, первый ряд грядок y 4–4.1, второй y 6–6.1 (тропинка с ряда 8), между соседями ≥ 2 клеток.
// Первый улей и грядка под ним — ровно на 2 клетки: на этом рейсе стоит стартовый темп.
const HOME: readonly Local[] = [
  ['hive', 3, 2], ['hive', 6.4, 1.8], ['hive', 9.6, 1.9],
  ['flower', 3, 4], ['flower', 6.7, 4.1], ['flower', 9.9, 4],
  ['flower', 2.5, 6.1], ['flower', 5.8, 6.1], ['flower', 9.1, 6.1],
  ['extractor', 12, 1.7], ['shop', 11.9, 5.4],
]

const WILD: readonly Local[] = [
  ['hive', 1.2, 2], ['hive', 4.5, 1.7], ['hive', 7.6, 2], ['hive', 10.9, 1.8],
  ['flower', 0.8, 4], ['flower', 4.1, 4.1], ['flower', 7.8, 4], ['flower', 11.1, 4.1],
  ['flower', 1.9, 6.1], ['flower', 5.3, 6.1], ['flower', 8.6, 6.1], ['flower', 11.9, 6.1],
]

const PREFIX: Record<BuildingType, string> = { hive: 'h', flower: 'f', extractor: 'x', shop: 's' }

/** Все места всех полян в порядке: поляна, затем как в разметке. Порядок — это и порядок «следующего свободного». */
export function allSlots(cfg: Config = CONFIG): Slot[] {
  return cfg.glades.flatMap((glade, index) => {
    const counters: Partial<Record<BuildingType, number>> = {}
    return (index === 0 ? HOME : WILD).map(([kind, x, y]) => {
      const n = (counters[kind] = (counters[kind] ?? 0) + 1)
      return { id: `${glade.id}:${PREFIX[kind]}${n}`, kind, plot: glade.id, x: index * cfg.gladeWidth + x, y }
    })
  })
}

let cache: { cfg: Config; slots: Slot[] } | null = null
const slotsOf = (cfg: Config) => (cache?.cfg === cfg ? cache.slots : (cache = { cfg, slots: allSlots(cfg) }).slots)

export const findSlot = (id: string, cfg: Config = CONFIG) => slotsOf(cfg).find((s) => s.id === id)

export const occupant = (state: GameState, slot: Slot) => allObjects(state).find((o) => o.x === slot.x && o.y === slot.y)

export const isPlotOpen = (state: GameState, plotId: string) => state.plots.some((p) => p.id === plotId && p.unlocked)

/** Свободные места открытых полян, куда можно поставить постройку этого типа. */
export const freeSlots = (state: GameState, kind: BuildingType, cfg: Config = CONFIG) =>
  slotsOf(cfg).filter((s) => s.kind === kind && isPlotOpen(state, s.plot) && !occupant(state, s))

/** Поляны открываются по порядку: купить можно только первую закрытую. */
export const nextPlot = (state: GameState): Plot | undefined => state.plots.find((p) => !p.unlocked)

/** Место, на котором стоит объект (у каждого объекта, поставленного командой, оно есть). */
export const slotOf = (o: GridObject, cfg: Config = CONFIG) => slotsOf(cfg).find((s) => s.x === o.x && s.y === o.y)

/** Место, в чьи клетки 2×2 попадает клетка (cx, cy). */
export const slotAt = (cx: number, cy: number, cfg: Config = CONFIG) =>
  slotsOf(cfg).find((s) => cx >= s.x && cx < s.x + 2 && cy >= s.y && cy < s.y + 2)

/** Поляна под клеткой (лента идёт по x). */
export const plotIndexAt = (cx: number, cy: number, cfg: Config = CONFIG) =>
  cy >= 0 && cy < cfg.gladeHeight && cx >= 0 ? Math.floor(cx / cfg.gladeWidth) : -1
