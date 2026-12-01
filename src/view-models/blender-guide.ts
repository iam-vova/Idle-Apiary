import type { GameState } from '../game/model/state'
import { slotOf } from '../game/world/slots'

/** An onboarding objective derived from actual ownership. No extra currency or save schema. */
export function blenderGuide(game: GameState) {
  const hive = game.hives.find((h) => slotOf(h)?.id === 'g0:h2')
  const bees = hive ? game.bees.filter((b) => b.hiveId === hive.id).length : 0
  return {
    title: 'Новая семья',
    hiveId: hive?.id,
    bees,
    progress: hive ? 1 + Math.min(2, bees) : 0,
    target: 3,
    complete: hive !== undefined && bees >= 2,
    text: !hive
      ? 'Постройте второй улей'
      : bees < 2
        ? `Поселите пчёл в новый улей · ${bees}/2`
        : 'Новая пчелиная семья поселилась на пасеке',
    action: !hive ? 'Выбрать место' : bees < 2 ? 'Перейти к улью' : 'Цель выполнена',
  }
}

/** The board becomes the next goal after the family, or immediately if the player chose trade first. */
export function blenderJourney(game: GameState, board: { owned: boolean; pending: boolean; phase: string }) {
  const family = blenderGuide(game)
  if (!family.complete && !board.owned && !board.pending && !game.stats.ordersShipped)
    return { ...family, stage: 'family' as const }
  const shipped = game.stats.ordersShipped > 0,
    active = game.orders.active !== null
  return {
    ...family,
    stage: 'orders' as const,
    title: 'Первый заказ',
    target: 3,
    progress: shipped ? 3 : active ? 2 : board.owned ? 1 : 0,
    complete: shipped,
    text: shipped
      ? 'Первый заказ выполнен и оплачен'
      : board.pending
        ? 'Доска готовится к установке'
        : !board.owned
          ? 'Поставьте доску объявлений у входа'
          : !active
            ? 'Выберите выгодный заказ на доске'
            : board.phase === 'gathering'
              ? 'Мёд для заказа зарезервирован'
              : 'Заказ готовится к передаче покупателю',
    action: shipped ? 'Готово' : board.owned || board.pending ? 'К доске объявлений' : 'Выбрать место для доски',
  }
}
