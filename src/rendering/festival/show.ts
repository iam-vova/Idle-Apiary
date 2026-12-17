import videoUrl from '../../assets/blender/festival-scene/festival.mp4?url'

/** Камера, свет и конфетти уже сняты вместе с персонажами. Браузер выводит кадры напрямую. */
export function createFestivalShow(video: HTMLVideoElement, end: () => void) {
  const page = video.ownerDocument
  let attempt = 0

  async function play() {
    const id = ++attempt
    try {
      await video.play()
    } catch (error) {
      // Пауза при смене вкладки и пропуск во время загрузки тоже прерывают play().
      if (id !== attempt) return
      if (error instanceof DOMException && error.name === 'NotAllowedError' && !video.muted) {
        video.muted = true
        void play()
      } else end()
    }
  }

  function visibility() {
    if (page.hidden) {
      attempt++
      video.pause()
    } else void play()
  }

  page.addEventListener('visibilitychange', visibility)
  video.onended = video.onerror = end
  video.src = videoUrl
  visibility()

  return () => {
    attempt++
    page.removeEventListener('visibilitychange', visibility)
    video.onended = video.onerror = null
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
}
