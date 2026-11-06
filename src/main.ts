import '@fontsource/nunito/cyrillic-600.css'
import '@fontsource/nunito/cyrillic-800.css'
import '@fontsource/nunito/latin-600.css'
import '@fontsource/nunito/latin-800.css'
import '@fontsource/tiny5/cyrillic-400.css'
import '@fontsource/tiny5/latin-400.css'
import { createApp } from 'vue'
// глобальные стили — до компонентов: элементы компонентов уточняют общие блоки (wood-button, ribbon) и должны идти после
import './styles/index.scss'
import App from './components/App/App.vue'

createApp(App).mount('#app')
