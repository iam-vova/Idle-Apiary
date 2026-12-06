<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

export interface FinaleStats {
  /** Игровое время, секунды. */
  seconds: number
  honey: number
  honeyByVariety: { name: string; amount: number }[]
  orders: number
  coins: number
  bees: number
  hives: number
  beds: number
}
const props = defineProps<{ stats: FinaleStats }>()
defineEmits<{ close: [] }>()

const time = computed(() => {
  const m = Math.floor(props.stats.seconds / 60),
    h = Math.floor(m / 60)
  return h ? `${h} ч ${m % 60} мин` : `${m} мин`
})
const lines = computed(() => [
  { label: 'В хозяйстве', value: time.value },
  { label: 'Мёда собрано', value: props.stats.honey },
  ...props.stats.honeyByVariety.map((v) => ({ label: v.name, value: v.amount })),
  { label: 'Заказов выполнено', value: props.stats.orders },
  { label: 'Монет заработано', value: props.stats.coins },
  { label: 'Ульев и пчёл', value: `${props.stats.hives} · ${props.stats.bees}` },
  { label: 'Цветников', value: props.stats.beds },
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
      <i class="game-icon game-icon--star festival-finale__star" aria-hidden="true"></i>
      <h2 id="festival-finale-title" class="festival-finale__title">Медовый фестиваль!</h2>
      <template v-if="page === 'stats'">
        <p class="festival-finale__lead">
          Гости со всей долины пробуют ваш мёд. Пустая поляна стала настоящей пасекой.
        </p>
        <dl class="festival-finale__stats">
          <div v-for="line in lines" :key="line.label" class="festival-finale__line">
            <dt>{{ line.label }}</dt>
            <dd>{{ line.value }}</dd>
          </div>
        </dl>
        <button class="game-button game-button--build game-button--wide" @click="page = 'credits'">Дальше</button>
      </template>
      <template v-else>
        <div class="festival-finale__credits">
          <p>Пасека</p>
          <p>Уютная игра о пчёлах, цветах и мёде</p>
          <p>Спасибо, что играли!</p>
        </div>
        <button class="game-button game-button--build game-button--wide" @click="$emit('close')">
          Вернуться на пасеку
        </button>
        <p class="festival-finale__note">Хозяйство остаётся с вами: пчёлы продолжат работу, заказы — приходить.</p>
      </template>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
