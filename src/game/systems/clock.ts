import { CONFIG, type Config } from '../model/config'
import type { GameState } from '../model/state'
import { tick } from './simulation'

/**
 * Единственная точка продвижения времени: кадр онлайн, возврат во вкладку, загрузка сохранения.
 *
 * Аккумулятором служит сам state.lastUpdatedAt: он сдвигается ровно на просчитанные тики,
 * дробный остаток (< dt) остаётся «долгом» до следующего вызова. Поэтому
 * - частые мелкие вызовы и один большой дают одно и то же состояние;
 * - сохранение вместе с lastUpdatedAt не позволяет посчитать один период дважды.
 *
 * @returns сколько тиков выполнено
 */
export function catchUp(state: GameState, nowMs: number, cfg: Config = CONFIG): number {
  const step = cfg.simulationDtMs
  let elapsed = nowMs - state.lastUpdatedAt

  if (elapsed < 0) {
    // Часы переведены назад: прогресс не отрицательный, отсчёт с текущего момента.
    state.lastUpdatedAt = nowMs
    return 0
  }
  if (elapsed > cfg.maxCatchUpMs) {
    state.lastUpdatedAt = nowMs - cfg.maxCatchUpMs
    elapsed = cfg.maxCatchUpMs
  }

  const ticks = Math.floor(elapsed / step)
  for (let i = 0; i < ticks; i++) tick(state, step / 1000, cfg)
  state.lastUpdatedAt += ticks * step
  return ticks
}
