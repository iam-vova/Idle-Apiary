import type { GameState, GridObject, Hive } from '../../game/model/state'
import { findSlot, occupant, slotOf } from '../../game/world/slots'
import type { Point3 } from './flight'

export const HIVE_SITE = { slotId: 'g0:h2', position: { x: 0.65, y: 1.65, z: 0 } } as const
/** Что строится: ульи и клумбы сортов, доска, колодец; в главе 5 — медогонка, лавка и площадка фестиваля. */
export type BuildKind =
  | 'hive'
  | 'flower'
  | 'board'
  | 'lavenderHive'
  | 'lavenderBed'
  | 'well'
  | 'buckwheatHive'
  | 'buckwheatBed'
  | 'extractor'
  | 'shop'
  | 'festival'
export const BOARD_SITE = 'board',
  WELL_SITE = 'well',
  FESTIVAL_SITE = 'festival'
export const FIRST_HIVE_SLOT = 'g0:h1',
  FIRST_BED_SLOT = 'g0:f1'
/** Места ядра по виду постройки: строится первое свободное. */
const SLOTS: Record<Exclude<BuildKind, 'board' | 'well' | 'festival'>, readonly string[]> = {
  hive: ['g0:h1', 'g0:h2'],
  flower: ['g0:f1', 'g0:f2'],
  lavenderHive: ['g1:h1'],
  lavenderBed: ['g1:f1', 'g1:f2'],
  buckwheatHive: ['g2:h1'],
  buckwheatBed: ['g2:f1', 'g2:f2'],
  extractor: ['g0:x1'],
  shop: ['g0:s1'],
}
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
/** Слой карты, на котором стоит улей или клумба. */
export const layerOf = (obj: GridObject) => SLOT_LAYER[slotOf(obj)?.id ?? '']
/** Что построится сейчас: свободное место по виду постройки; null — строить нечего. */
export function buildSlot(game: GameState | null, kind: BuildKind): string | null {
  if (kind === 'board') return BOARD_SITE
  if (kind === 'festival') return FESTIVAL_SITE
  if (!game) return null
  if (kind === 'well') return game.wellLevel === 0 ? WELL_SITE : null
  return SLOTS[kind].find((id) => !occupant(game, findSlot(id)!)) ?? null
}
export type SceneSelection =
  | { kind: 'board' }
  | { kind: 'well' }
  | { kind: 'festival' }
  | { kind: 'extractor' }
  | { kind: 'shop' }
  | { kind: 'hive' | 'flower'; id: number }
  | { kind: 'site'; slotId: string }
export interface FarmInteraction {
  selection: SceneSelection | null
  building: boolean
  siteChosen: boolean
  buildKind?: BuildKind
  boardOwned?: boolean
  boardPending?: boolean
  /** Площадка фестиваля: none — не построена. */
  festival?: 'none' | 'built' | 'done'
}
export const secondHive = (game: GameState | null): Hive | undefined =>
  game?.hives.find((hive) => slotOf(hive)?.id === HIVE_SITE.slotId)
export const hiveEntrance = (hive: Hive, entrance: Point3, site: Point3 = HIVE_SITE.position): Point3 =>
  slotOf(hive)?.id === HIVE_SITE.slotId ? { x: entrance.x + site.x, y: entrance.y + site.y, z: entrance.z } : entrance
