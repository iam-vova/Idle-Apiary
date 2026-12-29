import { onBeforeUnmount, ref } from 'vue'
import { startMusic } from '../audio/music'
import {
  isMusicOn,
  isSoundOn,
  musicVolume as readMusicVolume,
  setMusic,
  setSound,
  setVolume,
  soundVolume as readSoundVolume,
  suspendAudio,
  unlockAudio,
} from '../audio/sfx'

/**
 * Кнопки музыки и звуков. Браузер разрешает звук только после жеста игрока — первый клик в любом месте
 * включает звук и музыку (useAudioGestures). В скрытой вкладке звук на паузе.
 */
// Общие для всех кнопок: на панели и в настройках переключатели должны совпадать.
const soundOn = ref(isSoundOn())
const musicOn = ref(isMusicOn())
const soundVolume = ref(readSoundVolume())
const musicVolume = ref(readMusicVolume())

function start() {
  unlockAudio()
  startMusic()
}

/**
 * Жесты игрока будят звук: вызывается один раз в корне игры. Раньше слушатели жили в окне настроек и появлялись
 * только с ним, поэтому после перезагрузки (смена истории) звук молчал, пока не открыть настройки.
 */
export function useAudioGestures() {
  const onVisibility = () => suspendAudio(document.visibilityState === 'hidden')

  // На iOS звук после прерывания (звонок, другое приложение) возобновляется только внутри жеста игрока:
  // каждое касание будит приостановленный звук, а не только первое. Слушаем на погружении (capture): карта,
  // заставка и перетаскивание панелей гасят всплытие pointerdown, и после перезагрузки первый клик по ним
  // не включал звук. Клавиша — тоже жест (игра с клавиатуры).
  const gestures = ['pointerdown', 'touchend', 'keydown'] as const
  for (const name of gestures) window.addEventListener(name, start, true)
  document.addEventListener('visibilitychange', onVisibility)
  // в iframe портала visibilitychange приходит не всегда: возврат фокуса и страница из кэша тоже будят звук
  window.addEventListener('focus', onVisibility)
  window.addEventListener('pageshow', onVisibility)
  onBeforeUnmount(() => {
    window.removeEventListener('focus', onVisibility)
    window.removeEventListener('pageshow', onVisibility)
    for (const name of gestures) window.removeEventListener(name, start, true)
    document.removeEventListener('visibilitychange', onVisibility)
  })
}

export function useAudioControls() {
  function toggleMusic() {
    setMusic((musicOn.value = !musicOn.value))
    start()
  }
  function toggleSound() {
    setSound((soundOn.value = !soundOn.value))
    start()
  }
  /** Ползунок громкости; сдвинули выключенный звук — он включается. */
  function changeVolume(kind: 'sound' | 'music', level: number) {
    setVolume(kind, level)
    const on = kind === 'sound' ? soundOn : musicOn
    if (kind === 'sound') soundVolume.value = level
    else musicVolume.value = level
    if (level > 0 && !on.value) (kind === 'sound' ? toggleSound : toggleMusic)()
    else start()
  }
  return { soundOn, musicOn, soundVolume, musicVolume, toggleMusic, toggleSound, changeVolume }
}
