import { CONFIG, type Config } from '../model/config'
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

// Координаты — клетки мира (левый верхний угол постройки 2×2), доли клеток: места чуть сдвинуты, чтобы ряды
// не выглядели конвейером. Раскладка совпадает с нарисованным фоном (assets/art/yard.png): дорожка идёт от
// крыльца вниз и по ряду y ≈ 5.9–6.5 через весь двор к калитке лаванды; от неё вниз — калитка гречишного поля.
// Ограничения: внутри своей поляны, соседние ряды ≥ 2 клеток, в ряду ≥ 2 клеток по x, дорожка свободна.
// Первый улей и грядка под ним — ровно на 2 клетки: на этом рейсе стоит стартовый темп.
const LAYOUTS: Record<string, readonly Local[]> = {
  // двор 11×9: домик слева вверху, ряд ульев и медогонка, грядки под ульями, за дорожкой — грядки и лавка
  g0: [
    ['hive', 3.6, 1.5],
    ['hive', 6.4, 1.6],
    ['flower', 3.6, 3.5],
    // Вторая клумба стоит так, чтобы рейсы от обоих ульев были в той же пропорции, что на карте Blender
    // (улей 1 → клумба 2 — 8,2 м, улей 2 → клумба 2 — 10,3 м при 5,3 м до первой): пчёлы летят с одной скоростью.
    ['flower', 5.7, 4.7],
    ['flower', 0.8, 6.8],
    ['flower', 3.8, 6.8],
    ['extractor', 9, 1.9],
    ['shop', 7.4, 6.7],
  ],
  // лавандовый уголок 5×9 справа: улей, грядка под ним, вторая — за дорожкой
  g1: [
    // На карте Blender лаванда за домом, её улей — во втором ряду пасеки: рейс 11,4 м, вдвое длиннее клеверного.
    ['hive', 12.4, 0.6],
    ['flower', 12.8, 4.8],
    ['flower', 13.2, 6.8],
  ],
  // гречишное поле 16×3 внизу: улей и две грядки. На карте Blender четвёртый улей стоит во втором ряду пасеки,
  // гречиха — за ним у ограды (рейсы 4,0 и 4,7 м): здесь обе грядки в 2,2 клетки от улья — ближайшее без наложения.
  g2: [
    ['hive', 4.2, 9.5],
    ['flower', 2, 9.7],
    ['flower', 6.4, 9.6],
  ],
}

const PREFIX: Record<BuildingType, string> = { hive: 'h', flower: 'f', extractor: 'x', shop: 's' }

/** Все места всех полян в порядке: поляна, затем как в разметке. Порядок — это и порядок «следующего свободного». */
export function allSlots(cfg: Config = CONFIG): Slot[] {
  return cfg.glades.flatMap((glade) => {
    const counters: Partial<Record<BuildingType, number>> = {}
    return (LAYOUTS[glade.id] ?? []).map(([kind, x, y]) => {
      const n = (counters[kind] = (counters[kind] ?? 0) + 1)
      return { id: `${glade.id}:${PREFIX[kind]}${n}`, kind, plot: glade.id, x, y }
    })
  })
}

let cache: { cfg: Config; slots: Slot[] } | null = null
const slotsOf = (cfg: Config) => (cache?.cfg === cfg ? cache.slots : (cache = { cfg, slots: allSlots(cfg) }).slots)

export const findSlot = (id: string, cfg: Config = CONFIG) => slotsOf(cfg).find((s) => s.id === id)

export const occupant = (state: GameState, slot: Slot) =>
  allObjects(state).find((o) => o.x === slot.x && o.y === slot.y)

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
