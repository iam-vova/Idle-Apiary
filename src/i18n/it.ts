import { glade } from './locales/it/glade'
import type { Messages } from './ru'
import { hud } from './locales/it/hud'
import { quests } from './locales/it/quests'
import { buildings } from './locales/it/buildings'
import { hive } from './locales/it/hive'
import { orders } from './locales/it/orders'
import { misc } from './locales/it/misc'

export const it: Messages = {
  glade,
  common: {
    close: 'Chiudi',
    cancel: 'Annulla',
    enable: 'Attiva',
    disable: 'Disattiva',
    off: 'off',
  },
  units: {
    jars: { one: '{count} barattolo', other: '{count} barattoli' },
  },
  settings: {
    title: 'Impostazioni',
    sound: 'Audio',
    music: 'Musica',
    sounds: 'Suoni',
    general: 'Generali',
    language: 'Lingua',
    fullscreen: 'Schermo intero',
    exitFullscreen: 'Esci',
    game: 'Gioco',
    scenarios: 'Storie di miele',
    achievements: 'Traguardi',
    restart: 'Ricomincia la storia',
    restartConfirm: 'I progressi di “{story}” verranno cancellati. Traguardi e record restano.',
    restartYes: 'Ricomincia',
    enableNamed: 'Attiva: {name}',
    disableNamed: 'Disattiva: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
