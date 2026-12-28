import { glade } from './locales/ru/glade'
import type { KeyOf, Widen } from './types'
import { hud } from './locales/ru/hud'
import { quests } from './locales/ru/quests'
import { buildings } from './locales/ru/buildings'
import { hive } from './locales/ru/hive'
import { orders } from './locales/ru/orders'
import { misc } from './locales/ru/misc'

/** Исходный словарь: его ключи задают набор сообщений для всех языков. */
export const ru = {
  glade,
  common: {
    close: 'Закрыть',
    cancel: 'Отмена',
    enable: 'Включить',
    disable: 'Выключить',
    off: 'выкл',
  },
  units: {
    jars: { one: '{count} банка', few: '{count} банки', many: '{count} банок', other: '{count} банки' },
  },
  settings: {
    title: 'Настройки',
    sound: 'Звук',
    music: 'Музыка',
    sounds: 'Звуки',
    general: 'Общие',
    language: 'Язык',
    fullscreen: 'Полный экран',
    exitFullscreen: 'Выйти',
    game: 'Игра',
    scenarios: 'Медовые истории',
    achievements: 'Достижения',
    restart: 'Начать историю заново',
    restartConfirm: 'Прогресс истории «{story}» сотрётся. Достижения и рекорды останутся.',
    restartYes: 'Начать заново',
    enableNamed: 'Включить: {name}',
    disableNamed: 'Выключить: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
} as const

export type Messages = Widen<typeof ru>
export type MessageKey = KeyOf<typeof ru>
