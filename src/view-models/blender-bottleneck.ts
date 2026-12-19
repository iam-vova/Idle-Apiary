import { bedUpgradePrice, CONFIG, honeyCapacity, VARIETIES, type Variety } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { bedFix, type CanPlant, hiveProblem } from './hive-status'
import type { UpgradeAction } from './upgrade-offers'

// Совет пасечника: одно самое узкое место хозяйства — что именно сделать и где. Кнопка «Показать» ведёт к цели.

export interface OrderRowLike {
  honey: string
  got: number
  want: number
  variety?: string
  wax?: unknown
}
/** Куда ведёт «Показать»: постройка (её панель), доска или меню построек. */
export type AdviceTarget = UpgradeAction | { kind: 'board' } | { kind: 'build' }
export interface KeeperAdvice {
  text: string
  /** null — всё в порядке, показывать нечего. */
  target: AdviceTarget | null
}

const varietyName = (v: Variety) => CONFIG.varieties[v].name.toLowerCase()

/** Самая важная сейчас проблема хозяйства одной фразой и место, где её решить. */
export function keeperAdvice(
  state: GameState,
  orderRows: readonly OrderRowLike[] = [],
  canPlant?: CanPlant,
): KeeperAdvice {
  if (state.hives.length === 0) return { text: 'Пасеке нужен первый улей', target: { kind: 'build' } }
  const number = (id: number) => state.hives.findIndex((h) => h.id === id) + 1
  const full = state.hives.filter((h) => h.honey >= honeyCapacity(CONFIG, h))
  if (full.length > 0) {
    const first = full[0]!
    return {
      text:
        full.length === 1
          ? `Улей ${number(first.id)} полон — собери мёд, иначе он встанет`
          : `Полны ульи: ${full.length} — начни с улья ${number(first.id)}`,
      target: { kind: 'hive', hiveId: first.id },
    }
  }
  for (const hive of state.hives) {
    const name = varietyName(hive.variety),
      n = number(hive.id)
    switch (hiveProblem(state, hive)) {
      case 'noBees':
        return { text: `В улье ${n} нет пчёл — купи пчелу`, target: { kind: 'bee', hiveId: hive.id } }
      case 'nectarFull':
        return {
          text: `Улей ${n} не успевает перерабатывать нектар — улучши его`,
          target: { kind: 'hive', hiveId: hive.id },
        }
      case 'noBeds':
        return { text: `Пчёлам улья ${n} нечего собирать — посади цветник «${name}»`, target: { kind: 'build' } }
      case 'fewBeds':
        // Сажать некуда и уход на максимуме — совет бесполезен, смотрим дальше.
        switch (bedFix(state, hive.variety, canPlant)) {
          case 'plant':
            return { text: `Пчёлам улья ${n} мало цветов — посади ещё цветник «${name}»`, target: { kind: 'build' } }
          case 'care': {
            const bed = state.flowers.find(
              (f) => f.variety === hive.variety && bedUpgradePrice(CONFIG, f, state.flowers) !== null,
            )
            if (bed)
              return {
                text: `Пчёлам мало цветов — улучши уход за цветником «${name}»`,
                target: { kind: 'bed', bedId: bed.id },
              }
          }
        }
        break
    }
  }
  // заказ ждёт мёд сорта, которого никто не делает: без улья этого сорта он не соберётся
  for (const row of orderRows) {
    const variety = VARIETIES.find((v) => v === row.variety)
    if (row.wax || !variety || row.got >= row.want || state.hives.some((h) => h.variety === variety)) continue
    return {
      text: `Заказу нужен ${row.honey.toLowerCase()}, а улья «${varietyName(variety)}» нет — построй его`,
      target: { kind: 'build' },
    }
  }
  const dry = state.flowers.filter((f) => f.water <= 0)
  if (dry.length > 0) {
    const name = varietyName(dry[0]!.variety)
    return {
      text:
        dry.length === 1
          ? `Цветник «${name}» пересох — полей, и пчёлы соберут быстрее`
          : `Пересохли цветники: ${dry.length} — начни с «${name}»`,
      target: { kind: 'bed', bedId: dry[0]!.id },
    }
  }
  return { text: 'Всё идёт своим чередом', target: null }
}

/** Текст совета (для мест, где кнопка не нужна). */
export const bottleneckHint = (state: GameState, orderRows: readonly OrderRowLike[] = [], canPlant?: CanPlant) =>
  keeperAdvice(state, orderRows, canPlant).text
