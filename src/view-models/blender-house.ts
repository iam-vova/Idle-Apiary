import type { Homestead } from '../game/slice/homestead'
import { coins } from './blender-farm'

export interface HouseReceiptRow {
  id: number
  title: string
  text: string
  reward: number
}
export interface HouseStatRow {
  label: string
  value: string
}
export interface HouseJournal {
  receipts: HouseReceiptRow[]
  history: string[]
  stats: HouseStatRow[]
}

const jars = (n: number) => {
  const tail = n % 100
  const last = n % 10
  const word = tail >= 11 && tail <= 14 ? 'банок' : last === 1 ? 'банка' : last >= 2 && last <= 4 ? 'банки' : 'банок'
  return `${coins(n)} ${word}`
}
const minutes = (seconds: number) => {
  const total = Math.round(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return m ? `${m} мин ${s} с` : `${s} с`
}

/** Журнал дома: последние заказы, записи хозяйства и итоги — только чтение состояния. */
export function houseJournal(s: Homestead): HouseJournal {
  const st = s.game.stats
  return {
    receipts: s.receipts.map((r) => ({
      id: r.id,
      title: r.customer,
      text: `${jars(r.amount)} · за ${minutes(r.seconds)}`,
      reward: r.reward,
    })),
    history: [...s.history],
    stats: [
      { label: 'Мёда собрано', value: jars(Math.floor(st.honeyProduced)) },
      { label: 'Заказов выполнено', value: coins(st.ordersShipped) },
      { label: 'Монет заработано', value: coins(st.coinsEarned) },
      { label: 'Цветников полито', value: coins(st.flowersWatered) },
    ],
  }
}
