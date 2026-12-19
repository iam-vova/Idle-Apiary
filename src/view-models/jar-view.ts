import { CONFIG, marketHoneyPrice, type Config } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { JAR_UNLOCKS, goalRules, jarCaps, type JarCaps } from '../game/slice/jar'
import { hiveThroughput } from './hive-status'

/** Отметки банки и что они открывают. */
export const JAR_MILESTONES = JAR_UNLOCKS.filter((u) => u.at > 0)

/** Что откроет отметка — плитками со значком постройки: разница потолков с предыдущей отметкой. */
export interface JarUnlockItem {
  /** Ключ значка постройки (BUILDING_ICONS). */
  icon: 'hive' | 'clover' | 'extractor' | 'shop' | 'well'
  text: string
}
const BUILDING_NAMES = { extractor: 'Медогонка', shop: 'Лавка', well: 'Колодец' } as const
export function jarUnlockItems(at: number): JarUnlockItem[] {
  const before = jarCaps(at - 1e-9),
    after = jarCaps(at)
  const grew = (key: keyof JarCaps) => after[key] > before[key]
  const items: JarUnlockItem[] = []
  if (grew('hives')) items.push({ icon: 'hive', text: `+${after.hives - before.hives} улей` })
  if (grew('hive')) items.push({ icon: 'hive', text: `Ульи ур. ${after.hive}` })
  if (grew('beds'))
    items.push({
      icon: 'clover',
      text: `+${after.beds - before.beds} ${after.beds - before.beds > 1 ? 'цветника' : 'цветник'}`,
    })
  if (grew('bed')) items.push({ icon: 'clover', text: `Цветники ур. ${after.bed}` })
  for (const key of ['extractor', 'shop', 'well'] as const) {
    if (!grew(key)) continue
    // постройка появляется сразу со 2-м уровнем: до отметки её не было вовсе
    const text =
      before[key] === 0
        ? BUILDING_NAMES[key]
        : key === 'well' && after.well === 5
          ? 'Автополив'
          : `${BUILDING_NAMES[key]} ур. ${after[key]}`
    items.push({ icon: key, text })
  }
  return items
}

/**
 * Карточка большой банки: сколько налито, куда идёт мёд и что откроется дальше.
 * Темп — оценка по пропускной способности ульев (та же, что в панелях построек).
 */
export function jarView(game: GameState, cfg: Config = CONFIG) {
  const jar = game.jar ?? { filled: 0, share: 0, carry: 0, price: 1 }
  const honeyPerMin = game.hives.reduce((n, h) => n + hiveThroughput(game, h, cfg).honeyPerMin, 0)
  const toJarPerMin = honeyPerMin * jar.share
  const price = marketHoneyPrice(cfg, 'clover', game.shop?.level ?? 0) * jar.price
  const { target } = goalRules(jar)
  const fill = Math.min(1, jar.filled / target)
  return {
    /** Восковая статуя вместо банки: прогресс — воск, весь мёд продаётся. */
    statue: !!jar.wax,
    // целые банки: в подписи «237 / 1000», без дробей
    filled: Math.floor(Math.min(target, jar.filled)),
    target,
    fill,
    share: jar.share,
    honeyPerMin,
    toJarPerMin,
    coinsPerMin: honeyPerMin * (1 - jar.share) * price,
    done: jar.filled >= target,
    caps: jarCaps(fill),
    next: JAR_MILESTONES.find((m) => fill < m.at) ?? null,
    /** Минут до следующей отметки при текущем темпе; null — отметок не осталось или мёд в банку не идёт. */
    nextInMin: (() => {
      const next = JAR_MILESTONES.find((m) => fill < m.at)
      return next && toJarPerMin > 0 ? (next.at * target - jar.filled) / toJarPerMin : null
    })(),
  }
}
export type JarView = ReturnType<typeof jarView>
