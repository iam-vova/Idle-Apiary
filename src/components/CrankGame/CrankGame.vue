<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  CRANK_GOOD,
  CRANK_PERFECT,
  CRANK_SECONDS,
  createCrank,
  crankBoostSec,
  crankDone,
  crankInZone,
  crankScore,
  crankZoneCenter,
  stepCrank,
} from '../../services/crank-game'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'
import { honeyExtractorPage, loadHoneyExtractor } from '../../rendering/spine/honey-extractor'
import { mixClips } from '../../rendering/spine/mix'
import { crankSound } from '../../audio/sfx'
import { useLocale } from '../../composables/useLocale'

/**
 * Окно мини-игры «Медогонка»: сама медогонка крупно — зажми, и её ручка крутится, соты вращаются; пока стрелка
 * латунного прибора в зелёной зоне, из крана льётся мёд и ведро наполняется. Чем полнее ведро, тем дольше награда.
 * finish — с наполнением ведра (0…1); закрыть до первого нажатия — без награды, значок остаётся.
 */
const props = defineProps<{ /** Уровень медогонки: её вид (скин 1–3) и ширина зелёной зоны. */ level: number }>()
const emit = defineEmits<{ finish: [score: number]; close: [] }>()
const { t } = useLocale()

const crank = reactive(createCrank(props.level))
const hold = ref(false)
const done = computed(() => crankDone(crank))
const started = computed(() => crank.time !== null)
const score = computed(() => crankScore(crank))
const inZone = computed(() => started.value && crankInZone(crank))
const left = computed(() => Math.ceil(CRANK_SECONDS - (crank.time ?? 0)))

// прибор — полукруг: 0 — слева, 1 — справа
const point = (v: number, r: number) => {
  const a = Math.PI * (1 - v)
  return `${100 + r * Math.cos(a)} ${108 - r * Math.sin(a)}`
}
const arc = (from: number, to: number, r: number) =>
  `M ${point(Math.max(0, from), r)} A ${r} ${r} 0 0 1 ${point(Math.min(1, to), r)}`
const zoneArc = computed(() => {
  const c = crankZoneCenter(crank.time ?? 0)
  return arc(c - crank.zone / 2, c + crank.zone / 2, 62)
})
const TICKS = Array.from({ length: 11 }, (_, i) => i / 10)
const needle = computed(() => -90 + 180 * crank.speed)

// --- медогонка: скелет с карты, клипы Spin (ручка, соты) и Pour (кран, струя, ведро) — каждый в своём времени ---
const canvas = ref<HTMLCanvasElement | null>(null)
const W = 340,
  H = 300
let data: SkeletonData | null = null
let image: HTMLImageElement | null = null
let spinT = 0
/** Кран: 0 — закрыт; 0–1 — открывается; 1–3,8 — льётся; 3,86–4,5 — закрывается. */
let streamT = 0
function drawMachine(dt: number) {
  const ctx = canvas.value?.getContext('2d')
  if (!ctx || !data || !image) return
  const spin = data.animations.Spin
  spinT = (spinT + dt * crank.speed * 3) % (spin?.duration ?? 4)
  const pour = inZone.value && !done.value
  if (pour) {
    if (streamT >= 3.86) streamT = 0.6
    streamT += dt
    if (streamT > 3.8) streamT -= 2
  } else if (streamT > 0) {
    if (streamT < 3.86) streamT = 3.86
    streamT += dt
    if (streamT > 4.5) streamT = 0
  }
  const fill = score.value
  mixClips(data, 'Crank', [
    { anim: 'Spin', time: spinT },
    { anim: 'Pour', time: streamT, bones: ['lever', 'flow', 'splash'], slots: ['flow', 'splash'] },
    { anim: 'Pour', time: fill > 0.01 ? 1 + 3 * fill : 0, bones: ['wave', 'bucket'], slots: ['bucket'] },
    { anim: 'Pour', time: fill > 0.02 ? 1.2 : 0, slots: ['wave'] },
  ])
  const dpr = window.devicePixelRatio || 1
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)
  drawSkeleton(
    ctx,
    data,
    image,
    'Crank',
    0,
    { x: W / 2, y: H - 62, scale: 0.29 },
    new Set(),
    `Extractor-${props.level}`,
  )
}

