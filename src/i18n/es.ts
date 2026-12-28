import { glade } from './locales/es/glade'
import type { Messages } from './ru'
import { hud } from './locales/es/hud'
import { quests } from './locales/es/quests'
import { buildings } from './locales/es/buildings'
import { hive } from './locales/es/hive'
import { orders } from './locales/es/orders'
import { misc } from './locales/es/misc'

export const es: Messages = {
  glade,
  common: {
    close: 'Cerrar',
    cancel: 'Cancelar',
    enable: 'Activar',
    disable: 'Desactivar',
    off: 'apag.',
  },
  units: {
    jars: { one: '{count} frasco', other: '{count} frascos' },
  },
  settings: {
    title: 'Ajustes',
    sound: 'Sonido',
    music: 'Música',
    sounds: 'Sonidos',
    general: 'General',
    language: 'Idioma',
    fullscreen: 'Pantalla completa',
    exitFullscreen: 'Salir',
    game: 'Juego',
    scenarios: 'Historias de miel',
    achievements: 'Logros',
    restart: 'Reiniciar historia',
    restartConfirm: 'Se borrará el progreso de “{story}”. Los logros y récords se conservan.',
    restartYes: 'Empezar de nuevo',
    enableNamed: 'Activar: {name}',
    disableNamed: 'Desactivar: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
