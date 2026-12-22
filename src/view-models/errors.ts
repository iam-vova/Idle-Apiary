import type { CommandError, StarterLink } from '../game/commands/commands'
import { t } from '../i18n'

// Тексты отказов команд для игрока (ТЗ 7.3 и недостающие к ним).

const ERROR_CODES: readonly CommandError[] = [
  'notEnoughCoins',
  'hiveFull',
  'slotTaken',
  'slotLocked',
  'wrongSlot',
  'alreadyBuilt',
  'plotUnlocked',
  'plotNotAdjacent',
  'notFound',
  'maxLevel',
  'missionNotDone',
  'varietyLocked',
  'orderActive',
  'noOrder',
  'orderNotReady',
  'stillWet',
  'notReady',
  'needFlower',
  'needBee',
  'needHive',
]

/** Текст отказа команды на текущем языке. */
export function errorText(code: CommandError): string {
  return t(`misc.errors.${code}`)
}

/** Тексты ТЗ 7.3 и недостающие к ним; читаются на текущем языке при обращении. */
export const ERROR_TEXT = Object.defineProperties(
  {},
  Object.fromEntries(ERROR_CODES.map((code) => [code, { enumerable: true, get: () => errorText(code) }])),
) as Readonly<Record<CommandError, string>>

/** Почему покупка закрыта в начале игры: «Сначала постройте цветник» и т. п. */
export const needText = (link: StarterLink) =>
  errorText(link === 'hive' ? 'needHive' : link === 'bee' ? 'needBee' : 'needFlower')
