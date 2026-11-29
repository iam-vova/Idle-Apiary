import type { GameState, Hive } from '../../game/model/state'
import { slotOf } from '../../game/world/slots'
import type { Point3 } from './flight'

export const HIVE_SITE = { slotId: 'g0:h2', position: { x: .65, y: 1.65, z: 0 } } as const
export type BuildKind = 'hive' | 'board'
export const BOARD_SITE = 'board'
export type SceneSelection = { kind: 'board' } | { kind: 'hive' | 'flower'; id: number } | { kind: 'site'; slotId: string }
export interface FarmInteraction { selection: SceneSelection | null; building: boolean; siteChosen: boolean; buildKind?: BuildKind; boardOwned?: boolean; boardPending?: boolean }
export const secondHive = (game: GameState | null): Hive | undefined => game?.hives.find(hive => slotOf(hive)?.id === HIVE_SITE.slotId)
export const hiveEntrance = (hive: Hive, entrance: Point3, site: Point3 = HIVE_SITE.position): Point3 => slotOf(hive)?.id === HIVE_SITE.slotId
  ? { x: entrance.x + site.x, y: entrance.y + site.y, z: entrance.z }
  : entrance
