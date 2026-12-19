import { CONFIG, honeyCapacity } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { bedFix, type CanPlant, hiveProblem } from './hive-status'

// Подсказка пасечника: одно самое узкое место хозяйства, коротко и по делу.

export interface OrderRowLike {
  honey: string
  got: number
  want: number
  wax?: unknown
}

/** Самая важная сейчас проблема хозяйства одной фразой; если всё в порядке — спокойная реплика. */
export function bottleneckHint(state: GameState, orderRows: readonly OrderRowLike[] = [], canPlant?: CanPlant): string {
  if (state.hives.length === 0) return 'Пасеке нужен первый улей — нажми «Постройки»'
  const full = state.hives.filter((h) => h.honey >= honeyCapacity(CONFIG, h))
  if (full.length > 0)
    return full.length === 1 ? 'Улей полон — собери мёд, иначе он встанет' : `Полны ульи: ${full.length}. Собери мёд`
  for (const hive of state.hives) {
    const name = CONFIG.varieties[hive.variety].name.toLowerCase()
    switch (hiveProblem(state, hive)) {
      case 'noBees':
        return 'В улье нет пчёл — купи пчелу через улей'
      case 'nectarFull':
        return 'Улей не успевает перерабатывать нектар — улучши его'
      case 'noBeds':
        return `Пчёлам нечего собирать: нужен цветник «${name}»`
      case 'fewBeds':
        // Сажать некуда и уход на максимуме — совет бесполезен, смотрим дальше.
        switch (bedFix(state, hive.variety, canPlant)) {
          case 'plant':
            return `Пчёлам не хватает цветов «${name}» — посади ещё цветник`
          case 'care':
            return `Пчёлам не хватает цветов «${name}» — улучши уход за цветником`
        }
        break
    }
  }
  const missing = orderRows.filter((r) => r.got < r.want)
  if (missing.length > 0) {
    const r = missing[0]!
    return `Для заказа не хватает: ${r.honey.toLowerCase()} — ещё ${r.want - r.got}`
  }
  const dry = state.flowers.filter((f) => f.water <= 0).length
  if (dry > 0) return dry === 1 ? 'Цветник пересох — полей, и пчёлы соберут быстрее' : `Пересохли цветники: ${dry}`
  return 'Всё идёт своим чередом'
}
