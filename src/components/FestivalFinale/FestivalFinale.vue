<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { formatNumber, type MessageKey } from '../../i18n'
import festivalIcon from '../../assets/building-icons/festival.webp'
import garland from '../../assets/festival/garland.webp'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'
import { useFocusTrap } from '../../composables/useFocusTrap'

export interface FinaleStats {
  /** Игровое время, секунды. */
  seconds: number
  honey: number
  honeyByVariety: { variety?: string; name: string; amount: number }[]
  orders: number
  coins: number
  bees: number
  hives: number
  beds: number
}
const props = defineProps<{
  stats: FinaleStats
  /** Первое окончание фестиваля: кубок появляется, конфетти. Повторное открытие — спокойный экран. */
  first?: boolean
  /** Все истории пройдены: «К историям» вместо «Новые истории». */
  allDone?: boolean
}>()
defineEmits<{ close: []; stories: [] }>()
const { t } = useLocale()

/** Время прохождения — «1 ч 22 м»: с единицами, двоеточие читалось как минуты и секунды. */
const time = computed(() => {
  const m = Math.floor(props.stats.seconds / 60)
  return t('misc.festival.duration', { h: Math.floor(m / 60), m: m % 60 })
})
const n = (v: number) => formatNumber(v)
/** Три главных итога — крупно. */
const highlights = computed(() => [
  { icon: 'clock', label: t('misc.festival.stats.time'), value: time.value },
  { icon: 'jar', label: t('misc.festival.stats.honey'), value: n(props.stats.honey) },
  { icon: 'coin', label: t('misc.festival.stats.coins'), value: n(props.stats.coins) },
])
/** Сорта — одной строкой банок; название сорта — подсказка (имя на текущем языке). */
const varieties = computed(() =>
  props.stats.honeyByVariety.map((v) => ({
    icon: v.variety ? `honey-${v.variety}` : 'jar',
    name: v.variety ? t(`hive.varieties.${v.variety}.honey` as MessageKey) : v.name,
    value: n(v.amount),
  })),
)
const lines = computed(() => [
  { label: t('misc.festival.stats.orders'), value: n(props.stats.orders) },
  { label: t('misc.festival.stats.hives'), value: n(props.stats.hives) },
  { label: t('misc.festival.stats.bees'), value: n(props.stats.bees) },
  { label: t('misc.festival.stats.beds'), value: n(props.stats.beds) },
])
// Конфетти — разные цвета, задержки и места; только картинка.
const COLORS = ['#ffd45e', '#f2a62b', '#e86a8f', '#9b7fd6', '#7cc46b', '#fff1cf']
const confetti = Array.from({ length: 48 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  delay: `${((i * 0.29) % 3).toFixed(2)}s`,
  duration: `${(3.2 + ((i * 0.53) % 2.4)).toFixed(2)}s`,
  color: COLORS[i % COLORS.length],
  tilt: `${(i * 47) % 360}deg`,
}))
const dialog = ref<HTMLElement>()
/**
 * Итоги чуть не влезают (крупный шрифт, перенос подписи) — прячем завершающую фразу, а не показываем полосу прокрутки
 * ради пары пикселей. Сильно не влезают — прокрутка остаётся.
 */
const body = ref<HTMLElement>()
const tight = ref(false)
/** Перелив на пару пикселей — округление при масштабе страницы: полосу прокрутки ради него не показываем. */
const flush = ref(false)
const overflow = () => (body.value ? body.value.scrollHeight - body.value.clientHeight : 0)
const overflows = () => {
  const extra = overflow()
  flush.value = extra > 0 && extra <= 4
  return extra > 4
}
/** Окно изменилось — заново с фразой, и прячем её, если не влезает. */
async function fit() {
  tight.value = false
  await nextTick()
  tight.value = overflows()
}
// шрифт и картинки догружаются после показа, заголовок может уйти на вторую строку — проверяем каждый раз, как
// меняется место под итоги (только в сторону «спрятать», иначе фраза мигала бы туда-обратно)
let watcher: ResizeObserver | null = null
onMounted(() => {
  dialog.value?.focus()
  void fit()
  addEventListener('resize', fit)
  watcher = new ResizeObserver(() => {
    if (!tight.value && overflows()) tight.value = true
  })
  if (body.value) {
    watcher.observe(body.value)
    for (const child of body.value.children) watcher.observe(child)
  }
  void document.fonts?.ready.then(fit)
})
onBeforeUnmount(() => {
  removeEventListener('resize', fit)
  watcher?.disconnect()
})
// окно держит фокус клавиатуры: Tab и Enter не достают до карты за ним
const dialogEl = ref<HTMLElement>()
useFocusTrap(dialogEl)
</script>

<template>
  <div
    ref="dialogEl"
    class="festival-finale"
    :class="{ 'festival-finale--first': first }"
    role="dialog"
    aria-modal="true"
    aria-labelledby="festival-finale-title"
  >
    <div v-if="first" class="festival-finale__confetti" aria-hidden="true">
      <i
        v-for="(c, i) in confetti"
        :key="i"
        :style="{
          left: c.left,
          animationDelay: c.delay,
          animationDuration: c.duration,
          background: c.color,
          rotate: c.tilt,
        }"
      ></i>
    </div>
    <section ref="dialog" class="festival-finale__card" tabindex="-1">
      <header class="festival-finale__head">
        <!-- праздник: гирлянда, площадка фестиваля и кубок -->
        <div class="festival-finale__hero" aria-hidden="true">
          <img class="festival-finale__garland" :src="garland" alt="" />
          <img class="festival-finale__stage" :src="festivalIcon" alt="" />
          <GameIcon name="trophy" class="festival-finale__cup" />
        </div>
        <h2 id="festival-finale-title" class="festival-finale__title">{{ t('misc.festival.finaleTitle') }}</h2>
        <p class="festival-finale__done">{{ t('misc.festival.creditsDone') }}</p>
      </header>
      <!-- итоги прокручиваются сами, если окну не хватает высоты; кнопки ниже всегда видны -->
      <div
        ref="body"
        class="festival-finale__body"
        :class="{ 'festival-finale__body--tight': tight, 'festival-finale__body--flush': flush }"
      >
        <dl class="festival-finale__highlights">
          <div v-for="h in highlights" :key="h.label">
            <GameIcon :name="h.icon" />
            <dd>{{ h.value }}</dd>
            <dt>{{ h.label }}</dt>
          </div>
        </dl>
        <!-- сорта — «из них» под плиткой мёда: язычок указывает на неё -->
        <ul class="festival-finale__varieties">
          <li v-for="v in varieties" :key="v.icon" :title="v.name">
            <GameIcon :name="v.icon" />
            <span class="festival-finale__sr">{{ v.name }}</span>
            {{ v.value }}
          </li>
        </ul>
        <dl class="festival-finale__stats">
          <div v-for="line in lines" :key="line.label" class="festival-finale__line">
            <dt>{{ line.label }}</dt>
            <dd>{{ line.value }}</dd>
          </div>
        </dl>
        <p class="festival-finale__lead">{{ t('misc.festival.finaleMore') }}</p>
      </div>
      <footer class="festival-finale__actions">
        <!-- впереди ещё две истории: главное действие — к ним, остаться на пасеке — второстепенное -->
        <GameButton build wide @click="$emit('stories')">
          {{ allDone ? t('orders.jarFinale.toStories') : t('misc.festival.otherStories') }}
        </GameButton>
        <GameButton plain wide @click="$emit('close')">
          {{ t('misc.festival.back') }}
        </GameButton>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
