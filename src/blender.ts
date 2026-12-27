import './styles/blender-fonts.scss'
import './styles/nunito.scss'
// Общие блоки интерфейса подключаются раньше компонентов: те дополняют их своими классами.
import './styles/game-icon.scss'
import './styles/game-bar.scss'
import './styles/game-button.scss'
import './styles/game-panel.scss'
import { createApp } from 'vue'
import BlenderPilot from './components/BlenderPilot/BlenderPilot.vue'
import { initLocale, refreshPlatformLocale, reportPlatformLocale } from './services/locale'
import { crazyLoading, initCrazyGames, onCrazyGames } from './services/crazygames'
import { initYandexGames, onYandexGames, yandexLang } from './services/yandex-games'

// язык игрока (его словарь грузится отдельно) — до показа игры, чтобы она не мелькнула на русском
const locale = initLocale()
crazyLoading(true)
// Язык CrazyGames известен после загрузки SDK: если игрок не выбирал язык сам — берём его
const sdk = initCrazyGames().then((api) => {
  if (api) refreshPlatformLocale()
  return api
})
// Яндекс Игры: язык и облачный прогресс — тоже после загрузки SDK
const yandex = initYandexGames().then((api) => {
  if (api) reportPlatformLocale(yandexLang(api))
  return api
})

// На CrazyGames и Яндекс Играх игра ждёт SDK (не дольше 6 секунд): облачное сохранение должно попасть в браузер
// раньше, чем игра его прочитает. Вне площадок — сразу.
const SDK_WAIT_MS = 6000
const ready = Promise.all([
  locale,
  onCrazyGames() ? Promise.race([sdk, new Promise((resolve) => setTimeout(resolve, SDK_WAIT_MS))]) : undefined,
  onYandexGames() ? Promise.race([yandex, new Promise((resolve) => setTimeout(resolve, SDK_WAIT_MS))]) : undefined,
])
void ready.then(() => createApp(BlenderPilot).mount('#app'))
