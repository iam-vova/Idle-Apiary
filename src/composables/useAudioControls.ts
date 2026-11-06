import { onBeforeUnmount, ref } from 'vue'
import { startMusic } from '../audio/music'
import { isMusicOn, isSoundOn, setMusic, setSound, suspendAudio, unlockAudio } from '../audio/sfx'

/**
 * Кнопки музыки и звуков. Браузер разрешает звук только после жеста игрока — первый клик в любом месте
 * включает звук и музыку. В скрытой вкладке звук на паузе.
 */
export function useAudioControls() {
  const soundOn = ref(isSoundOn())
  const musicOn = ref(isMusicOn())

  function start() {
    unlockAudio()
    startMusic()
  }
  function toggleMusic() {
    setMusic((musicOn.value = !musicOn.value))
    start()
  }
  function toggleSound() {
    setSound((soundOn.value = !soundOn.value))
    start()
  }
  const onVisibility = () => suspendAudio(document.visibilityState === 'hidden')

  window.addEventListener('pointerdown', start, { once: true })
  document.addEventListener('visibilitychange', onVisibility)
  onBeforeUnmount(() => {
    window.removeEventListener('pointerdown', start)
    document.removeEventListener('visibilitychange', onVisibility)
  })
  return { soundOn, musicOn, toggleMusic, toggleSound }
}
