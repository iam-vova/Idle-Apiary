<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import candleIcon from '../../assets/wax-casting/candle.webp'
import barIcon from '../../assets/wax-casting/bar.webp'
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
  GOOD_POUR,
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
const productIcon = computed(() => (props.product === 'bar' ? barIcon : candleIcon))
const CANDLES: readonly CastProduct[] = ['Pillar', 'CellCandle', 'Votive']
/** Что встанет на стол в конце: бруски или свечи по награде; у статуи — по свече за каждую годную форму. */
const products = computed((): CastProduct[] => {
  const n =
    amount.value <= 0
      ? 0
      : props.reward === 'coins'
        ? game.pours.filter((p) => (p.result ?? 0) >= GOOD_POUR).length
        : Math.min(6, amount.value)
  return Array.from({ length: n }, (_, i) => (props.product === 'bar' ? 'Ingot' : CANDLES[i % CANDLES.length]!))
})

// клипы: idle → pour_start → pour_loop, отпустил — pour_stop; форма готова — success или overflow; в конце finish
const canvas = ref<HTMLCanvasElement | null>(null)
let skeleton: SkeletonData | null = null
let page: HTMLImageElement | null = null
let clip: CastClip = 'idle'
let clipTime = 0
let shownIndex = 0
/** Секунд с появления текущей формы: новая форма вырастает на столе. */
let appearTime = 0
const APPEAR_SEC = 0.38
const play = (next: CastClip) => {
  clip = next
  clipTime = 0
}

// готовое изделие улетает в счётчик; счётчик прибавляет, когда оно долетело
const windowEl = ref<HTMLElement | null>(null)
const chipIcon = ref<HTMLImageElement | null>(null)
const flights = ref<{ id: number; x: number; y: number; dx: number; dy: number }[]>([])
const shownProducts = ref(0)
let flightId = 0
let flownFor = -1
/** Высота изделия над началом скелета (ед.): готовое стоит на месте формы. */
const PRODUCT_UP = 420
const FLIGHT_MS = 620
function flyProduct() {
  const win = windowEl.value?.getBoundingClientRect(),
    cv = canvas.value?.getBoundingClientRect(),
    to = chipIcon.value?.getBoundingClientRect()
  if (!win || !cv || !to) return void (shownProducts.value = products.value.length)
  // холст может быть ужат CSS (узкий экран)
  const k = cv.width / STAGE_W
  // окно прокручивается на низком экране: координаты — от начала его содержимого
  const sx = windowEl.value!.scrollLeft,
    sy = windowEl.value!.scrollTop
  const x = cv.left - win.left + sx + STAGE_X * k,
    y = cv.top - win.top + sy + (STAGE_Y - PRODUCT_UP * SCALE) * k
  const id = ++flightId
  flights.value.push({
    id,
    x,
    y,
    dx: to.left - win.left + sx + to.width / 2 - x,
    dy: to.top - win.top + sy + to.height / 2 - y,
  })
  setTimeout(() => {
    flights.value = flights.value.filter((f) => f.id !== id)
    shownProducts.value = products.value.length
  }, FLIGHT_MS)
}
// брак и финал — без полёта: счётчик просто догоняет
watch(done, (end) => end && setTimeout(() => (shownProducts.value = products.value.length), FLIGHT_MS))
function nextClip() {
  const p = pour.value
  if (done.value) return clip !== 'finish' && play('finish')
  if (game.index !== shownIndex) {
    shownIndex = game.index
    appearTime = 0
    return play('idle')
  }
  if (p.result !== null) {
    if (p.spilled) return clip !== 'overflow' && play('overflow')
    // ковш сначала возвращается, потом годное изделие встаёт на стол; брак остаётся в форме как есть
    if (clip === 'pour_start' || clip === 'pour_loop') return play('pour_stop')
    if (clip === 'idle' && p.result >= GOOD_POUR) return play('success')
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
  appearTime += dt
  const duration = skeleton.animations[clip]?.duration ?? 1
  if (clip === 'pour_start' && clipTime >= duration) [clip, clipTime] = ['pour_loop', clipTime - duration]
  else if (clip === 'pour_stop' && clipTime >= duration)
    [clip, clipTime] = [(pour.value.result ?? 0) >= GOOD_POUR && !done.value ? 'success' : 'idle', 0]
  else if (clip === 'idle' || clip === 'pour_loop') clipTime %= duration
  else clipTime = Math.min(clipTime, duration) // success, overflow, finish — замирают на последнем кадре
  if (clip === 'success' && clipTime >= duration && flownFor !== game.index) {
    flownFor = game.index
    flyProduct()
  }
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
    castPose(
      {
        form: skin,
        level: pour.value.level,
        products: products.value,
        waiting: !pour.value.started,
        appear: Math.min(1, appearTime / APPEAR_SEC),
        flown: clip === 'success' && flownFor === game.index,
      },
      clip,
      clipTime,
    ),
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
    <section ref="windowEl" class="wax-pour-game__window" role="dialog" aria-modal="true" aria-label="Отливка воска">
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
            ? amount <= 0
              ? 'Все формы мимо метки'
              : score >= WAX_PERFECT
                ? `${productName} — загляденье!`
                : score >= 0.5
                  ? `Хорошие ${productName.toLowerCase()}!`
                  : `${productName} получились`
            : verdict || (started ? mold.name : 'Зажми, чтобы лить. Отпусти у зелёной отметки')
        }}
        <small v-if="started && !verdict && !done" class="wax-pour-game__subhint">Отпусти у отметки</small>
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
          :style="{ aspectRatio: `${STAGE_W} / ${STAGE_H}` }"
        ></canvas>
      </button>

      <p
        class="wax-pour-game__reward"
        :class="{ 'wax-pour-game__reward--live': shownProducts > 0 }"
        :aria-label="`${productName}: ${shownProducts}`"
      >
        <img
          ref="chipIcon"
          :key="shownProducts"
          class="wax-pour-game__reward-icon"
          :class="{ 'wax-pour-game__reward-icon--bump': shownProducts > 0 }"
          :src="productIcon"
          alt=""
        />
        × {{ shownProducts }}
        <template v-if="reward === 'coins'">
          · {{ amount }}
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
        </template>
      </p>
      <img
        v-for="f in flights"
        :key="f.id"
        class="wax-pour-game__fly"
        :src="productIcon"
        alt=""
        :style="{ left: `${f.x}px`, top: `${f.y}px`, '--dx': `${f.dx}px`, '--dy': `${f.dy}px` }"
      />
      <button
        class="game-button game-button--build game-button--wide wax-pour-game__done"
        :class="{ 'wax-pour-game__done--hidden': !done }"
        :disabled="!done"
        :aria-hidden="!done"
        @click="emit('finish', score)"
      >
        {{ amount <= 0 ? 'Закрыть' : reward === 'coins' ? 'Продать свечи' : 'Забрать на склад' }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
