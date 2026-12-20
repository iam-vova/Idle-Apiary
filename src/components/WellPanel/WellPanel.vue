<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { CONFIG, wellOf } from '../../game/model/config'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { wellUpgrade } from '../../view-models/upgrade-offers'
import { useLocale } from '../../composables/useLocale'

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
  /** Какая ступень доступна сейчас: в кампании автополив — с главы 6, в «Большой банке» — с отметки банки. */
  cap: number
  /** Когда откроется следующая ступень, например «в главе 6» или «на 75% банки». */
  unlock: string
}>()
defineEmits<{ upgrade: []; close: [] }>()

const { t } = useLocale()

const maxLevel = computed(() => Math.max(props.level, Math.min(props.cap, CONFIG.wellLevels.length)))
const pips = computed(() => ({
  level: props.level,
  max: maxLevel.value,
  label: t('buildings.well.stage'),
  hint: t('buildings.well.hint', { unlock: props.unlock }),
}))
const effect = computed(() => {
  if (wellOf(CONFIG, props.level)?.auto) return t('buildings.well.auto')
  const seconds = String(props.duration)
  return props.all ? t('buildings.well.durationAll', { seconds }) : t('buildings.well.duration', { seconds })
})
const nextTitle = computed(() => wellUpgrade(props.level, props.duration, props.all).title)
const nextText = computed(() => wellUpgrade(props.level, props.duration, props.all).stats.join('\n'))
const next = computed(() => (props.level < maxLevel.value ? props.price : null))
const maxed = computed(() => props.level >= CONFIG.wellLevels.length)
const lockedText = computed(() => t('buildings.well.locked', { unlock: props.unlock }))
</script>

<template>
  <div class="well-panel">
    <PanelHead
      :help="BUILDING_HELP.well"
      :title="t('buildings.well.title')"
      :sub="t('buildings.well.sub')"
      :pips="pips"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.well" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <p class="game-panel__card game-panel__card--water">{{ effect }}</p>
      <h3 v-if="!maxed" class="game-panel__label">{{ t('buildings.well.upgrades') }}</h3>
      <RowButton
        v-if="!maxed"
        :title="nextTitle"
        :text="next === null ? lockedText : nextText"
        :price="next"
        :disabled="!ready || next === null || coins < next"
        @click="$emit('upgrade')"
      >
        <i class="game-icon game-icon--drop" aria-hidden="true"></i>
      </RowButton>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
