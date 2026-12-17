<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { setMusicTheme } from '../../audio/music'
import { audioGraph, isMusicOn, musicVolume } from '../../audio/sfx'
import { createFestivalShow, loadFestivalShow } from '../../rendering/festival/show'

/** Песня громче фоновой темы: она и есть праздник (громкость музыки из настроек сверху). */
const SONG_GAIN = 0.45

/** Сцена праздника поверх игры: видео постановки с её песней и камерой; по окончании или «Пропустить» — end. */
const emit = defineEmits<{ end: [] }>()
const canvas = ref<HTMLCanvasElement>()
const ready = ref(false)
let show: ReturnType<typeof createFestivalShow> | null = null
let sound: { source: MediaElementAudioSourceNode; gain: GainNode } | null = null
let resize: (() => void) | null = null
let finished = false

function finish() {
  if (finished) return
  finished = true
  setMusicTheme('morning')
  emit('end')
}

/** Звук видео — через общую шину музыки: громкость и «выкл» из настроек действуют и здесь. */
function connectSound(video: HTMLVideoElement) {
  const graph = audioGraph()
  if (!graph) {
    video.volume = isMusicOn() ? SONG_GAIN * musicVolume() : 0
    return
  }
  const source = graph.ctx.createMediaElementSource(video)
  const gain = graph.ctx.createGain()
  gain.gain.value = SONG_GAIN
  source.connect(gain).connect(graph.musicBus)
  sound = { source, gain }
}

onMounted(async () => {
  setMusicTheme('quiet')
  const video = await loadFestivalShow()
  const el = canvas.value
  if (finished) return
  if (!video || !el) return finish() // видео не открылось — сразу к итогам
  resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    el.width = Math.round(el.clientWidth * dpr)
    el.height = Math.round(el.clientHeight * dpr)
  }
  resize()
  window.addEventListener('resize', resize)
  connectSound(video)
  show = createFestivalShow(el, video, { end: finish })
  ready.value = true
  void show.start()
})
onBeforeUnmount(() => {
  show?.dispose()
  sound?.source.disconnect()
  sound?.gain.disconnect()
  if (resize) window.removeEventListener('resize', resize)
  if (!finished) setMusicTheme('morning')
})
</script>

<template>
  <div class="festival-show" role="dialog" aria-modal="true" aria-label="Медовый фестиваль">
    <canvas ref="canvas" class="festival-show__canvas"></canvas>
    <p v-if="!ready" class="festival-show__loading">Готовим праздник…</p>
    <p v-if="ready" class="festival-show__title">Медовый фестиваль</p>
    <button class="game-button game-button--pill festival-show__skip" @click="finish">Пропустить</button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
