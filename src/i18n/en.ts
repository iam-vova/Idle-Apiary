import { glade } from './locales/en/glade'
import type { Messages } from './ru'
import { hud } from './locales/en/hud'
import { quests } from './locales/en/quests'
import { buildings } from './locales/en/buildings'
import { hive } from './locales/en/hive'
import { orders } from './locales/en/orders'
import { misc } from './locales/en/misc'

export const en: Messages = {
  glade,
  common: {
    close: 'Close',
    cancel: 'Cancel',
    enable: 'Turn on',
    disable: 'Turn off',
    off: 'off',
  },
  units: {
    jars: { one: '{count} jar', other: '{count} jars' },
  },
  settings: {
    title: 'Settings',
    sound: 'Sound',
    music: 'Music',
    sounds: 'Sounds',
    general: 'General',
    language: 'Language',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit',
    game: 'Game',
    scenarios: 'Honey stories',
    achievements: 'Achievements',
    restart: 'Restart story',
    restartConfirm: 'Progress in “{story}” will be erased. Achievements and records stay.',
    restartYes: 'Start over',
    enableNamed: 'Turn on: {name}',
    disableNamed: 'Turn off: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
