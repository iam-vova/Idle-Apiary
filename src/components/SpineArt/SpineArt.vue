<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'

/**
 * Небольшая Spine-картинка интерфейса на своём холсте: разовое движение intro, потом цикл idle; нажатие — клип tap.
 * Скелет вписывается по центру: unit единиц скелета на ширину (высоту) холста, lift — сдвиг вниз в единицах.
 * Пока скелет и текстура грузятся — пусто; ready — уже нарисовано.
 */
const props = withDefaults(
  defineProps<{
    load: () => Promise<SkeletonData>
    page: string
    intro?: string
    tap?: string
    unit?: number
    lift?: number
    skin?: string
  }>(),
  { intro: undefined, tap: undefined, unit: 600, lift: 0, skin: undefined },
)
const emit = defineEmits<{ ready: [] }>()
const canvas = ref<HTMLCanvasElement>()
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let data: SkeletonData | null = null
let image: HTMLImageElement | null = null
let frame = 0
let clip = { name: props.intro ?? 'idle', start: performance.now() }
const play = (name: string) => (clip = { name, start: performance.now() })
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
  // разовое движение — один раз, дальше спокойный цикл
  if (anim !== 'idle' && time > duration) {
    play('idle')
    anim = 'idle'
    time = 0
  }
  const s = Math.min(w, h) / props.unit
  drawSkeleton(
    g,
    data,
    image,
    anim,
    anim === 'idle' ? time % duration : time,
    { x: w / 2, y: h / 2 + props.lift * s, scale: s },
    undefined,
    props.skin,
  )
}
let generation = 0
function start() {
  const request = ++generation
  cancelAnimationFrame(frame)
  data = null
  const img = new Image()
  img.src = props.page
  void Promise.all([props.load(), img.decode()])
    .then(([d]) => {
      if (request !== generation || !canvas.value) return
      data = d
      image = img
      clip = { name: props.intro ?? 'idle', start: performance.now() }
      draw(clip.start)
      emit('ready')
    })
    .catch(() => {})
}
// другой скелет (выбрали другое достижение) — загрузить и начать заново
watch(() => props.load, start)
onMounted(start)
onBeforeUnmount(() => {
  generation++
  cancelAnimationFrame(frame)
})
</script>

<template>
  <canvas ref="canvas" class="spine-art" aria-hidden="true" @click="tap && play(tap)"></canvas>
</template>

<style lang="scss" src="./styles/component.scss"></style>
