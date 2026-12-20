import type { Homestead } from '../game/slice/homestead'
import { JAR_RULES } from '../game/slice/jar'
import { STATUE_PARTS } from '../game/slice/statue'
import { t } from '../i18n'
import { coins } from './blender-farm'

export interface HouseStatRow {
  label: string
  value: string
}
export interface HouseJournal {
  stats: HouseStatRow[]
}

const jars = (n: number) => t('buildings.house.jars', { amount: coins(n), count: n })
/** Игровое время: «12 мин», «1 ч 5 мин». */
const duration = (seconds: number) => {
  const m = Math.floor(seconds / 60)
  return m >= 60
    ? t('buildings.house.hoursMinutes', { hours: Math.floor(m / 60), minutes: m % 60 })
    : t('buildings.house.minutes', { minutes: m })
}

/** Дом: короткие итоги хозяйства — только чтение состояния. Вместо заказов в историях без них — их цель. */
export function houseJournal(s: Homestead): HouseJournal {
  const st = s.game.stats,
    { jar, statue } = s.game
  const goal: HouseStatRow = statue
    ? { label: t('buildings.house.statueParts'), value: `${statue.parts.length} / ${STATUE_PARTS.length}` }
    : jar
      ? { label: t('buildings.house.jarHoney'), value: `${coins(Math.floor(jar.filled))} / ${coins(JAR_RULES.target)}` }
      : { label: t('buildings.house.ordersDone'), value: coins(st.ordersShipped) }
  return {
    stats: [
      { label: t('buildings.house.honeyMade'), value: jars(Math.floor(st.honeyProduced)) },
      goal,
      { label: t('buildings.house.coinsEarned'), value: coins(st.coinsEarned) },
      { label: t('buildings.house.timeSpent'), value: duration(s.game.time) },
    ],
  }
}
