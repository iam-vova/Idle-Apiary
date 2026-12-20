<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import ladle from '../../assets/wax-pour/ladle.webp'
import stream from '../../assets/wax-pour/stream.webp'
import candles from '../../assets/wax-pour/candles.webp'
import bars from '../../assets/wax-pour/bars.webp'
import moldRound from '../../assets/wax-pour/mold-round.webp'
import moldRoundCavity from '../../assets/wax-pour/mold-round-cavity.png'
import moldBar from '../../assets/wax-pour/mold-bar.webp'
import moldBarCavity from '../../assets/wax-pour/mold-bar-cavity.png'
import moldHex from '../../assets/wax-pour/mold-hex.webp'
import moldHexCavity from '../../assets/wax-pour/mold-hex-cavity.png'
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
  /** Что получится — для экрана результата: свечи или бруски. */
  product: 'candle' | 'bar'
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

// формы — спрайты в разрезе; полость (маска) между top и bottom — доли высоты картинки; w — ширина на сцене
const MOLDS: Record<
  WaxMold,
  { img: string; cavity: string; w: number; ratio: number; top: number; bottom: number; name: string }
> = {
  round: {
    img: moldRound,
    cavity: moldRoundCavity,
    w: 220,
    ratio: 376 / 420,
    top: 0.093,
    bottom: 0.907,
    name: 'Круглая форма',
  },
  bar: {
    img: moldBar,
    cavity: moldBarCavity,
    w: 280,
    ratio: 177 / 420,
    top: 0.169,
    bottom: 0.87,
    name: 'Форма-брусок',
  },
  hex: { img: moldHex, cavity: moldHexCavity, w: 230, ratio: 358 / 420, top: 0.087, bottom: 0.911, name: 'Форма-сота' },
}
/** Сцена 320×300: ковш сверху, носик — в центре; форма стоит внизу. */
const STAGE_H = 300
const SPOUT = { x: 160, y: 38 }
const mold = computed(() => MOLDS[pour.value.mold])
const moldH = computed(() => mold.value.w * mold.value.ratio)
const moldTop = computed(() => STAGE_H - 8 - moldH.value)
/** Уровень (0…1 полости) → доля высоты картинки формы. */
const frac = (level: number) => mold.value.bottom - level * (mold.value.bottom - mold.value.top)
const pct = (level: number) => `${frac(level) * 100}%`
/** Где струя касается воска (или дна) — в координатах сцены. */
const streamEnd = computed(() => moldTop.value + frac(pour.value.level) * moldH.value)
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

      <img
        v-if="done"
        class="wax-pour-game__product"
        :src="product === 'candle' ? candles : bars"
        :alt="product === 'candle' ? 'Свечи' : 'Восковые бруски'"
      />
      <button
        v-else
        class="wax-pour-game__stage"
        aria-label="Лить воск"
        @pointerdown.prevent="press(true)"
        @pointerup="press(false)"
        @pointerleave="press(false)"
        @pointercancel="press(false)"
        @contextmenu.prevent
      >
        <img
          v-if="pour.flow > 0.01"
          class="wax-pour-game__stream"
          :src="stream"
          alt=""
          :style="{
            left: `${SPOUT.x}px`,
            top: `${SPOUT.y}px`,
            height: `${Math.max(0, streamEnd - SPOUT.y)}px`,
            width: `${6 + pour.flow * 40}px`,
          }"
        />
        <div class="wax-pour-game__mold" :style="{ width: `${mold.w}px`, height: `${moldH}px`, top: `${moldTop}px` }">
          <img class="wax-pour-game__mold-img" :src="mold.img" alt="" draggable="false" />
          <div class="wax-pour-game__cavity" :style="{ maskImage: `url(${mold.cavity})` }">
            <div
              class="wax-pour-game__band"
              :style="{ top: pct(pour.hi), height: `${(frac(pour.lo) - frac(pour.hi)) * 100}%` }"
            ></div>
            <div class="wax-pour-game__wax" :style="{ top: pct(pour.level) }"></div>
          </div>
          <i class="wax-pour-game__mark" :style="{ top: pct(pour.hi) }"></i>
          <i class="wax-pour-game__mark" :style="{ top: pct(pour.lo) }"></i>
        </div>
        <img
          class="wax-pour-game__ladle"
          :class="{ 'wax-pour-game__ladle--pour': hold && pour.result === null }"
          :src="ladle"
          alt=""
          draggable="false"
        />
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
