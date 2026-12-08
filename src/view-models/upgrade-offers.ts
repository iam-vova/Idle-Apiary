import { CONFIG, type Variety } from '../game/model/config'
import type { Homestead } from '../game/slice/homestead'
import { farmView, type FarmView } from './blender-farm'

const times = (v: number | null) => `×${String(v).replace('.', ',')}`

/** Тексты эффектов следующего улучшения — общие для панелей построек и вкладки «Улучшения» в магазине. */
export const hiveUpgradeText = (farm: FarmView) =>
  farm.nextCrewMax
    ? [
        `Пчёл до ${farm.nextCrewMax}`,
        farm.shopOwned ? '' : `мёда до ${farm.nextHoneyMax}`,
        `переработка ${times(farm.nextHiveSpeed)}`,
      ]
        .filter(Boolean)
        .join(', ')
    : 'Улей полностью улучшен'
export const bedUpgradeText = (farm: FarmView) =>
  farm.nextFlowerMax
    ? `Нектар ${farm.nextFlowerRegen}/мин, запас ${farm.nextFlowerMax}, мест ${farm.nextFlowerSlots}`
    : 'Уход на максимуме'
export const workshopUpgradeText = (farm: FarmView, kind: 'extractor' | 'shop') =>
  kind === 'extractor'
    ? `Скорость: ${times(farm.extractorSpeed)} → ${times(farm.extractorNextSpeed)}`
    : `Цена мёда: ${times(farm.shopPriceMultiplier)} → ${times(farm.shopNextPriceMultiplier)}`
