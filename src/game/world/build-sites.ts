import type { GameState } from '../model/state'
import { findSlot, occupant } from './slots'

/** Что строится: ульи и клумбы сортов, доска, колодец, медогонка, лавка, воскоплавка и площадка фестиваля (открытие по главам — в services/blender-build). */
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
/** Места вне сетки ядра: у доски, колодца и площадки фестиваля место одно. */
export const BOARD_SITE = 'board',
  WELL_SITE = 'well',
  FESTIVAL_SITE = 'festival'

/** Места ядра по виду постройки, в порядке выбора: строится первое свободное. У каждого сценария — свои. */
export type BuildSites = Readonly<Record<Exclude<BuildKind, 'board' | 'well' | 'festival'>, readonly string[]>>

/** «Маленькая пасека»: у каждого сорта своя поляна во дворе. */
export const CAMPAIGN_SITES: BuildSites = {
  hive: ['g0:h1', 'g0:h2'],
  // 3-я и 4-я — клеверный сад у колодца (глава 4)
  flower: ['g0:f1', 'g0:f2', 'g0:f3', 'g0:f4'],
  lavenderHive: ['g1:h1'],
  lavenderBed: ['g1:f1', 'g1:f2'],
  buckwheatHive: ['g2:h1'],
  buckwheatBed: ['g2:f1', 'g2:f2'],
  extractor: ['g0:x1'],
  shop: ['g0:s1'],
}

/** «Большая банка»: только клевер — ульи и цветники занимают и лавандовые, и гречишные места. */
export const JAR_SITES: BuildSites = {
  ...CAMPAIGN_SITES,
  hive: ['g0:h1', 'g0:h2', 'g1:h1', 'g2:h1'],
  flower: ['g0:f1', 'g0:f2', 'g1:f1', 'g1:f2', 'g2:f1', 'g2:f2'],
  lavenderHive: [],
  lavenderBed: [],
  buckwheatHive: [],
  buckwheatBed: [],
}

/** Где построится постройка сейчас: первое свободное место по правилам сценария; null — строить негде. */
export function buildSlot(game: GameState | null, kind: BuildKind, sites: BuildSites = CAMPAIGN_SITES): string | null {
  if (kind === 'board') return BOARD_SITE
  if (kind === 'festival') return FESTIVAL_SITE
  if (!game) return null
  if (kind === 'well') return game.wellLevel === 0 ? WELL_SITE : null
  return sites[kind].find((id) => !occupant(game, findSlot(id)!)) ?? null
}
