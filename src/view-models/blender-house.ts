import type { Homestead } from '../game/slice/homestead'
import { coins } from './blender-farm'

export interface HouseStatRow {
  label: string
  value: string
}
export interface HouseJournal {
  stats: HouseStatRow[]
}

const jars = (n: number) => {
  const tail = n % 100
  const last = n % 10
  const word = tail >= 11 && tail <= 14 ? 'банок' : last === 1 ? 'банка' : last >= 2 && last <= 4 ? 'банки' : 'банок'
  return `${coins(n)} ${word}`
}
/** Игровое время: «12 мин», «1 ч 5 мин». */
const duration = (seconds: number) => {
  const m = Math.floor(seconds / 60)
  return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`
}

/** Дом: короткие итоги хозяйства — только чтение состояния. */
export function houseJournal(s: Homestead): HouseJournal {
  const st = s.game.stats
  return {
    stats: [
      { label: 'Мёда собрано', value: jars(Math.floor(st.honeyProduced)) },
      { label: 'Заказов выполнено', value: coins(st.ordersShipped) },
      { label: 'Монет заработано', value: coins(st.coinsEarned) },
      { label: 'Время на пасеке', value: duration(s.game.time) },
    ],
  }
}
