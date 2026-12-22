import './styles/blender-fonts.scss'
import '@fontsource/nunito/cyrillic-600.css'
import '@fontsource/nunito/cyrillic-700.css'
import '@fontsource/nunito/cyrillic-800.css'
import '@fontsource/nunito/cyrillic-900.css'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-700.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/nunito/latin-900.css'
// Общие блоки интерфейса подключаются раньше компонентов: те дополняют их своими классами.
import './styles/game-icon.scss'
import './styles/game-bar.scss'
import './styles/game-button.scss'
import './styles/game-panel.scss'
import { createApp } from 'vue'
import BlenderPilot from './components/BlenderPilot/BlenderPilot.vue'
import { initLocale, refreshPlatformLocale } from './services/locale'
import { crazyLoading, initCrazyGames, onCrazyGames } from './services/crazygames'

initLocale()
crazyLoading(true)
// Язык CrazyGames известен после загрузки SDK: если игрок не выбирал язык сам — берём его
const sdk = initCrazyGames().then((api) => {
  if (api) refreshPlatformLocale()
  return api
})

// На CrazyGames игра ждёт SDK (не дольше 6 секунд): облачное сохранение должно попасть в браузер раньше, чем игра
// его прочитает. Вне CrazyGames — сразу.
const SDK_WAIT_MS = 6000
const ready = onCrazyGames()
  ? Promise.race([sdk, new Promise((resolve) => setTimeout(resolve, SDK_WAIT_MS))])
  : Promise.resolve()
void ready.then(() => createApp(BlenderPilot).mount('#app'))
