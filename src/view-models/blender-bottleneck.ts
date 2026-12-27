import { bedUpgradePrice, CONFIG, honeyCapacity, VARIETIES, type Variety } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { getLocale, t } from '../i18n'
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

// посреди фразы — со строчной; в немецком существительные пишутся с заглавной («Klee-Beet», а не «klee-Beet»)
const lower = (s: string) => (getLocale() === 'de' ? s : s.toLowerCase())
const varietyName = (v: Variety) => lower(t(`hive.varieties.${v}.name`))

/** Самая важная сейчас проблема хозяйства одной фразой и место, где её решить. */
export function keeperAdvice(
  state: GameState,
  orderRows: readonly OrderRowLike[] = [],
  canPlant?: CanPlant,
): KeeperAdvice {
  if (state.hives.length === 0) return { text: t('hud.advice.firstHive'), target: { kind: 'build' } }
  const number = (id: number) => state.hives.findIndex((h) => h.id === id) + 1
  const full = state.hives.filter((h) => h.honey >= honeyCapacity(CONFIG, h))
  if (full.length > 0) {
    const first = full[0]!
    return {
      text:
        full.length === 1
          ? t('hud.advice.hiveFull', { n: String(number(first.id)) })
          : t('hud.advice.hivesFull', { count: String(full.length), n: String(number(first.id)) }),
      target: { kind: 'hive', hiveId: first.id },
    }
  }
  for (const hive of state.hives) {
    const name = varietyName(hive.variety),
      n = String(number(hive.id))
    switch (hiveProblem(state, hive)) {
      case 'noBees':
        return { text: t('hud.advice.noBees', { n }), target: { kind: 'bee', hiveId: hive.id } }
      case 'nectarFull':
        return {
          text: t('hud.advice.nectarFull', { n }),
          target: { kind: 'hive', hiveId: hive.id },
        }
      case 'noBeds':
        return { text: t('hud.advice.noBeds', { n, name }), target: { kind: 'build' } }
      case 'fewBeds':
        // Сажать некуда и уход на максимуме — совет бесполезен, смотрим дальше.
        switch (bedFix(state, hive.variety, canPlant)) {
          case 'plant':
            return { text: t('hud.advice.fewBeds', { n, name }), target: { kind: 'build' } }
          case 'care': {
            const bed = state.flowers.find(
              (f) => f.variety === hive.variety && bedUpgradePrice(CONFIG, f, state.flowers) !== null,
            )
            if (bed)
              return {
                text: t('hud.advice.care', { name }),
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
      text: t('hud.advice.missingVariety', { honey: lower(row.honey), name: varietyName(variety) }),
      target: { kind: 'build' },
    }
  }
  const dry = state.flowers.filter((f) => f.water <= 0)
  if (dry.length > 0) {
    const name = varietyName(dry[0]!.variety)
    return {
      text:
        dry.length === 1 ? t('hud.advice.dry', { name }) : t('hud.advice.dryMany', { count: String(dry.length), name }),
      target: { kind: 'bed', bedId: dry[0]!.id },
    }
  }
  return { text: t('hud.advice.fine'), target: null }
}

/** Текст совета (для мест, где кнопка не нужна). */
export const bottleneckHint = (state: GameState, orderRows: readonly OrderRowLike[] = [], canPlant?: CanPlant) =>
  keeperAdvice(state, orderRows, canPlant).text
