import { buildBoard, buildFestival } from '../game/slice/homestead'
import { CAMPAIGN_SITES, JAR_SITES, type BuildKind, type BuildSites } from '../game/world/build-sites'
import type { CommandResult } from '../game/commands/commands'
import type { Variety } from '../game/model/config'
import type { FarmAction } from '../view-models/upgrade-offers'
import {
  buildBlenderBed,
  buildBlenderHive,
  buildBlenderWorkshop,
  purchaseBlenderUpgrade,
  upgradeBlenderMelter,
  upgradeBlenderWell,
  upgradeBlenderWorkshop,
  type BlenderProduction,
} from './blender-production'
import { buildJarBed, buildJarHive, jarUpgrade } from './jar-production'
import { upgradeWorkshop } from '../game/slice/statue'

/** Правила сценария: где строить, как строить и как покупать улучшения. Интерфейс только выбирает и озвучивает. */
export interface ScenarioRules {
  sites: BuildSites
  build(session: BlenderProduction, kind: BuildKind): CommandResult
  act(session: BlenderProduction, action: FarmAction): CommandResult
}

const BED: Partial<Record<BuildKind, Variety>> = {
  flower: 'clover',
  lavenderBed: 'lavender',
  buckwheatBed: 'buckwheat',
}
const HIVE: Partial<Record<BuildKind, Variety>> = {
  hive: 'clover',
  lavenderHive: 'lavender',
  buckwheatHive: 'buckwheat',
}
const done = (ok: boolean): CommandResult => (ok ? { ok } : { ok, error: 'notEnoughCoins' })

/** «Маленькая пасека»: сорта на своих полянах, доска и площадка фестиваля. */
export const CAMPAIGN_RULES: ScenarioRules = {
  sites: CAMPAIGN_SITES,
  build(session, kind) {
    if (kind === 'board') return done(buildBoard(session.homestead))
    if (kind === 'festival') return done(buildFestival(session.homestead))
    if (kind === 'well') return upgradeBlenderWell(session)
    if (kind === 'extractor' || kind === 'shop') return buildBlenderWorkshop(session, kind)
    const bed = BED[kind]
    return bed ? buildBlenderBed(session, bed) : buildBlenderHive(session, HIVE[kind])
  },
  act(session, action) {
    switch (action.kind) {
      case 'well':
        return upgradeBlenderWell(session)
      case 'extractor':
      case 'shop':
        return upgradeBlenderWorkshop(session, action.kind)
      case 'melter':
        return upgradeBlenderMelter(session)
      case 'statueMelter':
        return { ok: false, error: 'notFound' }
      default:
        return purchaseBlenderUpgrade(session, action)
    }
  },
}

/** «Большая банка»: только клевер, постройки и уровни открываются по наполнению банки. */
export const JAR_SCENARIO_RULES: ScenarioRules = {
  sites: JAR_SITES,
  build(session, kind) {
    if (kind === 'hive') return buildJarHive(session)
    if (kind === 'flower') return buildJarBed(session)
    if (kind === 'well' || kind === 'extractor' || kind === 'shop') return jarUpgrade(session, { kind })
    return { ok: false, error: 'notFound' }
  },
  act: jarUpgrade,
}

/** «Восковой шедевр»: как банка, но на месте медогонки — восковая мастерская. */
export const STATUE_SCENARIO_RULES: ScenarioRules = {
  sites: JAR_SITES,
  build(session, kind) {
    if (kind === 'extractor') return upgradeWorkshop(session.game)
    return JAR_SCENARIO_RULES.build(session, kind)
  },
  act(session, action) {
    if (action.kind === 'extractor') return upgradeWorkshop(session.game)
    return jarUpgrade(session, action)
  },
}
