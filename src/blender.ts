import './styles/blender-fonts.scss'
import './styles/nunito.scss'
// UI-кит — раньше компонентов: их стили дополняют блоки кита с той же специфичностью и должны идти в CSS позже
import './ui/GameIcon/GameIcon.vue'
import './ui/GameBar/GameBar.vue'
import './ui/GameButton/GameButton.vue'
import './ui/GamePanel/GamePanel.vue'
import './ui/PanelHead/PanelHead.vue'
import './ui/RowButton/RowButton.vue'
import { createApp } from 'vue'
import BlenderPilot from './components/BlenderPilot/BlenderPilot.vue'
import { initLocale, refreshPlatformLocale, reportPlatformLocale } from './services/locale'
import { crazyLoading, initCrazyGames, onCrazyGames } from './services/crazygames'
import { initYandexGames, onYandexGames, yandexLang } from './services/yandex-games'
import { markGameStarted } from './services/cloud-save'

// язык игрока (его словарь грузится отдельно) — до показа игры, чтобы она не мелькнула на русском
const locale = initLocale()
crazyLoading(true)
// Язык CrazyGames известен после загрузки SDK: если игрок не выбирал язык сам — берём его
const sdk = initCrazyGames().then(async (api) => {
  if (api) await refreshPlatformLocale()
  return api
})
// Яндекс Игры: язык и облачный прогресс — тоже после загрузки SDK
const yandex = initYandexGames().then(async (api) => {
  if (api) await reportPlatformLocale(yandexLang(api))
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
void ready.then(() => {
  createApp(BlenderPilot).mount('#app')
  markGameStarted()
})
