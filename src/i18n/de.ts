import { glade } from './locales/de/glade'
import type { Messages } from './ru'
import { hud } from './locales/de/hud'
import { quests } from './locales/de/quests'
import { buildings } from './locales/de/buildings'
import { hive } from './locales/de/hive'
import { orders } from './locales/de/orders'
import { misc } from './locales/de/misc'

export const de: Messages = {
  glade,
  common: {
    close: 'Schließen',
    cancel: 'Abbrechen',
    enable: 'Ein',
    disable: 'Aus',
    off: 'aus',
  },
  units: {
    jars: { one: '{count} Glas', other: '{count} Gläser' },
  },
  settings: {
    title: 'Einstellungen',
    sound: 'Ton',
    music: 'Musik',
    sounds: 'Geräusche',
    general: 'Allgemein',
    language: 'Sprache',
    fullscreen: 'Vollbild',
    exitFullscreen: 'Beenden',
    game: 'Spiel',
    scenarios: 'Honiggeschichten',
    achievements: 'Erfolge',
    restart: 'Neu beginnen',
    restartConfirm: 'Dein Fortschritt in „{story}“ wird gelöscht. Erfolge und Rekorde bleiben.',
    restartYes: 'Neu starten',
    enableNamed: 'Einschalten: {name}',
    disableNamed: 'Ausschalten: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
