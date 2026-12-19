import { CONFIG, marketHoneyPrice, type Config } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { bedKey, extractorKey, hiveKey, shopKey, type LookKind } from '../game/model/look-keys'
import { JAR_UNLOCKS, goalRules, jarCaps } from '../game/slice/jar'
import { hiveThroughput } from './hive-status'

/** Отметки банки и что они открывают. */
export const JAR_MILESTONES = JAR_UNLOCKS.filter((u) => u.at > 0)

/** Что откроет отметка — плитками со значком постройки: разница потолков с предыдущей отметкой. */
export interface JarUnlockItem {
  /** Ключ общего значка постройки (BUILDING_ICONS) — если вида на этом уровне нет. */
  icon: 'hive' | 'clover' | 'extractor' | 'shop' | 'well'
  /** Вид постройки на этом уровне (look-icons): улей 3-го уровня выглядит иначе, чем новый. */
  look?: { kind: LookKind; key: string }
  /** Улучшение, а не новая постройка: на значке — стрелка вверх. */
  upgrade: boolean
  text: string
}
const BUILDING_NAMES = { extractor: 'Медогонка', shop: 'Лавка', well: 'Колодец' } as const
// в «Большой банке» всё клеверное
const lookOf = (icon: JarUnlockItem['icon'], level: number): JarUnlockItem['look'] =>
  icon === 'hive'
    ? { kind: 'hive', key: hiveKey({ variety: 'clover', level }) }
    : icon === 'clover'
      ? { kind: 'bed', key: bedKey({ variety: 'clover', level }) }
      : icon === 'extractor'
        ? { kind: 'extractor', key: extractorKey({ level }) }
        : icon === 'shop'
          ? { kind: 'shop', key: shopKey({ level }) }
          : undefined
export function jarUnlockItems(at: number): JarUnlockItem[] {
  const before = jarCaps(at - 1e-9),
    after = jarCaps(at)
  const items: JarUnlockItem[] = []
  const add = (icon: JarUnlockItem['icon'], level: number, upgrade: boolean, text: string) =>
    items.push({ icon, look: lookOf(icon, level), upgrade, text })
  const more = (key: 'hives' | 'beds') => after[key] - before[key]
  if (more('hives') > 0) add('hive', 1, false, `+${more('hives')} улей`)
  if (after.hive > before.hive) add('hive', after.hive, true, `Ульи ур. ${after.hive}`)
  if (more('beds') > 0) add('clover', 1, false, `+${more('beds')} ${more('beds') > 1 ? 'цветника' : 'цветник'}`)
  if (after.bed > before.bed) add('clover', after.bed, true, `Цветники ур. ${after.bed}`)
  for (const key of ['extractor', 'shop', 'well'] as const) {
    if (after[key] <= before[key]) continue
    // постройка появляется сразу со 2-м уровнем: до отметки её не было вовсе
    if (before[key] === 0) add(key, after[key], false, BUILDING_NAMES[key])
    else
      add(
        key,
        after[key],
        true,
        key === 'well' && after.well === 5 ? 'Автополив' : `${BUILDING_NAMES[key]} ур. ${after[key]}`,
      )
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
