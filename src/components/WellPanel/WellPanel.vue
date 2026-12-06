<script setup lang="ts">
import { computed } from 'vue'
import { CONFIG, wellOf } from '../../game/model/config'
import { missingCoins } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

const props = defineProps<{
  /** Ступень колодца: 1–4 — временный полив, 5 — автополив. */
  level: number
  /** Сколько держится полив сейчас. */
  duration: number
  /** Одна лейка поливает все цветники. */
  all: boolean
  coins: number
  /** Цена следующей ступени; null — дальше нельзя. */
  price: number | null
  ready: boolean
  /** Глава 5 началась: открыта пятая ступень — автополив. */
  festival: boolean
}>()
defineEmits<{ upgrade: []; close: [] }>()

// Автополив — последняя ступень — открывается в главе 5.
const maxLevel = computed(() => Math.max(props.level, CONFIG.wellLevels.length - Number(!props.festival)))
const pips = computed(() => ({
  level: props.level,
  max: maxLevel.value,
  label: 'Ступень',
  hint: 'Полив держится дольше с каждым улучшением; автополив откроется в главе 5',
}))
const durationText = (seconds: number) =>
  seconds >= 60
    ? `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(seconds / 60)} мин.`
    : `${seconds} с.`
const effect = computed(() => {
  if (wellOf(CONFIG, props.level)?.auto) return 'Автополив включён: цветники поливаются сами.'
  return props.all
    ? `Полив держится ${durationText(props.duration)} Одна лейка поливает все цветники.`
    : `Полив держится ${durationText(props.duration)}`
})
const nextWell = computed(() => CONFIG.wellLevels[props.level])
const nextTitle = computed(() =>
  nextWell.value?.auto ? 'Автополив' : props.level === 1 ? 'Глубокий колодец' : 'Продлить полив',
)
const nextText = computed(() => {
  const next = nextWell.value
  if (!next) return 'Колодец улучшен полностью'
  if (next.auto) return 'Желоба от колодца: сухие цветники поливаются сами'
  return next.all
    ? `Полив ${durationText(next.duration)}, одна лейка на все цветники`
    : `Полив ${durationText(next.duration)}`
})
const next = computed(() => (props.level < maxLevel.value ? props.price : null))
const doneText = computed(() =>
  props.level >= CONFIG.wellLevels.length ? 'Колодец улучшен полностью' : 'Автополив откроется в главе 5',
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
