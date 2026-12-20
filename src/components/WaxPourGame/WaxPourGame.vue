<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'
import {
  castPose,
  loadWaxCasting,
  waxCastingPage,
  type CastClip,
  type CastForm,
  type CastProduct,
} from '../../rendering/spine/wax-casting'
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
 * Окно мини-игры «Отливка воска»: верстак с формой и ковшом — зажми, и льётся расплавленный воск; отпусти у зелёной
 * отметки. В конце готовые изделия встают на стол.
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

// --- диорама (Spine): верстак, форма по скину, ковш со струёй; после трёх форм — набор изделий на столе ---
const FORMS: Record<WaxMold, { skin: CastForm; name: string }> = {
  round: { skin: 'Round', name: 'Круглая форма' },
  bar: { skin: 'Bar', name: 'Форма-брусок' },
  hex: { skin: 'Hex', name: 'Форма-сота' },
}
const mold = computed(() => FORMS[pour.value.mold])
/** Сцена 340×322: диорама в масштабе 0,255, начало скелета (центр площадки) — в (STAGE_X, STAGE_Y). */
const STAGE_W = 340
const STAGE_H = 322
const SCALE = 0.255
const STAGE_X = 166
const STAGE_Y = 254
const dpr = window.devicePixelRatio || 1
const CANDLES: readonly CastProduct[] = ['Pillar', 'CellCandle', 'Votive']
/** Что встанет на стол в конце: бруски или свечи, столько, сколько награда (монеты — 2…6 свечей по точности). */
const products = computed((): CastProduct[] => {
  const n =
    props.reward === 'coins' ? 2 + Math.round(4 * Math.min(1, score.value / WAX_PERFECT)) : Math.min(6, amount.value)
  return Array.from({ length: n }, (_, i) => (props.product === 'bar' ? 'Ingot' : CANDLES[i % CANDLES.length]!))
})

// клипы: idle → pour_start → pour_loop, отпустил — pour_stop; форма готова — success или overflow; в конце finish
const canvas = ref<HTMLCanvasElement | null>(null)
let skeleton: SkeletonData | null = null
let page: HTMLImageElement | null = null
let clip: CastClip = 'idle'
let clipTime = 0
let shownIndex = 0
const play = (next: CastClip) => {
  clip = next
  clipTime = 0
}
function nextClip() {
  const p = pour.value
  if (done.value) return clip !== 'finish' && play('finish')
  if (game.index !== shownIndex) {
    shownIndex = game.index
    return play('idle')
  }
  if (p.result !== null) {
    if (p.spilled) return clip !== 'overflow' && play('overflow')
    // ковш сначала возвращается, потом изделие встаёт на стол
    if (clip === 'pour_start' || clip === 'pour_loop') return play('pour_stop')
    if (clip === 'idle') return play('success')
    return
  }
  const on = hold.value
  if (on && (clip === 'idle' || clip === 'pour_stop')) play('pour_start')
  else if (!on && clip === 'pour_start' && clipTime < 0.09)
    play('idle') // короткое касание — струя не успела
  else if (!on && (clip === 'pour_start' || clip === 'pour_loop')) play('pour_stop')
}
function draw(dt: number) {
  const ctx = canvas.value?.getContext('2d')
  if (!ctx || !skeleton || !page) return
  nextClip()
  clipTime += dt
  const duration = skeleton.animations[clip]?.duration ?? 1
  if (clip === 'pour_start' && clipTime >= duration) [clip, clipTime] = ['pour_loop', clipTime - duration]
  else if (clip === 'pour_stop' && clipTime >= duration)
    [clip, clipTime] = [pour.value.result !== null && !done.value ? 'success' : 'idle', 0]
  else if (clip === 'idle' || clip === 'pour_loop') clipTime %= duration
  else clipTime = Math.min(clipTime, duration) // success, overflow, finish — замирают на последнем кадре
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, STAGE_W, STAGE_H)
  const skin = mold.value.skin
  drawSkeleton(
    ctx,
    skeleton,
    page,
    clip,
    clipTime,
    { x: STAGE_X, y: STAGE_Y, scale: SCALE },
    new Set(),
    skin,
    castPose({ form: skin, level: pour.value.level, products: products.value }, clip, clipTime),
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
  draw(dt)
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
  img.src = waxCastingPage
  ;[skeleton] = await Promise.all([loadWaxCasting(), img.decode()])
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

      <button
        class="wax-pour-game__stage"
        :class="{ 'wax-pour-game__stage--done': done }"
        :disabled="done"
        aria-label="Лить воск"
        @pointerdown.prevent="press(true)"
        @pointerup="press(false)"
        @pointerleave="press(false)"
        @pointercancel="press(false)"
        @contextmenu.prevent
      >
        <canvas
          ref="canvas"
          class="wax-pour-game__scene"
          :width="STAGE_W * dpr"
          :height="STAGE_H * dpr"
          :style="{ width: `${STAGE_W}px`, height: `${STAGE_H}px` }"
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
