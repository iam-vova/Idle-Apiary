<script setup lang="ts">
import { computed } from 'vue'
import { CONFIG, waterDurationOf } from '../../game/model/config'
import { missingCoins } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

const props = defineProps<{
  /** Ступень колодца: 1 — построен, 2 — глубокий, 3 — автополив. */
  level: number
  /** Сколько держится полив сейчас. */
  duration: number
  /** Одна лейка поливает все цветники. */
  all: boolean
  coins: number
  /** Цена следующей ступени; null — дальше нельзя. */
  price: number | null
  ready: boolean
  /** Глава 5 началась: открыта третья ступень — автополив. */
  festival: boolean
}>()
defineEmits<{ upgrade: []; close: [] }>()

// Третья ступень — автополив — открывается в главе 5.
const maxLevel = computed(() => (props.festival ? 3 : 2))
const pips = computed(() => ({
  level: props.level,
  max: maxLevel.value,
  label: 'Ступень',
  hint: props.festival
    ? 'Желоба от колодца поливают цветники сами'
    : 'Глубокий колодец поливает все цветники одной лейкой',
}))
const effect = computed(() =>
  props.level >= 3
    ? `Автополив: цветники поливаются сами, полив держится ${props.duration} с.`
    : props.all
      ? `Полив держится ${props.duration} с, одна лейка поливает все цветники.`
      : `Полив держится ${props.duration} с.`,
)
const nextTitle = computed(() => (props.level >= 2 ? 'Автополив' : 'Глубокий колодец'))
const nextText = computed(() =>
  props.level >= 2
    ? 'Желоба от колодца: сухие цветники поливаются сами'
    : `Полив ${waterDurationOf(CONFIG, props.level + 1)} с, одна лейка на все цветники`,
)
const next = computed(() => (props.level < maxLevel.value ? props.price : null))
const doneText = computed(() =>
  props.level >= 3 ? 'Колодец улучшен полностью' : 'Колодец улучшен. Желоба для автополива — в главе 5',
)
</script>

<template>
  <div class="well-panel">
    <PanelHead title="Колодец" sub="Вода для цветников" :pips="pips" @close="$emit('close')">
      <i class="game-icon game-icon--drop" aria-hidden="true"></i>
    </PanelHead>
    <p class="game-panel__card game-panel__card--water">{{ effect }}</p>
    <h3 class="game-panel__label">Улучшения</h3>
    <RowButton
      :title="nextTitle"
      :text="next === null ? doneText : nextText"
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
