import { GLADE_RULES as rules } from '../game/model/config'
import { skill, type Guest } from '../game/model/glade'
import { t } from '../i18n'

/** Какой бонус даёт особая пчела: ключ подписи `glade.<skill>` с числом {n}. */
const SKILLS = {
  berry: 'flight',
  mint: 'gather',
  blueberry: 'regen',
  bolt: 'flight',
  fairy: 'water',
  queen: 'swarm',
  luna: 'nectar',
} as const satisfies Record<Guest, string>

/** Бонус пчелы на её уровне: «Скорость сбора +25%». */
export const guestPower = (id: Guest, level = 1) => t(`glade.${SKILLS[id]}`, { n: skill(id, level) })

/** «Ур. 3» или «Ур. 5 · Макс.». */
export const guestLevel = (level: number) =>
  t(level === rules.maxLevel ? 'glade.levelMax' : 'glade.level', { n: level })
