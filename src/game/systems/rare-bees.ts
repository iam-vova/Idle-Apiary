import { nectarCapacity, type Config } from '../model/config'
import type { GameState, Hive, RareBee, RareBeeKind } from '../model/state'
import { addComb } from '../slice/statue'
import { addMelterComb } from '../slice/melter'

/**
 * Редкие пчёлы «Книги пасеки»: пойманная на карте поселяется в улье — одна из его пчёл становится особенной.
 * Способность срабатывает каждым every-м её рейсом с нектаром (детерминированно, как вся симуляция):
 * - golden — двойная порция нектара;
 * - lavender / buckwheat — двойная порция, если улей варит мёд своего сорта;
 * - scout — находит монеты (coins цен мёда);
 * - wax — соту в воскоплавку (у статуи — в улей).
 */
export const RARE_RULES: Record<RareBeeKind, { every: number; coins?: number }> = {
  golden: { every: 3 },
  lavender: { every: 2 },
  buckwheat: { every: 2 },
  scout: { every: 4, coins: 3 },
  wax: { every: 3 },
}

/** Двойная порция: вторая ложится, только если в улье есть место. */
function extraNectar(state: GameState, hive: Hive, amount: number, cfg: Config) {
  const extra = Math.min(amount, nectarCapacity(cfg, hive) - hive.nectar - hive.reservedNectar)
  if (extra <= 0) return
  hive.nectar += extra
  state.stats.nectarDelivered += extra
}

/** Рейс редкой пчелы закончился у улья с amount нектара. */
export function rareTrip(state: GameState, rare: RareBee, hive: Hive, amount: number, cfg: Config) {
  const rule = RARE_RULES[rare.kind]
  if (++rare.trips % rule.every !== 0) return
  if (rare.kind === 'golden') extraNectar(state, hive, amount, cfg)
  else if (rare.kind === 'lavender' || rare.kind === 'buckwheat') {
    if (hive.variety === rare.kind) extraNectar(state, hive, amount, cfg)
  } else if (rare.kind === 'scout') {
    const coins = Math.round(cfg.honeyPrice * (rule.coins ?? 1))
    state.coins += coins
    state.stats.coinsEarned += coins
  } else if (state.statue) addComb(hive)
  else addMelterComb(state)
}
