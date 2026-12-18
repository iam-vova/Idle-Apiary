import {
  combCap,
  combYield,
  goodValue,
  MELTER_RULES,
  MELTER_TITLES,
  melterPrice,
  meltRate,
  WAX_GOODS,
} from '../game/slice/melter'
import { CONFIG, type Config } from '../game/model/config'
import type { GameState, WaxGood } from '../game/model/state'

const fixed = (n: number) => String(n).replace('.', ',')

/** Воскоплавка для панели: сырьё, изделия (с ходом отливки и ценой) и улучшение; null — не построена. */
export function melterView(game: GameState, cfg: Config = CONFIG) {
  const m = game.melter
  if (!m) return null
  const good = MELTER_RULES.goods[m.mode]
  // короткая причина простоя; пока отливает — её показывает полоска в карточке изделия
  const idle =
    m.progress !== null
      ? null
      : m.stock[m.mode] >= MELTER_RULES.stockCap
        ? 'Склад полон'
        : m.comb < 0.5 && m.wax < good.wax
          ? 'Ожидание сот'
          : null
  const next = melterPrice(m)
  return {
    level: m.level,
    maxLevel: MELTER_RULES.price.length,
    title: MELTER_TITLES[m.level - 1]!,
    comb: Math.floor(m.comb),
    combCap: combCap(m),
    wax: Math.floor(m.wax),
    melt: fixed(meltRate(m)),
    /** Механика целиком — в подсказку. */
    help: `С каждой банки мёда — ${fixed(combYield(m))} соты. Воскоплавка плавит их в воск и отливает выбранное изделие. Изделия просят заказы на доске; готовые сами уходят в принятый заказ.`,
    mode: m.mode,
    idle,
    goods: WAX_GOODS.map((g: WaxGood) => ({
      good: g,
      name: MELTER_RULES.goods[g].name,
      wax: MELTER_RULES.goods[g].wax,
      time: MELTER_RULES.goods[g].time,
      price: Math.round(goodValue(g, cfg, game.shop?.level ?? 0)),
      stock: m.stock[g],
      cap: MELTER_RULES.stockCap,
      /** Доля отливки 0…1; null — сейчас не отливается. */
      progress: g === m.mode && m.progress !== null ? m.progress / MELTER_RULES.goods[g].time : null,
      /** Сколько просит принятый заказ и сколько уже отдано. */
      want: game.orders.active?.wants[g] ?? 0,
      got: game.orders.active?.got[g] ?? 0,
    })),
    upgrade:
      next === null
        ? null
        : {
            price: next,
            title: MELTER_TITLES[m.level]!,
            /** Индекс значка улучшения: 0 — до 2-го уровня. */
            icon: m.level - 1,
            /** Было → станет; новое значение панель выделяет. */
            lines: [
              { label: 'Соты', from: fixed(combYield(m)), to: fixed(MELTER_RULES.combPerHoney[m.level]!) },
              { label: 'Плавка', from: fixed(meltRate(m)), to: `${fixed(MELTER_RULES.melt[m.level]!)}/с` },
            ],
          },
  }
}
export type MelterView = NonNullable<ReturnType<typeof melterView>>
