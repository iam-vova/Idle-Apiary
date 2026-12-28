import { glade } from './locales/pl/glade'
import type { Messages } from './ru'
import { hud } from './locales/pl/hud'
import { quests } from './locales/pl/quests'
import { buildings } from './locales/pl/buildings'
import { hive } from './locales/pl/hive'
import { orders } from './locales/pl/orders'
import { misc } from './locales/pl/misc'

export const pl: Messages = {
  glade,
  common: {
    close: 'Zamknij',
    cancel: 'Anuluj',
    enable: 'Włącz',
    disable: 'Wyłącz',
    off: 'wył.',
  },
  units: {
    jars: { one: '{count} słoik', few: '{count} słoiki', many: '{count} słoików', other: '{count} słoika' },
  },
  settings: {
    title: 'Ustawienia',
    sound: 'Dźwięk',
    music: 'Muzyka',
    sounds: 'Dźwięki',
    general: 'Ogólne',
    language: 'Język',
    fullscreen: 'Pełny ekran',
    exitFullscreen: 'Wyjdź',
    game: 'Gra',
    scenarios: 'Miodowe historie',
    achievements: 'Osiągnięcia',
    restart: 'Zacznij historię od nowa',
    restartConfirm: 'Postęp w „{story}” zostanie usunięty. Osiągnięcia i rekordy zostaną.',
    restartYes: 'Zacznij od nowa',
    enableNamed: 'Włącz: {name}',
    disableNamed: 'Wyłącz: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
