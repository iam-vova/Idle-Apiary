import type { CommandError } from '../game/commands/commands'

// Тексты отказов команд для игрока (ТЗ 7.3 и недостающие к ним).

/** Тексты ТЗ 7.3 и недостающие к ним. */
export const ERROR_TEXT: Record<CommandError, string> = {
  notEnoughCoins: 'Недостаточно монет',
  hiveFull: 'Улей полон — повысь его уровень, будет больше места для пчёл',
  slotTaken: 'Это место уже занято',
  slotLocked: 'Сначала открой эту поляну',
  wrongSlot: 'Здесь место для другой постройки',
  alreadyBuilt: 'Такая постройка уже есть',
  plotUnlocked: 'Поляна уже открыта',
  plotNotAdjacent: 'Сначала открой предыдущую поляну',
  notFound: 'Объект не найден',
  maxLevel: 'Улучшение уже максимального уровня',
  missionNotDone: 'Задание ещё не выполнено',
  varietyLocked: 'Семена этого сорта ещё не открыты',
  orderActive: 'Сначала отправь или отмени текущий заказ',
  noOrder: 'Заказ не выбран',
  orderNotReady: 'Заказ ещё не собран',
  stillWet: 'Грядка ещё влажная — полить можно, когда высохнет',
  notReady: 'Пока рано: не всё готово',
}