let frame = 0
let last = 0
const sound = crankSound()
function loop(now: number) {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
  last = now
  if (!done.value) stepCrank(crank, dt, hold.value)
  sound.set(done.value ? 0 : crank.speed)
  drawMachine(dt)
  frame = requestAnimationFrame(loop)
}
const press = (on: boolean) => {
  if (!done.value) hold.value = on
}
const onKey = (e: KeyboardEvent) => {
  // Escape — как крестик: набранный результат засчитывается
  if (e.key === 'Escape' && e.type === 'keydown' && !e.repeat) return close()
  if (e.code !== 'Space') return
  e.preventDefault()
  press(e.type === 'keydown')
}
onMounted(async () => {
  const dpr = window.devicePixelRatio || 1
  if (canvas.value) {
    canvas.value.width = W * dpr
    canvas.value.height = H * dpr
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  const img = new Image()
  img.src = honeyExtractorPage
  ;[data] = await Promise.all([loadHoneyExtractor(), img.decode()])
  image = img
  frame = requestAnimationFrame(loop)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  sound.stop()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
})
/** Закрыть посреди игры — засчитать то, что успел; до начала — просто закрыть. */
function close() {
  if (started.value) emit('finish', score.value)
  else emit('close')
}
</script>

<template>
  <div class="crank-game" @click.self="close">
    <section class="crank-game__window" role="dialog" aria-modal="true" :aria-label="t('misc.crank.title')">
      <header class="crank-game__head">
        <h2 class="game-panel__title">{{ t('misc.crank.title') }}</h2>
        <button class="game-button game-button--close" :aria-label="t('common.close')" @click="close">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <svg class="crank-game__gauge" viewBox="0 0 200 118" aria-hidden="true">
        <defs>
          <linearGradient id="crank-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#fcebb0" />
            <stop offset="0.45" stop-color="#d9a441" />
            <stop offset="0.6" stop-color="#a8701f" />
            <stop offset="1" stop-color="#e9c35e" />
          </linearGradient>
          <radialGradient id="crank-face" cx="0.5" cy="0.9" r="0.9">
            <stop offset="0" stop-color="#fffaf0" />
            <stop offset="1" stop-color="#f0dcb0" />
          </radialGradient>
        </defs>
        <path class="crank-game__rim" d="M 8 110 A 92 92 0 0 1 192 110 Z" />
        <path class="crank-game__face" d="M 19 108 A 81 81 0 0 1 181 108 Z" />
        <path class="crank-game__redline" :d="arc(0.88, 1, 62)" />
        <path class="crank-game__zone" :class="{ 'crank-game__zone--hit': inZone }" :d="zoneArc" />
        <line
          v-for="tick in TICKS"
          :key="tick"
          class="crank-game__tick"
          :x1="point(tick, 74).split(' ')[0]"
          :y1="point(tick, 74).split(' ')[1]"
          :x2="point(tick, tick % 0.5 === 0 ? 66 : 69).split(' ')[0]"
          :y2="point(tick, tick % 0.5 === 0 ? 66 : 69).split(' ')[1]"
        />
        <text class="crank-game__label" x="100" y="86">{{ t('misc.crank.gauge') }}</text>
        <g :transform="`rotate(${needle} 100 108)`">
          <path class="crank-game__needle" d="M 96.5 108 L 100 40 L 103.5 108 Z" />
        </g>
        <circle class="crank-game__hub" cx="100" cy="108" r="8" />
        <path class="crank-game__glass" d="M 30 96 A 72 72 0 0 1 150 44 A 80 80 0 0 0 30 96 Z" />
      </svg>

      <p class="crank-game__hint" :class="{ 'crank-game__hint--done': done }">
        {{
          done
            ? score >= CRANK_PERFECT
              ? t('misc.crank.full')
              : score >= CRANK_GOOD
                ? t('misc.crank.great')
                : t('misc.crank.little')
            : started
              ? inZone
                ? t('misc.crank.great')
                : t('misc.crank.backToZone')
              : t('misc.crank.intro')
        }}
      </p>
      <button
        class="crank-game__machine"
        :class="{ 'crank-game__machine--hold': hold }"
        :disabled="done"
        :aria-label="t('misc.crank.handle')"
        @pointerdown.prevent="press(true)"
        @pointerup="press(false)"
        @pointerleave="press(false)"
        @pointercancel="press(false)"
        @contextmenu.prevent
      >
        <canvas ref="canvas" :style="{ width: `${W}px`, aspectRatio: `${W} / ${H}` }"></canvas>
      </button>
      <p class="crank-game__reward" :class="{ 'crank-game__reward--live': inZone || done }">
        {{ t('misc.crank.reward', { percent: Math.round(score * 100), seconds: crankBoostSec(score) }) }}
      </p>
      <div v-if="!done" class="game-bar crank-game__time" role="progressbar" :aria-label="t('misc.crank.timeLeft')">
        <span class="game-bar__fill" :style="{ width: `${(1 - (crank.time ?? 0) / CRANK_SECONDS) * 100}%` }"></span>
        <span class="game-bar__text">
          {{ started ? t('misc.crank.left', { seconds: left }) : t('misc.crank.timer', { seconds: CRANK_SECONDS }) }}
        </span>
      </div>
      <button v-else class="game-button game-button--build game-button--wide" @click="emit('finish', score)">
        {{ t('misc.crank.take') }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
