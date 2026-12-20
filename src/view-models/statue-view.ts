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
  (need: { bars: number; have: number; eta: string; workshop: number; coins: number; left: number }) => string
> = {
  pedestal: () => 'Сначала постамент',
  busy: () => 'Мастер занят',
  workshop: (n) => `Требуется воскоплавка ур. ${n.workshop}`,
  parts: (n) => `Сначала остальные детали: ещё ${n.left}`,
  wax: (n) => `Не хватает ${n.bars - n.have}${n.eta ? ` · ${n.eta}` : ''}`,
  coins: (n) => `Нужно ${n.coins} монет`,
}

export interface StatuePartView {
  id: StatuePartId
  title: string
  bars: number
  coins: number
  state: 'done' | 'craft' | 'ready' | 'locked'
  /** Ход лепки — у детали, которая лепится сейчас. */
  progress?: number
  /** Закрыта уровнем воскоплавки или порядком сборки (не просто не хватает брусков или монет). */
  gated?: boolean
  note: string
}

/** Карточка мастерской и статуи: этап, воск, уровень мастерской и детали на выбор. */
export function statueView(game: GameState) {
  const s = game.statue
  if (!s) return null
  const rate = barsRate(game)
  const parts: StatuePartView[] = STATUE_PARTS.map((p) => {
    const need = { bars: p.bars, workshop: p.workshop, coins: p.coins ?? 0 }
    const have = s.bars ?? 0
    const left = STATUE_PARTS.length - 1 - s.parts.filter((id) => id !== 'final').length
    const eta = etaText(Math.max(0, p.bars - have), rate)
    if (s.parts.includes(p.id)) return { ...need, id: p.id, title: p.title, state: 'done', note: 'Готово' }
    if (s.craft?.part === p.id) {
      const sec = Math.max(0, Math.ceil(p.time - s.craft.progress))
      const progress = Math.min(1, s.craft.progress / p.time)
      return { ...need, id: p.id, title: p.title, state: 'craft', note: `Осталось ${sec} сек.`, progress }
    }
    // пока лепится другая — показываем обычные требования; «Мастер занят» — только если остальное уже есть
    let block = partBlock(game, p)
    // финальной сборке главное условие — остальные детали, его и показываем первым
    if (block && block !== 'pedestal' && p.id === 'final' && left > 0) block = 'parts'
    else if (block === 'busy') {
      if (p.workshop > s.workshop) block = 'workshop'
      else if (have < p.bars) block = 'wax'
    }
    return {
      ...need,
      id: p.id,
      title: p.title,
      state: block ? 'locked' : 'ready',
      gated: block === 'workshop' || block === 'parts' || block === 'pedestal',
      // доступная — без подписи: есть кнопка «Лепить»
      note: block ? BLOCK_TEXT[block]({ ...need, have, eta, left }) : '',
    }
  })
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
/** Брусков в минуту при нынешнем приходе сот (0 — воскоплавки нет или сот нет). */
export function barsRate(game: GameState) {
  const s = game.statue!
  return s.workshop ? Math.min(waxPerMin(game) / BAR_WAX, 60 / barTime(s.workshop)) : 0
}
function barsPerMin(game: GameState) {
  const n = barsRate(game)
  return n > 0 ? fixed(Math.round(n * 10) / 10) : null
}
/** «~4 мин» до недостающих брусков (вверх до минут, неразрывно); пусто — бруски не отливаются. */
function etaText(missing: number, perMin: number) {
  if (missing <= 0 || perMin <= 0) return ''
  return `~${Math.max(1, Math.ceil(missing / perMin))}\u00a0мин`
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
    help: `Соты приходят с мёдом — чем больше пчёл и выше уровень улья, тем их больше — и вместе с ним уходят в воскоплавку: при сборе или через лавку. Там они плавятся в воск, а из воска она сама отливает бруски — по ${BAR_WAX} воска на брусок. Из брусков лепятся детали статуи.`,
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
