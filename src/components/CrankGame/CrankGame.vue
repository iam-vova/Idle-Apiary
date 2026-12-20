<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import {
  CRANK_SECONDS,
  CRANK_ZONE,
  createCrank,
  crankBoostSec,
  crankDone,
  crankInZone,
  crankScore,
  crankZoneCenter,
  stepCrank,
} from '../../services/crank-game'

/**
 * Окно мини-игры «Медогонка»: зажми — ручка разгоняется, отпусти — тормозит; держи стрелку в зелёной зоне.
 * finish — с долей времени в зоне (0…1); закрыть до первого нажатия — без награды, значок остаётся.
 */
const emit = defineEmits<{ finish: [score: number]; close: [] }>()

const crank = reactive(createCrank())
const hold = ref(false)
/** Угол ручки, градусы: крутится со скоростью стрелки. */
const angle = ref(0)
const done = computed(() => crankDone(crank))
const started = computed(() => crank.time !== null)
const score = computed(() => crankScore(crank))
const inZone = computed(() => started.value && crankInZone(crank))

// шкала — полукруг: 0 — слева, 1 — справа
const R = 80
const point = (v: number) => {
  const a = Math.PI * (1 - v)
  return `${100 + R * Math.cos(a)} ${100 - R * Math.sin(a)}`
}
const arc = (from: number, to: number) => {
  const a = Math.max(0, from),
    b = Math.min(1, to)
  return `M ${point(a)} A ${R} ${R} 0 0 1 ${point(b)}`
}
const zoneArc = computed(() => {
  const c = crankZoneCenter(crank.time ?? 0)
  return arc(c - CRANK_ZONE / 2, c + CRANK_ZONE / 2)
})
const needle = computed(() => -90 + 180 * crank.speed)

let frame = 0
let last = 0
function loop(now: number) {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
  last = now
  if (!done.value) {
    stepCrank(crank, dt, hold.value)
    angle.value = (angle.value + crank.speed * 900 * dt) % 360
  }
  frame = requestAnimationFrame(loop)
}
const press = (on: boolean) => {
  if (!done.value) hold.value = on
}
const onKey = (e: KeyboardEvent) => {
  if (e.code !== 'Space') return
  e.preventDefault()
  press(e.type === 'keydown')
}
onMounted(() => {
  frame = requestAnimationFrame(loop)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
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
    <section class="crank-game__window" role="dialog" aria-modal="true" aria-label="Медогонка">
      <header class="crank-game__head">
        <h2 class="game-panel__title">Медогонка</h2>
        <button class="game-button game-button--close" aria-label="Закрыть" @click="close">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <template v-if="!done">
        <p class="crank-game__hint">
          {{ started ? 'Держи стрелку в зелёной зоне' : 'Зажми ручку, чтобы крутить. Отпустишь — замедлится' }}
        </p>
        <svg class="crank-game__gauge" viewBox="0 0 200 112" aria-hidden="true">
          <path class="crank-game__track" :d="arc(0, 1)" />
          <path class="crank-game__zone" :class="{ 'crank-game__zone--hit': inZone }" :d="zoneArc" />
          <g :transform="`rotate(${needle} 100 100)`">
            <line class="crank-game__needle" x1="100" y1="100" x2="100" y2="34" />
          </g>
          <circle class="crank-game__pivot" cx="100" cy="100" r="7" />
        </svg>
        <button
          class="crank-game__crank"
          :class="{ 'crank-game__crank--hold': hold }"
          aria-label="Крутить ручку медогонки"
          @pointerdown.prevent="press(true)"
          @pointerup="press(false)"
          @pointerleave="press(false)"
          @pointercancel="press(false)"
          @contextmenu.prevent
        >
          <img class="crank-game__machine" :src="BUILDING_ICONS.extractor" alt="" draggable="false" />
          <svg class="crank-game__wheel" viewBox="0 0 100 100" :style="{ rotate: `${angle}deg` }" aria-hidden="true">
            <circle cx="50" cy="50" r="30" />
            <line x1="50" y1="50" x2="50" y2="14" />
            <circle class="crank-game__knob" cx="50" cy="14" r="9" />
          </svg>
        </button>
        <div class="game-bar crank-game__time" role="progressbar" aria-label="Время">
          <span class="game-bar__fill" :style="{ width: `${(1 - (crank.time ?? 0) / CRANK_SECONDS) * 100}%` }"></span>
        </div>
      </template>

      <template v-else>
        <div class="crank-game__result">
          <i class="game-icon game-icon--star" aria-hidden="true"></i>
          <b>{{ score >= 0.8 ? 'Отлично!' : score >= 0.5 ? 'Хорошо!' : 'Неплохо' }}</b>
          <p>Стрелка в зоне {{ Math.round(score * 100) }}% времени</p>
          <p class="crank-game__reward">Переработка ×2 на {{ crankBoostSec(score) }} с</p>
        </div>
        <button class="game-button game-button--build game-button--wide" @click="emit('finish', score)">Забрать</button>
      </template>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
