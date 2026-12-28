import { glade } from './locales/fr/glade'
import type { Messages } from './ru'
import { hud } from './locales/fr/hud'
import { quests } from './locales/fr/quests'
import { buildings } from './locales/fr/buildings'
import { hive } from './locales/fr/hive'
import { orders } from './locales/fr/orders'
import { misc } from './locales/fr/misc'

export const fr: Messages = {
  glade,
  common: {
    close: 'Fermer',
    cancel: 'Annuler',
    enable: 'Activer',
    disable: 'Désactiver',
    off: 'désactivé',
  },
  units: {
    jars: { one: '{count} pot', other: '{count} pots' },
  },
  settings: {
    title: 'Paramètres',
    sound: 'Son',
    music: 'Musique',
    sounds: 'Sons',
    general: 'Général',
    language: 'Langue',
    fullscreen: 'Plein écran',
    exitFullscreen: 'Quitter',
    game: 'Jeu',
    scenarios: 'Histoires de miel',
    achievements: 'Succès',
    restart: 'Recommencer l’histoire',
    restartConfirm: 'La progression de «\u00a0{story}\u00a0» sera effacée. Les succès et les records sont conservés.',
    restartYes: 'Recommencer',
    enableNamed: 'Activer\u00a0: {name}',
    disableNamed: 'Désactiver\u00a0: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
