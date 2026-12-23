import { combYield, MELTER_RULES, melterPrice, meltRate, nextWaxGood, WAX_GOODS } from '../game/slice/melter'
import { CONFIG, type Config } from '../game/model/config'
import { hiveThroughput } from './hive-status'
import type { GameState, WaxGood } from '../game/model/state'
import { formatNumber, t, type MessageKey } from '../i18n'

/** Число с одной десятой: в русском — с запятой. */
/** Дробное число по правилам языка: «0,25» в русском и немецком, «0.25» в английском. */
export const fixed = (n: number) => formatNumber(n, { maximumFractionDigits: 2 })

/** Названия уровней воскоплавки — по порядку MELTER_TITLES ядра. */
const MELTER_TITLE_KEYS = [
  'hive.melter.titles.melter',
  'hive.melter.titles.press',
  'hive.melter.titles.frames',
  'hive.melter.titles.medals',
] as const satisfies readonly MessageKey[]

/** Воскоплавка для панели: сырьё, изделия (с ходом отливки) и улучшение; null — не построена. */
export function melterView(game: GameState, _cfg: Config = CONFIG) {
  const m = game.melter
  if (!m) return null
  const next = m.progress !== null ? m.mode : nextWaxGood(game)
  // соты плавятся быстрее, чем приходят: игроку показываем один ресурс — воск (с сотами, что ещё плавятся)
  const wax = m.wax + m.comb
  const honeyPerMin = game.hives.reduce((sum, hive) => sum + hiveThroughput(game, hive).honeyPerMin, 0)
  const waxPerMin = Math.min(meltRate(m) * 60, honeyPerMin * combYield(m))
  const nextPrice = melterPrice(m)
  return {
    level: m.level,
    maxLevel: MELTER_RULES.price.length,
    title: t(MELTER_TITLE_KEYS[m.level - 1]!),
    /** Воск с одной десятой: 2,4. */
    wax: fixed(Math.floor(wax * 10) / 10),
    /** Сколько воска приходит в минуту с мёда; null — ульи сейчас не варят мёд. */
    income: waxPerMin > 0 ? t('hive.income', { value: fixed(Math.round(waxPerMin * 10) / 10) }) : null,
    /** Механика целиком — в подсказку. */
    help: t('hive.melter.help', { comb: fixed(combYield(m)) }),
    /** Что отливается сейчас (или будет следующим); null — склад полон. */
    casting: next,
    goods: WAX_GOODS.map((g: WaxGood) => ({
      good: g,
      name: t(`hive.waxGoods.${g}.name`),
      wax: MELTER_RULES.goods[g].wax,
      time: MELTER_RULES.goods[g].time,
      stock: m.stock[g],
      cap: MELTER_RULES.stockCap,
      /** Полоска на карточке следующего изделия: отливка (cast) или сколько воска набрано на него (wax). */
      bar:
        g !== next
          ? null
          : m.progress !== null
            ? { kind: 'cast' as const, value: m.progress / MELTER_RULES.goods[g].time }
            : { kind: 'wax' as const, value: Math.min(1, wax / MELTER_RULES.goods[g].wax) },
    })),
    upgrade:
      nextPrice === null
        ? null
        : {
            price: nextPrice,
            title: t(MELTER_TITLE_KEYS[m.level]!),
            /** Индекс значка улучшения: 0 — до 2-го уровня. */
            icon: m.level - 1,
            /** Было → станет; новое значение панель выделяет. */
            lines: [
              {
                label: t('hive.melter.waxPerJar'),
                from: fixed(combYield(m)),
                to: fixed(MELTER_RULES.combPerHoney[m.level]!),
              },
            ],
          },
  }
}
export type MelterView = NonNullable<ReturnType<typeof melterView>>
