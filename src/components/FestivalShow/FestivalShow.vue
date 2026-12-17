<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import songUrl from '../../assets/blender/festival-scene/festival-song.mp3?url'
import { setMusicTheme } from '../../audio/music'
import { audioGraph, isMusicOn, musicVolume } from '../../audio/sfx'
import { createFestivalShow, loadFestivalShow } from '../../rendering/festival/show'

/** Песня громче фоновой темы: она и есть праздник (громкость музыки из настроек сверху). */
const SONG_GAIN = 0.45

/** Сцена праздника поверх игры: площадка, гости и камера постановки под свою песню; по окончании или «Пропустить» — end. */
const emit = defineEmits<{ end: [] }>()
const canvas = ref<HTMLCanvasElement>()
const ready = ref(false)
let show: ReturnType<typeof createFestivalShow> | null = null
let resize: (() => void) | null = null
let song: HTMLAudioElement | null = null
let songNode: { source: MediaElementAudioSourceNode; gain: GainNode } | null = null
let finished = false

function finish() {
  if (finished) return
  finished = true
  stopSong()
  setMusicTheme('morning')
  emit('end')
}

function playSong() {
  song = new Audio(songUrl)
  song.preload = 'auto'
  const graph = audioGraph()
  if (graph) {
    // через общую шину музыки: громкость и «выкл» из настроек действуют и здесь
    const source = graph.ctx.createMediaElementSource(song)
    const gain = graph.ctx.createGain()
    gain.gain.value = SONG_GAIN
    source.connect(gain).connect(graph.musicBus)
    songNode = { source, gain }
  } else song.volume = isMusicOn() ? SONG_GAIN * musicVolume() : 0
  song.play().catch(() => {
    song = null // браузер не дал звук — сцена идёт по часам
  })
}
function stopSong() {
  song?.pause()
  songNode?.source.disconnect()
  songNode?.gain.disconnect()
  song = songNode = null
}

onMounted(async () => {
  setMusicTheme('quiet')
  const assets = await loadFestivalShow().catch((e) => {
    console.error(e)
    return null
  })
  const el = canvas.value
  if (finished) return
  if (!assets || !el) return finish() // комплекта сцены нет — сразу к итогам
  resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    el.width = Math.round(el.clientWidth * dpr)
    el.height = Math.round(el.clientHeight * dpr)
  }
  resize()
  window.addEventListener('resize', resize)
  show = createFestivalShow(el, assets, {
    // сцена идёт за песней, пока та играет: движения и камера в такт
    clock: () => (song && !song.paused && song.readyState >= 2 ? song.currentTime : null),
    end: finish,
  })
  ready.value = true
  playSong()
  show.start()
})
onBeforeUnmount(() => {
  show?.dispose()
  stopSong()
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
