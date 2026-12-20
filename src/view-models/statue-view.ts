import type { GameState, StatuePartId } from '../game/model/state'
import {
  BAR_WAX,
  STATUE_PARTS,
  STATUE_RULES,
  WORKSHOP_TITLES,
  barTime,
  combPerHoney,
  partBlock,
  workshopPrice,
  type PartBlock,
} from '../game/slice/statue'
import { MELTER_RULES } from '../game/slice/melter'
import { hiveThroughput } from './hive-status'
import type { MelterView } from './melter-view'

/** Почему деталь не начать — коротко, для строки детали. */
const BLOCK_TEXT: Record<
  Exclude<PartBlock, null>,
  (need: { bars: number; have: number; workshop: number; coins: number }) => string
> = {
  pedestal: () => 'Сначала постамент',
  busy: () => 'Лепится другая',
  workshop: (n) => `Требуется воскоплавка ур. ${n.workshop}`,
  parts: () => 'Сначала все детали',
  wax: (n) => `Не хватает ${n.bars - n.have}`,
  coins: (n) => `Нужно ${n.coins} монет`,
}

export interface StatuePartView {
  id: StatuePartId
  title: string
  bars: number
  coins: number
  state: 'done' | 'craft' | 'ready' | 'locked'
  /** Закрыта уровнем воскоплавки или порядком сборки (не просто не хватает брусков или монет). */
  gated?: boolean
  note: string
}

/** Карточка мастерской и статуи: этап, воск, уровень мастерской и детали на выбор. */
export function statueView(game: GameState) {
  const s = game.statue
  if (!s) return null
  const parts: StatuePartView[] = STATUE_PARTS.map((p) => {
    const need = { bars: p.bars, workshop: p.workshop, coins: p.coins ?? 0 }
    const have = s.bars ?? 0
    if (s.parts.includes(p.id)) return { ...need, id: p.id, title: p.title, state: 'done', note: 'Готово' }
    if (s.craft?.part === p.id) return { ...need, id: p.id, title: p.title, state: 'craft', note: 'Лепится…' }
    const block = partBlock(game, p)
    return {
      ...need,
      id: p.id,
      title: p.title,
      state: block ? 'locked' : 'ready',
      gated: block === 'workshop' || block === 'parts' || block === 'pedestal',
      // доступная — без подписи: есть кнопка «Лепить»
      note: block ? BLOCK_TEXT[block]({ ...need, have }) : '',
    }
  })
  const craft = s.craft ? STATUE_PARTS.find((p) => p.id === s.craft!.part)! : null
  const done = s.parts.length === STATUE_PARTS.length
  return {
    pedestal: s.pedestal,
    pedestalPrice: STATUE_RULES.pedestal,
    workshop: s.workshop,
    workshopPrice: workshopPrice(s),
    /** Что даёт следующий уровень мастерской. */
    workshopNext: WORKSHOP_TITLES[s.workshop] ?? null,
    /** Отлитые бруски — из них лепятся детали. */
    bars: s.bars ?? 0,
    /** Сколько брусков в минуту отливается при нынешнем приходе сот; null — воскоплавки нет или сот нет. */
    barsPerMin: barsPerMin(game),
    parts,
    done: s.parts.length,
    total: STATUE_PARTS.length,
    craft: craft && { title: craft.title, progress: Math.min(1, s.craft!.progress / craft.time) },
    /** Этап для подписи: постамент → заготовки → скульптура → открытие. */
    stage: !s.pedestal ? 'Постамент' : !done ? (s.parts.length ? 'Под покрывалом' : 'Заготовки') : 'Открытие',
    ready: done && !s.revealed,
    revealed: s.revealed,
  }
}
export type StatueView = NonNullable<ReturnType<typeof statueView>>

const fixed = (n: number) => String(n).replace('.', ',')
/** Воска в минуту: приход сот с мёда, но не быстрее, чем плавит воскоплавка. */
function waxPerMin(game: GameState) {
  const s = game.statue!
  if (!s.workshop) return 0
  const comb = game.hives.reduce((n, h) => n + hiveThroughput(game, h).honeyPerMin * combPerHoney(h), 0)
  return Math.min(STATUE_RULES.melt[s.workshop - 1]! * 60, comb)
}
function barsPerMin(game: GameState) {
  const s = game.statue!
  if (!s.workshop) return null
  const n = Math.min(waxPerMin(game) / BAR_WAX, 60 / barTime(s.workshop))
  return n > 0 ? fixed(Math.round(n * 10) / 10) : null
}
/**
 * Воскоплавка «Воскового шедевра» в стандартной панели: соты → воск → восковые бруски (свечей нет).
 * null — ещё не построена.
 */
export function statueMelterView(game: GameState): MelterView | null {
  const s = game.statue
  if (!s || !s.workshop) return null
  const level = s.workshop
  const wax = s.wax + s.raw
  const wpm = waxPerMin(game)
  const time = barTime(level)
  const price = workshopPrice(s)
  const melt = (l: number) => `${Math.round(STATUE_RULES.melt[l - 1]! * 60)} в мин`
  return {
    level,
    maxLevel: STATUE_RULES.workshop.length,
    title: WORKSHOP_TITLES[level - 1]!,
    wax: fixed(Math.floor(wax * 10) / 10),
    income: wpm > 0 ? `+${fixed(Math.round(wpm * 10) / 10)} в мин` : null,
    help: `Соты приходят с мёда: чем больше пчёл и выше уровень улья, тем их больше. ${
      level >= STATUE_RULES.autoWax
        ? 'Воскоплавка сама забирает их из ульев'
        : 'В воскоплавку они уходят при сборе мёда'
    }, плавятся в воск, а из воска она сама отливает бруски — по ${BAR_WAX} воска на брусок. Из брусков лепятся детали статуи.`,
    casting: 'bar',
    goods: [
      {
        good: 'bar',
        name: MELTER_RULES.goods.bar.name,
        wax: BAR_WAX,
        time: Math.max(1, Math.round(time)),
        stock: s.bars ?? 0,
        cap: Infinity,
        bar:
          s.cast != null
            ? { kind: 'cast', value: s.cast / time }
            : { kind: 'wax', value: Math.min(1, s.wax / BAR_WAX) },
      },
    ],
    upgrade:
      price === null
        ? null
        : {
            price,
            title: WORKSHOP_TITLES[level]!,
            icon: Math.min(2, level - 1),
            lines: [{ label: 'Плавка воска', from: melt(level), to: melt(level + 1) }],
          },
  }
}
