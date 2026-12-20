<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import candles from '../../assets/wax-pour/candles.webp'
import bars from '../../assets/wax-pour/bars.webp'
import moldRound from '../../assets/wax-pour/mold-round.webp'
import moldRoundCavity from '../../assets/wax-pour/mold-round-cavity.png'
import moldBar from '../../assets/wax-pour/mold-bar.webp'
import moldBarCavity from '../../assets/wax-pour/mold-bar-cavity.png'
import moldHex from '../../assets/wax-pour/mold-hex.webp'
import moldHexCavity from '../../assets/wax-pour/mold-hex-cavity.png'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'
import { loadWaxPour, waxPourPage } from '../../rendering/spine/wax-pour'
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
const productName = computed(() => (props.product === 'candle' ? 'Свечи' : 'Бруски'))
/** «+4 восковых бруска», «+1 свеча» — конкретная награда кампании. */
const goodsText = computed(() => {
  if (!started.value) return `Награда: ${props.product === 'candle' ? 'свечи' : 'восковые бруски'} на склад`
  const n = amount.value,
    few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14),
    one = n % 10 === 1 && n % 100 !== 11
  const word =
    props.product === 'candle'
      ? one
        ? 'свеча'
        : few
          ? 'свечи'
          : 'свечей'
      : one
        ? 'восковой брусок'
        : few
          ? 'восковых бруска'
          : 'восковых брусков'
  return `+${n} ${word}`
})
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
/** Сцена 320×346: ковш сверху, носик — в центре; форма стоит внизу. */
const STAGE_W = 320
const dpr = window.devicePixelRatio || 1
/** Верх всех форм на сцене — один: между ковшом и формой нет пустоты, какой бы ни была форма. */
const MOLD_TOP = 122
const STAGE_H = 330
/**
 * Ковш — Spine-скелет: начало координат под носиком, номинальный конец струи (172 ед. от носика при литье) — там же.
 * Ставим начало в (160, LADLE_Y), а длину струи (кость stream_length) тянем до поверхности воска.
 */
const LADLE_Y = 168
const LADLE_SCALE = 0.38
const STREAM_UNITS = 172
/** Холст ковша выше сцены на столько: ручка при наклоне уходит вверх. */
const PAD = 60
/** Холст шире сцены по бокам: ручка крупного ковша выходит вправо. */
const PAD_X = 50
const mold = computed(() => MOLDS[pour.value.mold])
const moldH = computed(() => mold.value.w * mold.value.ratio)
const moldTop = computed(() => MOLD_TOP)
/** Уровень (0…1 полости) → доля высоты картинки формы. */
const frac = (level: number) => mold.value.bottom - level * (mold.value.bottom - mold.value.top)
const pct = (level: number) => `${frac(level) * 100}%`
/** Где струя касается воска (или дна) — в координатах сцены. */
const streamEnd = computed(() => moldTop.value + frac(pour.value.level) * moldH.value)

// --- ковш: клипы idle → pour_start → pour_loop, по отпусканию pour_stop → idle (как в примере набора) ---
type LadleClip = 'idle' | 'pour_start' | 'pour_loop' | 'pour_stop'
const canvas = ref<HTMLCanvasElement | null>(null)
let skeleton: SkeletonData | null = null
let page: HTMLImageElement | null = null
let clip: LadleClip = 'idle'
let clipTime = 0
let pouring = false
function setPouring(on: boolean) {
  if (on === pouring) return
  pouring = on
  if (on) {
    clip = 'pour_start'
    clipTime = 0
  } else if (clip === 'pour_start' && clipTime < 0.09) {
    clip = 'idle' // короткое касание — струя не успела появиться
    clipTime = 0
  } else {
    // отпустили посреди наклона — начинаем возврат с той же позы, без внезапной полной струи
    clipTime = clip === 'pour_start' ? Math.min(0.19, (1 - Math.min(1, clipTime / 0.34)) * 0.2) : 0
    clip = 'pour_stop'
  }
}
function drawLadle(dt: number) {
  const ctx = canvas.value?.getContext('2d')
  if (!ctx || !skeleton || !page) return
  setPouring(hold.value && pour.value.result === null && !done.value)
  clipTime += dt
  const duration = skeleton.animations[clip]?.duration ?? 1
  if (clip === 'pour_start' && clipTime >= duration) [clip, clipTime] = ['pour_loop', clipTime - duration]
  else if (clip === 'pour_stop' && clipTime >= duration) [clip, clipTime] = ['idle', 0]
  else if (clip === 'idle' || clip === 'pour_loop') clipTime %= duration
  const dpr = window.devicePixelRatio || 1
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, STAGE_W + 2 * PAD_X, STAGE_H + PAD)
  const length = Math.max(0.015, (streamEnd.value - LADLE_Y) / (STREAM_UNITS * LADLE_SCALE) + 1)
  drawSkeleton(
    ctx,
    skeleton,
    page,
    clip,
    clipTime,
    { x: STAGE_W / 2 + PAD_X, y: LADLE_Y + PAD, scale: LADLE_SCALE },
    new Set(),
    undefined,
    {
      bones: { stream_length: { scaleY: length } },
    },
  )
}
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
  drawLadle(dt)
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
onMounted(async () => {
  frame = requestAnimationFrame(loop)
  const img = new Image()
  img.src = waxPourPage
  ;[skeleton] = await Promise.all([loadWaxPour(), img.decode()])
  page = img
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
              ? `${productName} — загляденье!`
              : score >= 0.5
                ? `Хорошие ${productName.toLowerCase()}!`
                : `${productName} получились`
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
        <div class="wax-pour-game__mold" :style="{ width: `${mold.w}px`, height: `${moldH}px`, top: `${moldTop}px` }">
          <img class="wax-pour-game__mold-img" :src="mold.img" alt="" draggable="false" />
          <div class="wax-pour-game__cavity" :style="{ maskImage: `url(${mold.cavity})` }">
            <div class="wax-pour-game__wax" :style="{ top: pct(pour.level) }"></div>
            <div
              class="wax-pour-game__band"
              :style="{ top: pct(pour.hi), height: `${(frac(pour.lo) - frac(pour.hi)) * 100}%` }"
            ></div>
          </div>
        </div>
        <canvas
          ref="canvas"
          class="wax-pour-game__ladle"
          :width="(STAGE_W + 2 * PAD_X) * dpr"
          :height="(STAGE_H + PAD) * dpr"
          :style="{
            width: `${STAGE_W + 2 * PAD_X}px`,
            height: `${STAGE_H + PAD}px`,
            top: `${-PAD}px`,
            left: `${-PAD_X}px`,
          }"
        ></canvas>
      </button>

      <p class="wax-pour-game__reward" :class="{ 'wax-pour-game__reward--live': started }">
        <template v-if="reward === 'coins'">
          Свечи на продажу · {{ amount }}
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
        </template>
        <template v-else>{{ goodsText }}</template>
      </p>
      <button v-if="done" class="game-button game-button--build game-button--wide" @click="emit('finish', score)">
        {{ reward === 'coins' ? 'Продать свечи' : 'Забрать на склад' }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
