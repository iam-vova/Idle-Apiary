import { CONFIG, marketHoneyPrice, type Config } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { bedKey, extractorKey, hiveKey, shopKey, type LookKind } from '../game/model/look-keys'
import { JAR_REWARDS, JAR_UNLOCKS, goalCapsOf, goalRules } from '../game/slice/jar'
import { hiveThroughput } from './hive-status'
import { t, type MessageKey } from '../i18n'
import { orders as ruOrders } from '../i18n/locales/ru/orders'

/** Отметки банки и статуи: что они открывают. */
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
  /** Награда банки — значок из набора game-icon (монета, пчела, звезда) вместо постройки. */
  gameIcon?: 'coin' | 'bee' | 'star'
}
/** Награда отметки банки — плиткой: монеты, рой или золотая сота. */
export function jarRewardItems(at: number): JarUnlockItem[] {
  const r = JAR_REWARDS.find((x) => x.at === at)
  if (!r) return []
  const gameIcon = r.coins ? 'coin' : r.bees ? 'bee' : 'star'
  const text = r.coins
    ? t('orders.jarItems.coins', { n: String(r.coins) })
    : r.bees
      ? t('orders.jarItems.bees', { n: String(r.bees) })
      : t('orders.jarItems.boost', { min: String((r.boost ?? 0) / 60) })
  return [{ icon: 'hive', upgrade: false, gameIcon, text }]
}
const buildingName = (key: 'extractor' | 'shop' | 'well') => t(`orders.jarItems.${key}`)

/** Текст отметки из ядра (JAR_UNLOCKS/JAR_REWARDS, русская строка) — на языке интерфейса. */
export function jarMilestoneText(text: string): string {
  const key = (Object.keys(ruOrders.jarMilestones) as (keyof typeof ruOrders.jarMilestones)[]).find(
    (k) => ruOrders.jarMilestones[k] === text,
  )
  return key ? t(`orders.jarMilestones.${key}` as MessageKey) : text
}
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
/** statue — «Восковой шедевр»: медогонки там нет, её открытия не показываем. */
export function jarUnlockItems(at: number, statue = false): JarUnlockItem[] {
  const before = goalCapsOf(at - 1e-9, statue),
    after = goalCapsOf(at, statue)
  const items: JarUnlockItem[] = []
  const add = (icon: JarUnlockItem['icon'], level: number, upgrade: boolean, text: string) =>
    items.push({ icon, look: lookOf(icon, level), upgrade, text })
  const more = (key: 'hives' | 'beds') => after[key] - before[key]
  if (more('hives') > 0) add('hive', 1, false, t('orders.jarItems.hive', { n: String(more('hives')) }))
  if (after.hive > before.hive)
    add('hive', after.hive, true, t('orders.jarItems.hiveLevel', { level: String(after.hive) }))
  if (more('beds') > 0) add('clover', 1, false, t('orders.jarItems.beds', { count: more('beds') }))
  if (after.bed > before.bed)
    add('clover', after.bed, true, t('orders.jarItems.bedLevel', { level: String(after.bed) }))
  for (const key of ['extractor', 'shop', 'well'] as const) {
    if (after[key] <= before[key]) continue
    // постройка появляется сразу со 2-м уровнем: до отметки её не было вовсе
    if (before[key] === 0) add(key, after[key], false, buildingName(key))
    else
      add(
        key,
        after[key],
        true,
        key === 'well' && after.well === 5
          ? t('orders.jarItems.autoWater')
          : t('orders.jarItems.buildingLevel', { name: buildingName(key), level: String(after[key]) }),
      )
  }
  return items
}

/** У статуи нет медогонки: две отметки с ней называются по-своему (иначе карточка обещала бы медогонку). */
const STATUE_TEXT: Record<string, string> = {
  [ruOrders.jarMilestones.extractor]: ruOrders.jarMilestones.statueExtractor,
  [ruOrders.jarMilestones.beds6]: ruOrders.jarMilestones.statueBeds6,
}
const milestonesOf = (statue: boolean): readonly { at: number; text: string }[] =>
  statue ? JAR_MILESTONES.map((m) => ({ at: m.at, text: STATUE_TEXT[m.text] ?? m.text })) : JAR_MILESTONES
/** Плитки отметки: открытые постройки и уровни. */
export const milestoneItems = (statue: boolean, at: number) => jarUnlockItems(at, statue)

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
    caps: goalCapsOf(fill, !!game.statue),
    /** Отметки на шкале — открытия построек. */
    milestones: milestonesOf(!!jar.wax),
    next: milestonesOf(!!jar.wax).find((m) => fill < m.at) ?? null,
    /** Минут до полной банки при текущей доле; null — мёд в банку не идёт или банка полна. */
    fullInMin: toJarPerMin > 0 && jar.filled < target ? (target - jar.filled) / toJarPerMin : null,
    /** Минут до следующей отметки при текущем темпе; null — отметок не осталось или мёд в банку не идёт. */
    nextInMin: (() => {
      const next = milestonesOf(!!jar.wax).find((m) => fill < m.at)
      return next && toJarPerMin > 0 ? (next.at * target - jar.filled) / toJarPerMin : null
    })(),
  }
}
export type JarView = ReturnType<typeof jarView>

/** «~2 мин», «~1 ч 5 мин»: оценка времени по темпу (темп меняется, поэтому точнее минут не обещаем). */
export function jarEta(min: number): string {
  const m = Math.round(min)
  if (m < 1) return t('orders.jarPanel.lessThanMinute')
  if (m < 60) return t('orders.jarPanel.minutes', { m: String(m) })
  return t('orders.jarPanel.hours', { h: String(Math.floor(m / 60)), m: String(m % 60) })
}
