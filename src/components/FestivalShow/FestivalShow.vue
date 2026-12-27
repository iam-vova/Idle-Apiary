<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { setMusicTheme } from '../../audio/music'
import { audioGraph, isMusicOn, isPlatformMuted, musicVolume } from '../../audio/sfx'
import { createFestivalShow } from '../../rendering/festival/show'
import { useLocale } from '../../composables/useLocale'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

/** Песня громче фоновой темы: она и есть праздник (громкость музыки из настроек сверху). */
const SONG_GAIN = 0.45

/** Сцена праздника поверх игры: видео постановки с её песней и камерой; по окончании или «Пропустить» — end. */
const emit = defineEmits<{ end: [] }>()
const { t } = useLocale()
const film = ref<HTMLVideoElement>()
const skip = ref<InstanceType<typeof GameButton>>()
const ready = ref(false)
const opening = ref(true)
const fading = ref(false)
let stop: (() => void) | undefined
let sound: { source: MediaElementAudioSourceNode; gain: GainNode } | null = null
let finished = false

function finish() {
  if (finished) return
  finished = true
  emit('end')
}

function updateFade() {
  const video = film.value
  if (!video) return
  opening.value = video.currentTime < 2.5
  fading.value = video.duration - video.currentTime < 0.8
}

/** Звук видео — через общую шину музыки: громкость и «выкл» из настроек действуют и здесь. */
function connectSound(video: HTMLVideoElement) {
  const graph = audioGraph()
  if (!graph) {
    video.volume = isMusicOn() && !isPlatformMuted() ? SONG_GAIN * musicVolume() : 0
    return
  }
  const source = graph.ctx.createMediaElementSource(video)
  const gain = graph.ctx.createGain()
  gain.gain.value = SONG_GAIN
  source.connect(gain).connect(graph.musicBus)
  sound = { source, gain }
}

onMounted(() => {
  const video = film.value!
  skip.value?.$el.focus({ preventScroll: true })
  setMusicTheme('quiet')
  connectSound(video)
  stop = createFestivalShow(video, finish)
})
onBeforeUnmount(() => {
  stop?.()
  sound?.source.disconnect()
  sound?.gain.disconnect()
  setMusicTheme('morning')
})
</script>

<template>
  <div class="festival-show" role="dialog" aria-modal="true" :aria-label="t('misc.festival.title')">
    <video
      ref="film"
      class="festival-show__film"
      :class="{ 'festival-show__film--visible': ready && !fading }"
      :aria-label="t('misc.festival.show.film')"
      playsinline
      crossorigin="anonymous"
      disablepictureinpicture
      @playing="ready = true"
      @timeupdate="updateFade"
    ></video>
    <p v-if="!ready" class="festival-show__loading" role="status">{{ t('misc.festival.show.loading') }}</p>
    <p v-else class="festival-show__title" :class="{ 'festival-show__title--hidden': !opening }">
      <GameIcon name="bee" />
      {{ t('misc.festival.title') }}
    </p>
    <GameButton ref="skip" class="festival-show__skip" @keydown.tab.prevent @click="finish">
      {{ t('misc.festival.show.skip') }}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="m3 3 7 5-7 5z" fill="currentColor" />
        <path d="M13 3v10" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </GameButton>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
