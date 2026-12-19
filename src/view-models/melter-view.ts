import {
  combYield,
  goodValue,
  MELTER_RULES,
  MELTER_TITLES,
  melterPrice,
  meltRate,
  nextWaxGood,
  WAX_GOODS,
} from '../game/slice/melter'
import { CONFIG, type Config } from '../game/model/config'
import { hiveThroughput } from './hive-status'
import type { GameState, WaxGood } from '../game/model/state'

const fixed = (n: number) => String(n).replace('.', ',')

/** Воскоплавка для панели: сырьё, изделия (с ходом отливки и ценой) и улучшение; null — не построена. */
export function melterView(game: GameState, cfg: Config = CONFIG) {
  const m = game.melter
  if (!m) return null
  const next = m.progress !== null ? m.mode : nextWaxGood(game)
  const good = next && MELTER_RULES.goods[next]
  // соты плавятся быстрее, чем приходят: игроку показываем один ресурс — воск (с сотами, что ещё плавятся)
  const wax = m.wax + m.comb
  const honeyPerMin = game.hives.reduce((sum, hive) => sum + hiveThroughput(game, hive).honeyPerMin, 0)
  const waxPerMin = Math.min(meltRate(m) * 60, honeyPerMin * combYield(m))
  /** Что происходит — одной строкой постоянной высоты. */
  const status =
    m.progress !== null
      ? `Отливает: ${good!.name.toLowerCase()} — ${Math.floor((m.progress / good!.time) * 100)}%`
      : !good
        ? 'Склад полон — изделия ждут заказов'
        : `Копит воск: ${good.name.toLowerCase()} — ${fixed(Math.floor(wax * 10) / 10)} из ${good.wax}`
  const nextPrice = melterPrice(m)
  return {
    level: m.level,
    maxLevel: MELTER_RULES.price.length,
    title: MELTER_TITLES[m.level - 1]!,
    /** Воск с одной десятой: 2,4. */
    wax: fixed(Math.floor(wax * 10) / 10),
    /** Сколько воска приходит в минуту с мёда; null — ульи сейчас не варят мёд. */
    income: waxPerMin > 0 ? `+${fixed(Math.round(waxPerMin * 10) / 10)} в мин` : null,
    /** Механика целиком — в подсказку. */
    help: `С каждой банки мёда — ${fixed(combYield(m))} воска: соты сами уходят в воскоплавку и плавятся. Из воска она сама отливает изделия: сначала то, чего не хватает принятому заказу, потом бруски и свечи по очереди. Готовые изделия сами уходят в заказ.`,
    /** Что отливается сейчас (или будет следующим); null — склад полон. */
    casting: next,
    status,
    goods: WAX_GOODS.map((g: WaxGood) => ({
      good: g,
      name: MELTER_RULES.goods[g].name,
      wax: MELTER_RULES.goods[g].wax,
      time: MELTER_RULES.goods[g].time,
      price: Math.round(goodValue(g, cfg, game.shop?.level ?? 0)),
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
            title: MELTER_TITLES[m.level]!,
            /** Индекс значка улучшения: 0 — до 2-го уровня. */
            icon: m.level - 1,
            /** Было → станет; новое значение панель выделяет. */
            lines: [
              { label: 'Воск с банки', from: fixed(combYield(m)), to: fixed(MELTER_RULES.combPerHoney[m.level]!) },
            ],
          },
  }
}
export type MelterView = NonNullable<ReturnType<typeof melterView>>
