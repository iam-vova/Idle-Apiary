<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { formatNumber, type MessageKey } from '../../i18n'
import festivalIcon from '../../assets/building-icons/festival.webp'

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
const props = defineProps<{ stats: FinaleStats }>()
defineEmits<{ close: []; stories: [] }>()
const { t } = useLocale()

const time = computed(() => {
  const m = Math.floor(props.stats.seconds / 60),
    h = Math.floor(m / 60)
  return h ? t('misc.festival.hoursMinutes', { h, m: m % 60 }) : t('misc.festival.minutes', { m })
})
const n = (v: number) => formatNumber(v)
/** Три главных итога — крупно. */
const highlights = computed(() => [
  { icon: 'star', label: t('misc.festival.stats.time'), value: time.value },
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
// Флажки гирлянды над окном
const FLAGS = ['#e86a8f', '#ffd45e', '#7cc46b', '#9b7fd6', '#f2a62b']
// Конфетти — разные цвета, задержки и места; только картинка.
const COLORS = ['#ffd45e', '#f2a62b', '#e86a8f', '#9b7fd6', '#7cc46b', '#fff1cf']
const confetti = Array.from({ length: 48 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  delay: `${((i * 0.29) % 3).toFixed(2)}s`,
  duration: `${(3.2 + ((i * 0.53) % 2.4)).toFixed(2)}s`,
  color: COLORS[i % COLORS.length],
  tilt: `${(i * 47) % 360}deg`,
}))
const page = ref<'stats' | 'credits'>('stats')
const dialog = ref<HTMLElement>()
onMounted(() => dialog.value?.focus())
</script>

<template>
  <div class="festival-finale" role="dialog" aria-modal="true" aria-labelledby="festival-finale-title">
    <div class="festival-finale__confetti" aria-hidden="true">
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
      <!-- праздник: гирлянда, площадка фестиваля и кубок -->
      <div class="festival-finale__hero" aria-hidden="true">
        <span class="festival-finale__garland">
          <i v-for="k in 11" :key="k" :style="{ background: FLAGS[k % FLAGS.length] }"></i>
        </span>
        <img class="festival-finale__stage" :src="festivalIcon" alt="" />
        <i class="game-icon game-icon--trophy festival-finale__cup"></i>
      </div>
      <h2 id="festival-finale-title" class="festival-finale__title">{{ t('misc.festival.finaleTitle') }}</h2>
      <template v-if="page === 'stats'">
        <p class="festival-finale__lead">
          {{ t('misc.festival.finaleLead') }}
        </p>
        <dl class="festival-finale__highlights">
          <div v-for="h in highlights" :key="h.label">
            <i class="game-icon" :class="`game-icon--${h.icon}`" aria-hidden="true"></i>
            <dd>{{ h.value }}</dd>
            <dt>{{ h.label }}</dt>
          </div>
        </dl>
        <ul class="festival-finale__varieties">
          <li v-for="v in varieties" :key="v.icon" :title="v.name">
            <i class="game-icon" :class="`game-icon--${v.icon}`" aria-hidden="true"></i>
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
        <button class="game-button game-button--build game-button--wide" @click="page = 'credits'">
          {{ t('misc.festival.next') }}
        </button>
      </template>
      <template v-else>
        <div class="festival-finale__credits">
          <p>{{ t('misc.festival.creditsDone') }}</p>
          <p>{{ t('misc.festival.creditsThanks') }}</p>
        </div>
        <button class="game-button game-button--build game-button--wide" @click="$emit('close')">
          {{ t('misc.festival.back') }}
        </button>
        <p class="festival-finale__note">{{ t('misc.festival.afterNote') }}</p>
        <!-- в сборке меню историй открывается только из настроек — после кампании говорим о банке и статуе -->
        <button class="game-button game-button--wide" @click="$emit('stories')">
          {{ t('misc.festival.otherStories') }}
        </button>
      </template>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
