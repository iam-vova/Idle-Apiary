import type { GameState, GridObject, Hive } from '../../game/model/state'
import { slotOf } from '../../game/world/slots'
import { valleyLayerId } from './farm'
import { BOARD_SITE, FESTIVAL_SITE, WELL_SITE, type BuildKind } from '../../game/world/build-sites'

export const HIVE_SITE = { slotId: 'g0:h2', position: { x: 0.65, y: 1.65, z: 0 } } as const
/** Слой карты Blender для места ядра. */
export const SLOT_LAYER: Readonly<Record<string, string>> = {
  'g0:h1': 'hive_1',
  'g0:h2': 'hive_2',
  'g1:h1': 'hive_3',
  'g0:f1': 'bed_clover_1',
  'g0:f2': 'bed_clover_2',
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
/** Слой карты для места: во дворе он закреплён за местом, в долине (g3, g4) зависит от сорта клумбы. */
export const slotLayer = (slot: string, variety?: string | null) =>
  slot.startsWith('g3:') || slot.startsWith('g4:') ? valleyLayerId(slot, variety) : SLOT_LAYER[slot]
/** Слой карты, на котором стоит улей или клумба. */
export const layerOf = (obj: GridObject & { variety?: string }) => {
  const slot = slotOf(obj)?.id
  return slot ? slotLayer(slot, obj.variety) : undefined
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
export interface FarmInteraction {
  selection: SceneSelection | null
  building: boolean
  siteChosen: boolean
  buildKind?: BuildKind
  /** Место, где встанет постройка (по правилам сценария); null — строить негде. */
  buildSite?: string | null
  /** Сорт строящейся клумбы: в долине от него зависит модель. */
  buildVariety?: string
  boardOwned?: boolean
  boardPending?: boolean
  /** Площадка фестиваля: none — не построена. */
  festival?: 'none' | 'built' | 'done'
  /**
   * Заказ на пути к покупателю: упакован (packing), покупатель идёт (arriving, eta — через сколько секунд
   * придёт по часам игры), ждёт (waiting), передача (handover); null — передавать нечего.
   */
  order?: { id: number; phase: 'packing' | 'arriving' | 'waiting' | 'handover'; eta?: number } | null
}
export const secondHive = (game: GameState | null): Hive | undefined =>
  game?.hives.find((hive) => slotOf(hive)?.id === HIVE_SITE.slotId)
