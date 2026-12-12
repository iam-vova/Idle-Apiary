import { CONFIG, marketHoneyPrice, type Config } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { JAR_RULES, JAR_UNLOCKS, jarCaps } from '../game/slice/jar'
import { hiveThroughput } from './hive-status'

/** Отметки банки и что они открывают. */
export const JAR_MILESTONES = JAR_UNLOCKS.filter((u) => u.at > 0)

/**
 * Карточка большой банки: сколько налито, куда идёт мёд и что откроется дальше.
 * Темп — оценка по пропускной способности ульев (та же, что в панелях построек).
 */
export function jarView(game: GameState, cfg: Config = CONFIG) {
  const jar = game.jar ?? { filled: 0, share: 0, carry: 0, price: 1 }
  const honeyPerMin = game.hives.reduce((n, h) => n + hiveThroughput(game, h, cfg).honeyPerMin, 0)
  const toJarPerMin = honeyPerMin * jar.share
  const price = marketHoneyPrice(cfg, 'clover', game.shop?.level ?? 0) * jar.price
  const fill = Math.min(1, jar.filled / JAR_RULES.target)
  return {
    filled: Math.min(JAR_RULES.target, jar.filled),
    target: JAR_RULES.target,
    fill,
    share: jar.share,
    honeyPerMin,
    toJarPerMin,
    coinsPerMin: honeyPerMin * (1 - jar.share) * price,
    done: jar.filled >= JAR_RULES.target,
    caps: jarCaps(fill),
    next: JAR_MILESTONES.find((m) => fill < m.at) ?? null,
  }
}
export type JarView = ReturnType<typeof jarView>
