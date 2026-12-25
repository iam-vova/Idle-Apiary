<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { bookBeePage, loadBookBee } from '../../rendering/spine/book-bee'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'

/**
 * Живая пчела из книги (Spine): разовое движение intro (happy, welcome), потом спокойное парение idle.
 * Нажатие — пчела подмигивает (welcome). Пока скелет грузится — пусто, ready сообщает, что пчела нарисована.
 */
const props = defineProps<{
  /** Скин: forest, scout, lavender, buckwheat, dew, wax, festival, golden. */
  skin: string
  intro?: 'happy' | 'welcome'
}>()
const emit = defineEmits<{ ready: [] }>()
const canvas = ref<HTMLCanvasElement>()
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let data: SkeletonData | null = null
let image: HTMLImageElement | null = null
let frame = 0
let clip = { name: props.intro ?? 'idle', start: performance.now() }
const play = (name: string) => (clip = { name, start: performance.now() })
// другая пчела — снова со своим вступлением
watch(
  () => props.skin,
  () => play(props.intro ?? 'idle'),
)

function draw(now: number) {
  frame = requestAnimationFrame(draw)
  const c = canvas.value
  if (!c || !data || !image || !c.clientWidth) return
  const dpr = Math.min(devicePixelRatio || 1, 2),
    w = c.clientWidth,
    h = c.clientHeight
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
  }
  const g = c.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  let anim = data.animations[clip.name] ? clip.name : 'idle'
  let time = calm ? 0 : (now - clip.start) / 1000
  const duration = data.animations[anim]?.duration ?? 1
  // разовое движение проигрывается один раз и переходит в парение
  if (anim !== 'idle' && time > duration) {
    play('idle')
    anim = 'idle'
    time = 0
  }
  // скелет 560 × 600 единиц, начало координат чуть ниже центра
  const s = Math.min(w / 560, h / 600)
  drawSkeleton(
    g,
    data,
    image,
    anim,
    anim === 'idle' ? time % duration : time,
    { x: w / 2, y: h / 2 + 34 * s, scale: s },
    undefined,
    props.skin,
  )
}
onMounted(() => {
  const img = new Image()
  img.src = bookBeePage
  void Promise.all([loadBookBee(), img.decode()])
    .then(([d]) => {
      data = d
      image = img
      clip.start = performance.now()
      frame = requestAnimationFrame(draw)
      emit('ready')
    })
    .catch(() => {})
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <canvas ref="canvas" class="book-bee" aria-hidden="true" @click="play('welcome')"></canvas>
</template>

<style lang="scss" src="./styles/component.scss"></style>
