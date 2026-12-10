<script setup lang="ts">
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { CONFIG, wellOf } from '../../game/model/config'
import { missingCoins } from '../../view-models/blender-farm'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { wellUpgrade } from '../../view-models/upgrade-offers'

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
const effect = computed(() => {
  if (wellOf(CONFIG, props.level)?.auto) return 'Автополив включён: цветники поливаются сами.'
  return props.all
    ? `Полив действует ${props.duration} с. Одна лейка поливает все цветники.`
    : `Полив действует ${props.duration} с.`
})
const nextTitle = computed(() => wellUpgrade(props.level, props.duration, props.all).title)
const nextText = computed(() => wellUpgrade(props.level, props.duration, props.all).stats.join('\n'))
const next = computed(() => (props.level < maxLevel.value ? props.price : null))
const doneText = computed(() =>
  props.level >= CONFIG.wellLevels.length ? 'Колодец улучшен полностью' : 'Автополив откроется в главе 5',
)
</script>

<template>
  <div class="well-panel">
    <PanelHead title="Колодец" sub="Вода для цветников" :pips="pips" @close="$emit('close')">
      <img :src="BUILDING_ICONS.well" alt="" />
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