export const durationText = (seconds: number) =>
  seconds >= 60
    ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(seconds / 60)} мин.`
    : `${seconds} с.`
/** Название и эффект следующей ступени колодца (level — текущая). */
export function wellUpgrade(level: number) {
  const next = CONFIG.wellLevels[level]
  if (!next) return { title: 'Колодец', text: 'Колодец улучшен полностью' }
  const title = next.auto ? 'Автополив' : level === 1 ? 'Глубокий колодец' : 'Продлить полив'
  if (next.auto) return { title, text: 'Желоба от колодца: сухие цветники поливаются сами' }
  return {
    title,
    text: next.all
      ? `Полив ${durationText(next.duration)}, одна лейка на все цветники`
      : `Полив ${durationText(next.duration)}`,
  }
}

export type UpgradeAction =
  { kind: 'hive' | 'bee'; hiveId: number } | { kind: 'bed'; bedId: number } | { kind: 'well' | 'extractor' | 'shop' }
/** Одна покупка внутри карточки: что меняется (было → станет) и цена. */
export interface UpgradeRow {
  key: string
  /** Название действия; пустое — строка состоит только из характеристик. */
  label: string
  /** Характеристики «было → станет». */
  stats: string[]
  price: number
  action: UpgradeAction
}
/** Карточка постройки: заголовок с уровнем и все её покупки. Нажатие на заголовок ведёт к постройке. */
export interface UpgradeCard {
  key: string
  group: 'hives' | 'flowers' | 'automation'
  /** Миниатюра игровой модели постройки. */
  icon: 'hive' | Variety | 'well' | 'extractor' | 'shop'
  title: string
  level: number
  target: UpgradeAction
  rows: UpgradeRow[]
}
export const UPGRADE_GROUPS = [
  { id: 'hives', title: 'Ульи' },
  { id: 'flowers', title: 'Цветники' },
  { id: 'automation', title: 'Автоматизация' },
] as const

const change = (name: string, from: number | string, to: number | string) => `${name}: ${from} → ${to}`
const minutes = (seconds: number) => durationText(seconds).replace(/\.$/, '')

/**
 * Всё, что можно улучшить, в постоянном порядке: ульи и цветники — по порядку постройки, затем колодец и мастерские.
 * Цены и характеристики — из farmView, то есть из той же игровой логики, что и панели.
 * Прокачанное до конца в список не попадает. festival — открыта глава 5 (последняя ступень колодца).
 */
export function upgradeCards(trade: Homestead, festival: boolean): UpgradeCard[] {
  const game = trade.game
  const cards: UpgradeCard[] = []
  for (const [i, hive] of game.hives.entries()) {
    const farm = farmView(trade, hive.id)
    const rows: UpgradeRow[] = []
    if (farm.hiveUpgrade !== null)
      rows.push({
        key: `hive:${hive.id}`,
        label: '',
        // Склад мёда после лавки не нужен: мёд сразу уходит в заказ или на продажу.
        stats: [
          change('Вместимость пчёл', farm.crewMax, farm.nextCrewMax!),
          ...(farm.shopOwned ? [] : [change('Хранилище мёда', farm.honeyMax, farm.nextHoneyMax!)]),
          change('Переработка', times(farm.hiveSpeed), times(farm.nextHiveSpeed)),
        ],
        price: farm.hiveUpgrade,
        action: { kind: 'hive', hiveId: hive.id },
      })
    if (farm.crew < farm.crewMax)
      rows.push({
        key: `bee:${hive.id}`,
        label: 'Добавить пчелу',
        stats: [change('Сборщиц', farm.crew, farm.crew + 1)],
        price: farm.beePrice,
        action: { kind: 'bee', hiveId: hive.id },
      })
    if (rows.length)
      cards.push({
        key: `hive:${hive.id}`,
        group: 'hives',
        icon: 'hive',
        title: `Улей ${i + 1}`,
        level: farm.level,
        target: { kind: 'hive', hiveId: hive.id },
        rows,
      })
  }
  for (const bed of game.flowers) {
    const farm = farmView(trade, null, bed.id)
    if (farm.bedUpgrade === null) continue
    const number = game.flowers.filter((f) => f.variety === bed.variety).indexOf(bed) + 1
    cards.push({
      key: `bed:${bed.id}`,
      group: 'flowers',
      icon: bed.variety,
      title: `${farm.varietyName} ${number}`,
      level: farm.flowerLevel,
      target: { kind: 'bed', bedId: bed.id },
      rows: [
        {
          key: `bed:${bed.id}`,
          label: 'Улучшить цветник',
          stats: [
            change('Нектар в минуту', farm.flowerRegen, farm.nextFlowerRegen!),
            change('Запас нектара', farm.flowerMax, farm.nextFlowerMax!),
            change('Мест для пчёл', farm.flowerSlots, farm.nextFlowerSlots!),
          ],
          price: farm.bedUpgrade,
          action: { kind: 'bed', bedId: bed.id },
        },
      ],
    })
  }
  const farm = farmView(trade, null)
  const wellMax = CONFIG.wellLevels.length - Number(!festival)
  if (farm.wellLevel > 0 && farm.wellLevel < wellMax && farm.wellPrice !== null) {
    const next = CONFIG.wellLevels[farm.wellLevel]!
    const stats = next.auto
      ? ['Сухие цветники поливаются сами']
      : [
          change('Полив', minutes(farm.waterDuration), minutes(next.duration)),
          ...(next.all && !farm.waterAll ? ['Одна лейка на все цветники'] : []),
        ]
    cards.push({
      key: 'well',
      group: 'automation',
      icon: 'well',
      title: 'Колодец',
      level: farm.wellLevel,
      target: { kind: 'well' },
      rows: [
        {
          key: 'well',
          label: wellUpgrade(farm.wellLevel).title,
          stats,
          price: farm.wellPrice,
          action: { kind: 'well' },
        },
      ],
    })
  }
  if (farm.extractorUpgrade !== null)
    cards.push({
      key: 'extractor',
      group: 'automation',
      icon: 'extractor',
      title: 'Медогонка',
      level: farm.extractorLevel,
      target: { kind: 'extractor' },
      rows: [
        {
          key: 'extractor',
          label: 'Ускорить отжим',
          stats: [workshopUpgradeText(farm, 'extractor')],
          price: farm.extractorUpgrade,
          action: { kind: 'extractor' },
        },
      ],
    })
  if (farm.shopUpgrade !== null)
    cards.push({
      key: 'shop',
      group: 'automation',
      icon: 'shop',
      title: 'Лавка',
      level: farm.shopLevel,
      target: { kind: 'shop' },
      rows: [
        {
          key: 'shop',
          label: 'Поднять цену мёда',
          stats: [workshopUpgradeText(farm, 'shop')],
          price: farm.shopUpgrade,
          action: { kind: 'shop' },
        },
      ],
    })
  return cards
}

/** Все покупки подряд — для счётчиков. */
export const upgradeRows = (cards: UpgradeCard[]) => cards.flatMap((c) => c.rows)
