import type { GameState, Hive } from '../../game/model/state'
import { slotOf } from '../../game/world/slots'
import type { Point3 } from './flight'

export const HIVE_SITE = { slotId: 'g0:h2', position: { x: 0.65, y: 1.65, z: 0 } } as const
export type BuildKind = 'hive' | 'board' | 'flower'
export const BOARD_SITE = 'board'
export const FIRST_HIVE_SLOT = 'g0:h1',
  FIRST_BED_SLOT = 'g0:f1'
/** Что построит «улей» сейчас: первый, второй или уже ничего. */
export const freeHiveSlot = (game: GameState | null) =>
  !game ? null : game.hives.length === 0 ? FIRST_HIVE_SLOT : game.hives.length === 1 ? HIVE_SITE.slotId : null
/** Место постройки по её виду; null — строить нечего. */
export const buildSlot = (game: GameState | null, kind: BuildKind) =>
  kind === 'board'
    ? BOARD_SITE
    : kind === 'flower'
      ? game && !game.flowers.length
        ? FIRST_BED_SLOT
        : null
      : freeHiveSlot(game)
export type SceneSelection =
  { kind: 'board' } | { kind: 'hive' | 'flower'; id: number } | { kind: 'site'; slotId: string }
export interface FarmInteraction {
  selection: SceneSelection | null
  building: boolean
  siteChosen: boolean
  buildKind?: BuildKind
  boardOwned?: boolean
  boardPending?: boolean
}
export const secondHive = (game: GameState | null): Hive | undefined =>
  game?.hives.find((hive) => slotOf(hive)?.id === HIVE_SITE.slotId)
export const hiveEntrance = (hive: Hive, entrance: Point3, site: Point3 = HIVE_SITE.position): Point3 =>
  slotOf(hive)?.id === HIVE_SITE.slotId ? { x: entrance.x + site.x, y: entrance.y + site.y, z: entrance.z } : entrance
