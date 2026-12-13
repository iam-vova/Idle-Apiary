import type { GameState, StatuePartId } from '../game/model/state'
import {
  STATUE_PARTS,
  STATUE_RULES,
  WORKSHOP_TITLES,
  partBlock,
  workshopPrice,
  type PartBlock,
} from '../game/slice/statue'

/** Почему деталь не начать — коротко, для строки детали. */
const BLOCK_TEXT: Record<
  Exclude<PartBlock, null>,
  (need: { wax: number; workshop: number; coins: number }) => string
> = {
  pedestal: () => 'Сначала постамент',
  busy: () => 'Мастерская занята',
  workshop: (n) => `Мастерская ур. ${n.workshop}`,
  parts: () => 'Сначала все детали',
  wax: (n) => `Нужно ${n.wax} воска`,
  coins: (n) => `Нужно ${n.coins} монет`,
}

export interface StatuePartView {
  id: StatuePartId
  title: string
  wax: number
  coins: number
  state: 'done' | 'craft' | 'ready' | 'locked'
  note: string
}

/** Карточка мастерской и статуи: этап, воск, уровень мастерской и детали на выбор. */
export function statueView(game: GameState) {
  const s = game.statue
  if (!s) return null
  const parts: StatuePartView[] = STATUE_PARTS.map((p) => {
    const need = { wax: p.wax, workshop: p.workshop, coins: p.coins ?? 0 }
    if (s.parts.includes(p.id)) return { ...need, id: p.id, title: p.title, state: 'done', note: 'Готово' }
    if (s.craft?.part === p.id) return { ...need, id: p.id, title: p.title, state: 'craft', note: 'Лепится…' }
    const block = partBlock(game, p)
    return {
      ...need,
      id: p.id,
      title: p.title,
      state: block ? 'locked' : 'ready',
      note: block ? BLOCK_TEXT[block](need) : 'Можно начать',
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
    raw: Math.floor(s.raw),
    wax: Math.floor(s.wax),
    meltPerMin: s.workshop ? Math.round(STATUE_RULES.melt[s.workshop - 1]! * 60) : 0,
    parts,
    done: s.parts.length,
    total: STATUE_PARTS.length,
    craft: craft && { title: craft.title, progress: Math.min(1, s.craft!.progress / craft.time) },
    /** Этап для подписи: постамент → заготовки → скульптура → открытие. */
    stage: !s.pedestal
      ? 'Постамент'
      : !done
        ? s.parts.length
          ? 'Скульптура под покрывалом'
          : 'Заготовки'
        : 'Открытие',
    ready: done && !s.revealed,
    revealed: s.revealed,
  }
}
export type StatueView = NonNullable<ReturnType<typeof statueView>>
