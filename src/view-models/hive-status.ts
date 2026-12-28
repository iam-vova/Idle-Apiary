import { GLADE } from '../game/model/glade'
import { workRate, flowerBonus } from '../game/systems/glade'
import {
  bedRegen,
  bedSlots,
  bedUpgradePrice,
  collectTimeOf,
  CONFIG,
  type Config,
  honeyCapacity,
  nectarCapacity,
  processDuration,
  type Variety,
} from '../game/model/config'
import { buildSlot, type BuildKind } from '../game/world/build-sites'
import { centerOf, distance } from '../game/world/grid'
import type { GameState, Hive } from '../game/model/state'
import { t } from '../i18n'

// Узкое место улья — первое, что мешает производству (ТЗ 6.3: интерфейс объясняет каждое).

/** Что мешает улью работать — код для логики подсказок; текст для игрока — hiveStatus. */
export type HiveProblem = 'honeyFull' | 'noBees' | 'nectarFull' | 'noBeds' | 'fewBeds'

export function hiveProblem(state: GameState, hive: Hive): HiveProblem | null {
  const bees = state.bees.filter((b) => b.hiveId === hive.id)
  if (!state.shop && hive.honey >= honeyCapacity(CONFIG, hive)) return 'honeyFull'
  if (bees.length === 0) return 'noBees'
  if (hive.nectar + hive.reservedNectar >= nectarCapacity(CONFIG, hive)) return 'nectarFull'
  // Пчела ждёт, а свободного цветника (слот + нектар) нет. Только что купленная пчела вылетит
  // в ближайший тик — без проверки цветников она мигала бы этим сообщением.
  const own = state.flowers.filter((f) => f.variety === hive.variety)
  const flowerFree = own.some(
    (f) => f.reservedSlots < bedSlots(CONFIG, f) && f.nectar - f.reservedNectar >= CONFIG.beeCapacity,
  )
  if (bees.some((b) => b.state === 'Idle') && !flowerFree) return own.length === 0 ? 'noBeds' : 'fewBeds'
  return null
}

/** Какая постройка сажает цветник этого сорта. */
export function bedKindOf(variety: Variety): BuildKind {
  return variety === 'clover' ? 'flower' : variety === 'lavender' ? 'lavenderBed' : 'buckwheatBed'
}

/** Можно ли сейчас посадить ещё цветник сорта; по умолчанию — есть ли свободное место. */
export type CanPlant = (variety: Variety) => boolean

/**
 * Чем помочь, когда пчёлам мало цветов: посадить ещё цветник, улучшить уход за своим —
 * или ничем (все места заняты, уход на максимуме): тогда советовать нечего.
 */
export type BedFix = 'plant' | 'care' | null

export function bedFix(state: GameState, variety: Variety, canPlant?: CanPlant): BedFix {
  const plantable = canPlant ? canPlant(variety) : buildSlot(state, bedKindOf(variety)) !== null
  if (plantable) return 'plant'
  const upgradable = state.flowers.some(
    (f) => f.variety === variety && bedUpgradePrice(CONFIG, f, state.flowers) !== null,
  )
  return upgradable ? 'care' : null
}

export function hiveStatus(state: GameState, hive: Hive, canPlant?: CanPlant): string | null {
  const problem = hiveProblem(state, hive)
  const name = t(`hive.varieties.${hive.variety}.name`).toLowerCase()
  switch (problem) {
    case null:
      return null
    case 'honeyFull':
      return t('hive.status.honeyFull')
    case 'noBees':
      return t('hive.status.noBees')
    case 'nectarFull':
      return t('hive.status.nectarFull')
    case 'noBeds':
      return t('hive.status.noBeds', { name })
    case 'fewBeds':
      switch (bedFix(state, hive.variety, canPlant)) {
        case 'plant':
          return t('hive.status.plantMore', { name })
        case 'care':
          return t('hive.status.careMore', { name })
        case null:
          return t('hive.status.bedsMaxed', { name })
      }
  }
}

// ── пропускная способность: во что упирается улей ───────────────────────────

export type HiveLimit = 'bees' | 'beds' | 'processing'

export interface HiveThroughput {
  /** Нектара в минуту, которое могут дать пчёлы, грядки и сколько переработает улей. */
  bees: number
  beds: number
  processing: number
  /** Самое узкое звено — его и надо расширять. */
  limit: HiveLimit
  honeyPerMin: number
}

/**
 * Оценка установившегося темпа улья по трём звеньям цепочки «грядки → пчёлы → переработка».
 * Пчела: груз за рейс (сбор + полёт туда и обратно до ближайшей грядки своего сорта).
 * Грядки: восстановление нектара, но не больше, чем успевают собрать 3 места; грядку делят ульи её сорта.
 * Переработка: 5 нектара за партию. Это оценка, а не симуляция: склады и очереди не учитываются.
 */
export function hiveThroughput(state: GameState, hive: Hive, cfg: Config = CONFIG): HiveThroughput {
  const perMin = 60
  const own = state.flowers.filter((f) => f.variety === hive.variety)
  const center = centerOf(hive)
  const nearest = Math.min(...own.map((f) => distance(center, centerOf(f))))
  const collect = (f: { water: number }) =>
    collectTimeOf(cfg, hive.variety) * (f.water > 0 ? cfg.waterCollectFactor : 1)
  const crew = state.bees.filter((b) => b.hiveId === hive.id)
  const ally = hive[GLADE]
  const { regenFactor } = flowerBonus(state.hives, hive.variety)
  const flight = (2 * nearest) / cfg.beeSpeed
  const pickingTime = own.length ? collect(own[0]!) : Infinity
  const bees = ally
    ? crew.reduce((sum, { id }) => {
        const trip =
          pickingTime / workRate({ id, state: 'Collecting' }, hive) +
          flight / workRate({ id, state: 'Returning' }, hive)
        const extra = ally.kind === 'luna' && id === ally.beeId ? ally.power : 0
        return sum + ((cfg.beeCapacity + extra) * perMin) / trip
      }, 0)
    : (crew.length * cfg.beeCapacity * perMin) / (pickingTime + flight)

  const sharing = state.hives.filter((h) => h.variety === hive.variety).length
  const beds =
    own.reduce((sum, f) => {
      const regen = bedRegen(cfg, f) * regenFactor * (f.water > 0 ? cfg.waterRegenFactor : 1)
      const picking = (bedSlots(cfg, f) * cfg.beeCapacity) / collect(f)
      return sum + Math.min(regen, picking) * perMin
    }, 0) / sharing

  const processing = (cfg.nectarPerHoney * perMin) / processDuration(cfg, state.extractor?.level ?? 0, hive)
  const nectar = Math.min(bees, beds, processing)
  // нет грядок своего сорта — пчёлам и лететь некуда: упирается в грядки
  const limit: HiveLimit =
    own.length === 0 ? 'beds' : nectar === bees ? 'bees' : nectar === beds ? 'beds' : 'processing'
  return { bees, beds, processing, limit, honeyPerMin: nectar / cfg.nectarPerHoney }
}
