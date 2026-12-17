import { combCap, combYield, MELTER_RULES, MELTER_TITLES, melterPrice, meltRate, WAX_GOODS } from '../game/slice/melter'
import type { GameState, WaxGood } from '../game/model/state'

const fixed = (n: number) => String(n).replace('.', ',')

/** Воскоплавка для панели: запасы, что отливает, склад и улучшение; null — не построена. */
export function melterView(game: GameState) {
  const m = game.melter
  if (!m) return null
  const good = MELTER_RULES.goods[m.mode]
  const full = m.stock[m.mode] >= MELTER_RULES.stockCap
  const status = full
    ? `Склад: ${good.plural} — ${MELTER_RULES.stockCap} из ${MELTER_RULES.stockCap}. Возьмите заказ с ними или отливайте другое`
    : m.progress !== null
      ? `Отливает: ${good.name.toLowerCase()} · ${Math.round((m.progress / good.time) * 100)} %`
      : m.comb < 0.5
        ? 'Ждёт соты: они приходят с мёдом'
        : `Плавит воск: нужно ${good.wax}, есть ${Math.floor(m.wax)}`
  const next = melterPrice(m)
  return {
    level: m.level,
    maxLevel: MELTER_RULES.price.length,
    title: MELTER_TITLES[m.level - 1]!,
    comb: Math.floor(m.comb),
    combCap: combCap(m),
    wax: Math.floor(m.wax),
    melt: meltRate(m),
    /** Сот с одной банки мёда. */
    yield: combYield(m),
    mode: m.mode,
    status,
    goods: WAX_GOODS.map((g: WaxGood) => ({
      good: g,
      ...MELTER_RULES.goods[g],
      stock: m.stock[g],
      cap: MELTER_RULES.stockCap,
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
            text: `Соты с банки мёда ${fixed(combYield(m))} → ${fixed(MELTER_RULES.combPerHoney[m.level]!)}\nПлавка ${fixed(meltRate(m))} → ${fixed(MELTER_RULES.melt[m.level]!)} воска в секунду`,
          },
  }
}
export type MelterView = NonNullable<ReturnType<typeof melterView>>
