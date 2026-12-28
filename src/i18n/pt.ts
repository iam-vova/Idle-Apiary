import { glade } from './locales/pt/glade'
import type { Messages } from './ru'
import { hud } from './locales/pt/hud'
import { quests } from './locales/pt/quests'
import { buildings } from './locales/pt/buildings'
import { hive } from './locales/pt/hive'
import { orders } from './locales/pt/orders'
import { misc } from './locales/pt/misc'

export const pt: Messages = {
  glade,
  common: {
    close: 'Fechar',
    cancel: 'Cancelar',
    enable: 'Ligar',
    disable: 'Desligar',
    off: 'desl.',
  },
  units: {
    jars: { one: '{count} pote', other: '{count} potes' },
  },
  settings: {
    title: 'Configurações',
    sound: 'Som',
    music: 'Música',
    sounds: 'Sons',
    general: 'Geral',
    language: 'Idioma',
    fullscreen: 'Tela cheia',
    exitFullscreen: 'Sair',
    game: 'Jogo',
    scenarios: 'Histórias de mel',
    achievements: 'Conquistas',
    restart: 'Recomeçar história',
    restartConfirm: 'O progresso em “{story}” será apagado. Conquistas e recordes continuam.',
    restartYes: 'Recomeçar',
    enableNamed: 'Ligar: {name}',
    disableNamed: 'Desligar: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
