<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import candleIcon from '../../assets/wax-casting/candle.webp'
import barIcon from '../../assets/wax-casting/bar.webp'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'
import { useLocale } from '../../composables/useLocale'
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
  WAX_ITEM,
  WAX_PERFECT,
  createWaxPour,
  currentPour,
  stepWaxPour,
  waxCoins,
  waxItems,
  waxStatueBars,
  type WaxItem,
  waxDone,
  waxScore,
  waxStarted,
  type WaxMold,
} from '../../services/wax-pour-game'

/**
 * Окно мини-игры «Отливка воска»: верстак с формой и ковшом — зажми, и льётся расплавленный воск; отпусти у зелёной
 * отметки. В конце готовые изделия встают на стол.
 * Три формы подряд (круглая, брусок, сота). Награда — чем точнее, тем больше: в «Восковом шедевре» — бруски к статуе
 * (bars, из любой формы), в кампании — изделия на склад воскоплавки для заказов (goods).
 * finish — со средней точностью (0…1); закрыть до первого нажатия — без награды, значок остаётся.
 */
const props = defineProps<{
  reward: 'coins' | 'goods' | 'bars'
  /** Доход пасеки в минуту: от него цена свечей. */
  incomePerMin: number
}>()
const emit = defineEmits<{ finish: [score: number, items: Record<WaxItem, number>]; close: [] }>()
const { t } = useLocale()

const game = reactive(createWaxPour())
const hold = ref(false)
const done = computed(() => waxDone(game))
const started = computed(() => waxStarted(game))
const pour = computed(() => currentPour(game))
const score = computed(() => waxScore(game))
/** Изделия за уже готовые формы: свечи и бруски. */
const items = computed(() => waxItems(game))
const itemsTotal = computed(() => items.value.candle + items.value.bar)
/** Награда — растёт на глазах: монеты за проданные изделия или их число на склад. */
const amount = computed(() =>
  itemsTotal.value <= 0
    ? 0
    : props.reward === 'coins'
      ? waxCoins(score.value, props.incomePerMin)
      : props.reward === 'bars'
        ? waxStatueBars(game)
        : itemsTotal.value,
)
/** У статуи из любой формы выходят бруски: в плашке один счётчик брусков. */
const BARS = props.reward === 'bars'
/** Что отдать за игру: у статуи — бруски одним числом, иначе свечи и бруски по формам. */
const prize = () => (BARS ? { candle: 0, bar: amount.value } : items.value)
const chipItems = BARS ? (['bar'] as const) : (['candle', 'bar'] as const)

