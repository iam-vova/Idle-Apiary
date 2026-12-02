<script setup lang="ts">
import { computed } from 'vue'
import { CONFIG, waterDurationOf } from '../../game/model/config'
import { missingCoins } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

const props = defineProps<{
  /** Ступень колодца: 1 — построен, 2 — глубокий. */
  level: number
  /** Сколько держится полив сейчас. */
  duration: number
  /** Одна лейка поливает все цветники. */
  all: boolean
  coins: number
  /** Цена следующей ступени; null — дальше нельзя. */
  price: number | null
  ready: boolean
}>()
defineEmits<{ upgrade: []; close: [] }>()

// Третья ступень — автополив — откроется в главе 5.
const MAX_LEVEL = 2
const pips = computed(() => ({
  level: props.level,
  max: MAX_LEVEL,
  label: 'Ступень',
  hint: 'Глубокий колодец поливает все цветники одной лейкой',
}))
const effect = computed(() =>
  props.all
    ? `Полив держится ${props.duration} с, одна лейка поливает все цветники.`
    : `Полив держится ${props.duration} с.`,
)
const nextText = computed(() => `Полив ${waterDurationOf(CONFIG, props.level + 1)} с, одна лейка на все цветники`)
const next = computed(() => (props.level < MAX_LEVEL ? props.price : null))
</script>

<template>
  <div class="well-panel">
    <PanelHead title="Колодец" sub="Вода для цветников" :pips="pips" @close="$emit('close')">
      <i class="game-icon game-icon--drop" aria-hidden="true"></i>
    </PanelHead>
    <p class="game-panel__card game-panel__card--water">{{ effect }}</p>
    <h3 class="game-panel__label">Улучшения</h3>
    <RowButton
      title="Глубокий колодец"
      :text="next === null ? 'Колодец улучшен. Желоба для автополива — в главе 5' : nextText"
      :price="next"
      :warning="missingCoins(coins, next)"
      :disabled="!ready || next === null || coins < next"
      @click="$emit('upgrade')"
    >
      <i class="game-icon game-icon--drop" aria-hidden="true"></i>
    </RowButton>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
