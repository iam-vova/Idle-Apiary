import { CONFIG, marketHoneyPrice } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { JAR_RULES, jarCaps, jarDemand, saturation, steadySale } from '../game/slice/jar'
import { hiveThroughput } from './hive-status'

/** Отметки банки и что они открывают. */
export const JAR_MILESTONES = [
  { at: 0.25, text: 'лавка и 4-й уровень ульев' },
  { at: 0.5, text: 'улучшения медогонки, лавки и цветников' },
  { at: 0.75, text: '5-й уровень ульев и автополив' },
] as const

/**
 * Карточка большой банки: сколько налито, куда идёт мёд и сколько ждать.
 * Темп — оценка по пропускной способности ульев (та же, что в панелях построек). Доход — при ровной продаже
 * с насыщением лавки: у каждой доли распределения свой прогноз, чтобы было видно, где продажа перестаёт окупаться.
 */
export function jarView(game: GameState) {
  const jar = game.jar ?? { filled: 0, share: 0, carry: 0, price: 1, sold: 0 }
  const honeyPerMin = game.hives.reduce((n, h) => n + hiveThroughput(game, h).honeyPerMin, 0)
  const toJarPerMin = honeyPerMin * jar.share
  const price = marketHoneyPrice(CONFIG, 'clover', game.shop?.level ?? 0) * jar.price
  const demand = jarDemand(game.shop?.level ?? 0)
  const income = (share: number) => steadySale(honeyPerMin * (1 - share), demand) * price
  const sellPerMin = honeyPerMin * (1 - jar.share)
  const fill = Math.min(1, jar.filled / JAR_RULES.target)
  const left = Math.max(0, JAR_RULES.target - jar.filled)
  return {
    filled: Math.min(JAR_RULES.target, jar.filled),
    target: JAR_RULES.target,
    fill,
    share: jar.share,
    honeyPerMin,
    toJarPerMin,
    coinsPerMin: income(jar.share),
    /** Прогноз монет/мин для каждой доли ползунка. */
    shares: JAR_RULES.shares.map((share) => ({ share, coinsPerMin: income(share) })),
    /** Спрос лавки, мёда/мин, и насколько цена сейчас ниже полной (0…1). */
    demand,
    priceDrop: 1 - saturation(sellPerMin, demand),
    /** Минут до полной банки при нынешней доле; null — в банку ничего не идёт. */
    etaMin: toJarPerMin > 0 ? Math.ceil(left / toJarPerMin) : null,
    done: jar.filled >= JAR_RULES.target,
    /** Лавка открыта: без неё мёд продаётся, только когда его собирают с ульев. */
    shop: game.shop !== null,
    caps: jarCaps(fill),
    next: JAR_MILESTONES.find((m) => fill < m.at) ?? null,
  }
}
export type JarView = ReturnType<typeof jarView>
