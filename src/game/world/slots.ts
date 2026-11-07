import { CONFIG, type Config, type Glade } from '../model/config'
import { allObjects } from './grid'
import type { BuildingType, GameState, GridObject, Plot } from '../model/state'

// Места под постройки. Поляны — прямоугольники на карте (config.glades), внутри каждой всё расставлено заранее
// по её раскладке. Объект 2×2 стоит левым верхним углом в (x, y); место занято, если на его координатах стоит
// объект — отдельного поля «место» у объекта нет.

export interface Slot {
  id: string // 'g0:h1'
  kind: BuildingType
  plot: string // id поляны
  x: number // клетки мира
  y: number
}

type Local = readonly [kind: BuildingType, x: number, y: number]

// Координаты — от левого верхнего угла поляны, доли клеток: места чуть сдвинуты, чтобы ряды не выглядели
// конвейером. Ограничения: внутри поляны, между соседними рядами ≥ 2 клеток, в ряду — ≥ 2 клеток по x.
// Первый улей и грядка под ним — ровно на 2 клетки: на этом рейсе стоит стартовый темп.
const LAYOUTS: Record<Glade['layout'], readonly Local[]> = {
  // 14×9: слева домик, ульи в ряд 2, грядки в ряды 4 и 6, справа медогонка и лавка; ряд 8 — тропинка
  home: [
    ['hive', 3, 2], ['hive', 6.4, 1.8], ['hive', 9.6, 1.9],
    ['flower', 3, 4], ['flower', 6.7, 4.1], ['flower', 9.9, 4],
    ['flower', 2.5, 6.1], ['flower', 5.8, 6.1], ['flower', 9.1, 6.1],
    ['extractor', 12, 1.7], ['shop', 11.9, 5.4],
  ],
  // 9×9 сбоку от дома: три улья, под ними два ряда грядок; ряд 8 — тропинка
  side: [
    ['hive', 0.6, 2], ['hive', 3.6, 1.8], ['hive', 6.6, 2],
    ['flower', 0.4, 4], ['flower', 3.5, 4.1], ['flower', 6.8, 4],
    ['flower', 1.1, 6.1], ['flower', 4.2, 6.1], ['flower', 6.9, 6],
  ],
  // 14×7 над и под домом: четыре улья и грядка под каждым
  wide: [
    ['hive', 1.2, 1.5], ['hive', 4.5, 1.3], ['hive', 7.6, 1.6], ['hive', 10.9, 1.4],
    ['flower', 0.8, 3.7], ['flower', 4.1, 3.8], ['flower', 7.8, 3.7], ['flower', 11.1, 3.8],
  ],
}

const PREFIX: Record<BuildingType, string> = { hive: 'h', flower: 'f', extractor: 'x', shop: 's' }

/** Все места всех полян в порядке: поляна, затем как в разметке. Порядок — это и порядок «следующего свободного». */
export function allSlots(cfg: Config = CONFIG): Slot[] {
  return cfg.glades.flatMap((glade) => {
    const counters: Partial<Record<BuildingType, number>> = {}
    return LAYOUTS[glade.layout].map(([kind, x, y]) => {
      const n = (counters[kind] = (counters[kind] ?? 0) + 1)
      return { id: `${glade.id}:${PREFIX[kind]}${n}`, kind, plot: glade.id, x: glade.x + x, y: glade.y + y }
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

/** Номер поляны под клеткой; -1 — лес между полянами или за краем карты. */
export const plotIndexAt = (cx: number, cy: number, cfg: Config = CONFIG) =>
  cfg.glades.findIndex((g) => cx >= g.x && cx < g.x + g.w && cy >= g.y && cy < g.y + g.h)
