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
import { initLocale } from './services/locale'

initLocale()

createApp(BlenderPilot).mount('#app')
