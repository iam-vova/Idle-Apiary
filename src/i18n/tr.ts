import { glade } from './locales/tr/glade'
import type { Messages } from './ru'
import { hud } from './locales/tr/hud'
import { quests } from './locales/tr/quests'
import { buildings } from './locales/tr/buildings'
import { hive } from './locales/tr/hive'
import { orders } from './locales/tr/orders'
import { misc } from './locales/tr/misc'

export const tr: Messages = {
  glade,
  common: {
    close: 'Kapat',
    cancel: 'Vazgeç',
    enable: 'Aç',
    disable: 'Kapat',
    off: 'kapalı',
  },
  units: {
    jars: { one: '{count} kavanoz', other: '{count} kavanoz' },
  },
  settings: {
    title: 'Ayarlar',
    sound: 'Ses',
    music: 'Müzik',
    sounds: 'Sesler',
    general: 'Genel',
    language: 'Dil',
    fullscreen: 'Tam ekran',
    exitFullscreen: 'Çık',
    game: 'Oyun',
    scenarios: 'Bal hikâyeleri',
    achievements: 'Başarımlar',
    restart: 'Hikâyeyi baştan başlat',
    restartConfirm: '“{story}” hikâyesindeki ilerleme silinecek. Başarımlar ve rekorlar kalır.',
    restartYes: 'Baştan başla',
    enableNamed: 'Aç: {name}',
    disableNamed: 'Kapat: {name}',
  },
  hud,
  quests,
  buildings,
  hive,
  orders,
  misc,
}