// --- диорама (Spine): верстак, форма по скину, ковш со струёй; после трёх форм — набор изделий на столе ---
/** Названия форм — в словаре misc.waxPour.molds по ключу формы. */
const FORMS: Record<WaxMold, { skin: CastForm }> = {
  round: { skin: 'Round' },
  bar: { skin: 'Bar' },
  hex: { skin: 'Hex' },
}
const mold = computed(() => FORMS[pour.value.mold])
const moldName = computed(() => t(`misc.waxPour.molds.${pour.value.mold}`))
/** Сцена 340×322: диорама в масштабе 0,255, начало скелета (центр площадки) — в (STAGE_X, STAGE_Y). */
const STAGE_W = 340
const STAGE_H = 322
const SCALE = 0.255
const STAGE_X = 166
const STAGE_Y = 254
const dpr = window.devicePixelRatio || 1
const ICONS: Record<WaxItem, string> = { candle: candleIcon, bar: barIcon }
/** Что даёт каждая форма на столе в конце (второе — за точную отливку). */
const MADE: Record<WaxMold, [CastProduct, CastProduct]> = {
  round: ['Pillar', 'Votive'],
  hex: ['CellCandle', 'CellCandle'],
  bar: ['Ingot', 'Ingot'],
}
/** Набор на столе: изделия годных форм (не больше шести). */
const products = computed((): CastProduct[] =>
  BARS
    ? Array.from({ length: waxStatueBars(game) }, () => 'Ingot' as const)
    : game.pours
        .filter((p) => (p.result ?? 0) >= GOOD_POUR)
        .flatMap((p) => MADE[p.mold].slice(0, p.result! >= WAX_PERFECT ? 2 : 1))
        .slice(0, 6),
)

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
const chipIcons = reactive<Partial<Record<WaxItem, HTMLImageElement | null>>>({})
const flights = ref<{ id: number; x: number; y: number; dx: number; dy: number; icon: string }[]>([])
const shown = reactive<Record<WaxItem, number>>({ candle: 0, bar: 0 })
const catchUp = () => Object.assign(shown, BARS ? { candle: 0, bar: amount.value } : items.value)
let flightId = 0
let flownFor = -1
/** Высота изделия над началом скелета (ед.): готовое стоит на месте формы. */
const PRODUCT_UP = 420
const FLIGHT_MS = 620
function flyProduct(item: WaxItem) {
  const win = windowEl.value?.getBoundingClientRect(),
    cv = canvas.value?.getBoundingClientRect(),
    to = chipIcons[item]?.getBoundingClientRect()
  if (!win || !cv || !to) return catchUp()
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
    icon: ICONS[item],
  })
  setTimeout(() => {
    flights.value = flights.value.filter((f) => f.id !== id)
    catchUp()
  }, FLIGHT_MS)
}
// финал — без полёта: счётчик просто догоняет
watch(done, (end) => end && setTimeout(catchUp, FLIGHT_MS))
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
    flyProduct(BARS ? 'bar' : WAX_ITEM[pour.value.mold])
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
        // у статуи из любой формы выходит брусок: свечу из круглой формы и соты не показываем — сразу летит брусок
        flown: clip === 'success' && (flownFor === game.index || (BARS && pour.value.mold !== 'bar')),
      },
      clip,
      clipTime,
    ),
  )
}
const verdict = computed(() => {
  const p = pour.value
  if (p.result === null) return ''
  if (p.spilled) return t('misc.waxPour.verdict.spilled')
  if (p.result >= 0.95) return t('misc.waxPour.verdict.perfect')
  if (p.result >= 0.6) return p.level < p.lo ? t('misc.waxPour.verdict.bitLow') : t('misc.waxPour.verdict.bitHigh')
  return p.level < p.lo ? t('misc.waxPour.verdict.low') : t('misc.waxPour.verdict.high')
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
  // Escape — как крестик: набранный результат засчитывается
  if (e.key === 'Escape' && e.type === 'keydown' && !e.repeat) return close()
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
  if (started.value) emit('finish', score.value, prize())
  else emit('close')
}
</script>

<template>
  <div class="wax-pour-game" @click.self="close">
    <section
      ref="windowEl"
      class="wax-pour-game__window"
      role="dialog"
      aria-modal="true"
      :aria-label="t('misc.waxPour.title')"
    >
      <header class="wax-pour-game__head">
        <h2 class="game-panel__title">{{ t('misc.waxPour.title') }}</h2>
        <button class="game-button game-button--close" :aria-label="t('common.close')" @click="close">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>

      <div class="wax-pour-game__steps" :aria-label="t('misc.waxPour.steps')">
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
              ? t('misc.waxPour.result.none')
              : score >= WAX_PERFECT
                ? t('misc.waxPour.result.perfect')
                : score >= 0.5
                  ? t('misc.waxPour.result.good')
                  : t('misc.waxPour.result.done')
            : verdict || (started ? moldName : t('misc.waxPour.intro'))
        }}
        <small v-if="started && !verdict && !done" class="wax-pour-game__subhint">
          {{ t('misc.waxPour.subhint') }}
        </small>
      </p>

      <button
        class="wax-pour-game__stage"
        :class="{ 'wax-pour-game__stage--done': done }"
        :disabled="done"
        :aria-label="t('misc.waxPour.pour')"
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
        :class="{ 'wax-pour-game__reward--live': shown.candle + shown.bar > 0 }"
        :aria-label="t('misc.waxPour.rewardLabel', { candle: shown.candle, bar: shown.bar })"
      >
        <span v-for="item in chipItems" :key="item" class="wax-pour-game__reward-item">
          <img
            :ref="(el) => (chipIcons[item] = el as HTMLImageElement | null)"
            :key="`${item}${shown[item]}`"
            class="wax-pour-game__reward-icon"
            :class="{ 'wax-pour-game__reward-icon--bump': shown[item] > 0 }"
            :src="ICONS[item]"
            alt=""
          />
          × {{ shown[item] }}
        </span>
        <template v-if="reward === 'coins'">
          ·
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          {{ amount }}
        </template>
      </p>
      <img
        v-for="f in flights"
        :key="f.id"
        class="wax-pour-game__fly"
        :src="f.icon"
        alt=""
        :style="{ left: `${f.x}px`, top: `${f.y}px`, '--dx': `${f.dx}px`, '--dy': `${f.dy}px` }"
      />
      <button
        v-if="done"
        class="game-button game-button--build game-button--wide wax-pour-game__done"
        @click="emit('finish', score, prize())"
      >
        {{
          amount <= 0
            ? t('common.close')
            : reward === 'coins'
              ? t('misc.waxPour.sell')
              : reward === 'bars'
                ? t('misc.waxPour.toStatue')
                : t('misc.waxPour.store')
        }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
