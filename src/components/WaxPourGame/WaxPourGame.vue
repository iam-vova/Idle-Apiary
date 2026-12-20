<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  WAX_PERFECT,
  createWaxPour,
  currentPour,
  stepWaxPour,
  waxCoins,
  waxGoods,
  waxDone,
  waxScore,
  waxStarted,
  type WaxMold,
} from '../../services/wax-pour-game'

/**
 * Окно мини-игры «Отливка воска»: ковш над формой — зажми, и льётся расплавленный воск; отпусти у отметки.
 * Три формы подряд (круглая, брусок, сота). Награда — чем точнее, тем больше: в «Восковом шедевре» свечи сразу
 * продаются (coins), в кампании — изделия на склад воскоплавки для заказов (goods).
 * finish — со средней точностью (0…1); закрыть до первого нажатия — без награды, значок остаётся.
 */
const props = defineProps<{
  reward: 'coins' | 'goods'
  /** Доход пасеки в минуту: от него цена свечей. */
  incomePerMin: number
}>()
const emit = defineEmits<{ finish: [score: number]; close: [] }>()

const game = reactive(createWaxPour())
const hold = ref(false)
const done = computed(() => waxDone(game))
const started = computed(() => waxStarted(game))
const pour = computed(() => currentPour(game))
const score = computed(() => waxScore(game))
/** Награда за уже готовые формы — растёт на глазах. */
const amount = computed(() =>
  !started.value ? 0 : props.reward === 'coins' ? waxCoins(score.value, props.incomePerMin) : waxGoods(score.value),
)

// форма в координатах SVG 200×170: верх и низ полости — уровень воска считается между ними
const MOLDS: Record<WaxMold, { path: string; top: number; bottom: number; name: string }> = {
  round: { path: 'M 52 72 Q 52 158 100 158 Q 148 158 148 72 Z', top: 72, bottom: 158, name: 'Круглая форма' },
  bar: { path: 'M 38 96 L 162 96 L 156 158 L 44 158 Z', top: 96, bottom: 158, name: 'Форма-брусок' },
  hex: { path: 'M 100 62 L 146 86 L 146 136 L 100 160 L 54 136 L 54 86 Z', top: 62, bottom: 160, name: 'Форма-сота' },
}
const mold = computed(() => MOLDS[pour.value.mold])
const y = (level: number) => mold.value.bottom - level * (mold.value.bottom - mold.value.top)
const verdict = computed(() => {
  const p = pour.value
  if (p.result === null) return ''
  if (p.spilled) return 'Перелил!'
  if (p.result >= 0.95) return 'Точно в метку!'
  if (p.result >= 0.6) return p.level < p.lo ? 'Чуть не долил' : 'Чуть перелил'
  return p.level < p.lo ? 'Маловато' : 'Многовато'
})

let frame = 0
let last = 0
function loop(now: number) {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
  last = now
  stepWaxPour(game, dt, hold.value)
  if (done.value) hold.value = false
  frame = requestAnimationFrame(loop)
}
const press = (on: boolean) => {
  hold.value = on && !done.value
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
/** Закрыть посреди игры — засчитать готовые формы; до начала — просто закрыть. */
function close() {
  if (started.value) emit('finish', score.value)
  else emit('close')
}
</script>

<template>
  <div class="wax-pour-game" @click.self="close">
    <section class="wax-pour-game__window" role="dialog" aria-modal="true" aria-label="Отливка воска">
      <header class="wax-pour-game__head">
        <h2 class="game-panel__title">Отливка воска</h2>
        <button class="game-button game-button--close" aria-label="Закрыть" @click="close">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <div class="wax-pour-game__steps" aria-label="Формы">
        <span
          v-for="(p, i) in game.pours"
          :key="i"
          class="wax-pour-game__step"
          :class="{
            'wax-pour-game__step--now': i === game.index && !done,
            'wax-pour-game__step--good': p.result !== null && p.result >= 0.6,
            'wax-pour-game__step--bad': p.result !== null && p.result < 0.6,
          }"
        ></span>
      </div>
      <p class="wax-pour-game__hint" :class="{ 'wax-pour-game__hint--verdict': verdict || done }">
        {{
          done
            ? score >= WAX_PERFECT
              ? 'Свечи — загляденье!'
              : score >= 0.5
                ? 'Хорошие свечи!'
                : 'Свечи получились'
            : verdict || (started ? `${mold.name}: отпусти у отметки` : 'Зажми, чтобы лить воск, и отпусти у отметки')
        }}
      </p>

      <button
        class="wax-pour-game__stage"
        :disabled="done"
        aria-label="Лить воск"
        @pointerdown.prevent="press(true)"
        @pointerup="press(false)"
        @pointerleave="press(false)"
        @pointercancel="press(false)"
        @contextmenu.prevent
      >
        <svg viewBox="0 0 200 170" aria-hidden="true">
          <defs>
            <clipPath id="wax-mold">
              <path :d="mold.path" />
            </clipPath>
            <linearGradient id="wax-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#ffe9a3" />
              <stop offset="1" stop-color="#f0b941" />
            </linearGradient>
          </defs>
          <!-- ковш: наклоняется, пока льётся -->
          <g class="wax-pour-game__ladle" :style="{ rotate: `${hold && pour.result === null ? -16 : 0}deg` }">
            <path d="M 70 18 L 130 18 L 124 44 Q 100 54 76 44 Z" />
            <rect x="128" y="22" width="44" height="7" rx="3" />
          </g>
          <rect
            v-if="pour.flow > 0.01 && !done"
            class="wax-pour-game__stream"
            :x="100 - 1.5 - pour.flow * 9"
            y="40"
            :width="3 + pour.flow * 18"
            :height="Math.max(0, y(pour.level) - 40)"
            rx="2"
          />
          <path class="wax-pour-game__mold" :d="mold.path" />
          <g clip-path="url(#wax-mold)">
            <rect class="wax-pour-game__wax" x="0" :y="y(pour.level)" width="200" height="170" />
            <rect class="wax-pour-game__shine" x="0" :y="y(pour.level)" width="200" height="3" />
            <rect class="wax-pour-game__band" x="0" :y="y(pour.hi)" width="200" :height="y(pour.lo) - y(pour.hi)" />
          </g>
          <line class="wax-pour-game__mark" x1="30" :y1="y(pour.hi)" x2="170" :y2="y(pour.hi)" />
          <line class="wax-pour-game__mark" x1="30" :y1="y(pour.lo)" x2="170" :y2="y(pour.lo)" />
          <path class="wax-pour-game__mold-rim" :d="mold.path" />
        </svg>
      </button>

      <p class="wax-pour-game__reward" :class="{ 'wax-pour-game__reward--live': started }">
        <template v-if="reward === 'coins'">
          Свечи на продажу · {{ amount }}
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
        </template>
        <template v-else>Изделия на склад воскоплавки · {{ amount }} шт.</template>
      </p>
      <button v-if="done" class="game-button game-button--build game-button--wide" @click="emit('finish', score)">
        {{ reward === 'coins' ? 'Продать свечи' : 'Забрать на склад' }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
