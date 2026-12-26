import type { GameState, GridObject, Hive } from '../../game/model/state'
import { slotOf } from '../../game/world/slots'
import { BOARD_SITE, FESTIVAL_SITE, WELL_SITE, type BuildKind } from '../../game/world/build-sites'

export const HIVE_SITE = { slotId: 'g0:h2', position: { x: 0.65, y: 1.65, z: 0 } } as const
/** Слой карты Blender для места ядра. */
export const SLOT_LAYER: Readonly<Record<string, string>> = {
  'g0:h1': 'hive_1',
  'g0:h2': 'hive_2',
  'g1:h1': 'hive_3',
  'g0:f1': 'bed_clover_1',
  'g0:f2': 'bed_clover_2',
  'g0:f3': 'bed_clover_3',
  'g0:f4': 'bed_clover_4',
  'g1:f1': 'bed_lavender_5',
  'g1:f2': 'bed_lavender_6',
  'g2:h1': 'hive_4',
  'g2:f1': 'bed_buckwheat_7',
  'g2:f2': 'bed_buckwheat_8',
  'g0:x1': 'extractor',
  'g0:s1': 'shop',
  [BOARD_SITE]: 'board',
  [WELL_SITE]: 'well',
  [FESTIVAL_SITE]: 'festival',
}
/** Слой карты для места. */
export const slotLayer = (slot: string) => SLOT_LAYER[slot]
/** Слой карты, на котором стоит улей или клумба. */
export const layerOf = (obj: GridObject & { variety?: string }) => {
  const slot = slotOf(obj)?.id
  return slot ? slotLayer(slot) : undefined
}
export type SceneSelection =
  | { kind: 'board' }
  | { kind: 'well' }
  | { kind: 'festival' }
  | { kind: 'extractor' }
  | { kind: 'shop' }
  | { kind: 'melter' }
  | { kind: 'hive' | 'flower'; id: number }
  | { kind: 'site'; slotId: string }
  | { kind: 'keeper' }
  | { kind: 'house' }
export interface FarmInteraction {
  selection: SceneSelection | null
  /** Постройка под карточкой магазина улучшений, на которую навели: такое же кольцо, как у выбранной. */
  hover?: SceneSelection | null
  building: boolean
  siteChosen: boolean
  buildKind?: BuildKind
  /** Место, где встанет постройка (по правилам сценария); null — строить негде. */
  buildSite?: string | null
  boardOwned?: boolean
  boardPending?: boolean
  /** Площадка фестиваля: none — не построена. */
  festival?: 'none' | 'built' | 'done'
  /** Наряд площадки 0–3: сколько этапов фестиваля пройдено (после праздника — 3). */
  festivalLevel?: number
  /**
   * Площадка ещё не куплена, а мёд к фестивалю копится: каким будет праздник (0–3), полупрозрачно на её месте.
   * undefined — не показывать.
   */
  festivalDream?: number
  /**
   * Заказ на пути к покупателю: упакован (packing), покупатель идёт (arriving, eta — через сколько секунд
   * придёт по часам игры), ждёт (waiting), передача (handover); null — передавать нечего.
   */
  order?: { id: number; phase: 'packing' | 'arriving' | 'waiting' | 'handover'; eta?: number } | null
  /** Ящик заказа на столе у доски: сколько мёда для него уже собрано (0…1) и нужны ли изделия из воска. */
  crate?: { fill: number; wax: boolean } | null
}
export const secondHive = (game: GameState | null): Hive | undefined =>
  game?.hives.find((hive) => slotOf(hive)?.id === HIVE_SITE.slotId)
