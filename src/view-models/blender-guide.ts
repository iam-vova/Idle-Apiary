import type { GameState } from '../game/model/state'
import { slotOf } from '../game/world/slots'

/** An onboarding objective derived from actual ownership. No extra currency or save schema. */
export function blenderGuide(game: GameState) {
  const hive = game.hives.find(h => slotOf(h)?.id === 'g0:h2')
  const bees = hive ? game.bees.filter(b => b.hiveId === hive.id).length : 0
  return {
    title: 'Новая семья', hiveId: hive?.id, bees,
    progress: hive ? 1 + Math.min(2, bees) : 0, target: 3,
    complete: hive !== undefined && bees >= 2,
    text: !hive ? 'Постройте второй улей' : bees < 2 ? `Поселите пчёл в новый улей · ${bees}/2` : 'Новая пчелиная семья поселилась на пасеке',
    action: !hive ? 'Выбрать место' : bees < 2 ? 'Перейти к улью' : 'Цель выполнена',
  }
}
