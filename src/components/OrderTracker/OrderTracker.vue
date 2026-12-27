<script setup lang="ts">
import { computed } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { customerName } from '../../view-models/orders'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

const props = defineProps<{
  customer: string
  phaseText: string
  /** Этап из трёх: сбор, упаковка, передача. */
  step: number
  collected: number
  amount: number
  /** Мёд долетел до заказа — плашка вздрагивает. */
  pulse?: boolean
  /** Праздничный набор: только сбор, без упаковки и передачи — этапов не показываем. */
  festival?: boolean
}>()
defineEmits<{ open: [] }>()
const { t } = useLocale()
const name = computed(() => customerName(props.customer))

const status = computed(() =>
  props.festival
    ? t('orders.tracker.festival', { collected: String(props.collected), amount: String(props.amount) })
    : props.step === 1
      ? `${props.phaseText} · ${props.collected}/${props.amount}`
      : props.phaseText,
)
</script>

<template>
  <button
    class="order-tracker"
    :class="{ 'order-tracker--pulse': pulse }"
    :aria-label="t('orders.tracker.label', { customer: name, phase: phaseText })"
    @click="$emit('open')"
  >
    <GameIcon name="board" />
    <!-- в строке — только этап: он и нужен игроку; покупатель — в подсказке и в панели доски -->
    <span class="order-tracker__text" :title="name">{{ status }}</span>
    <span v-if="!festival" class="order-tracker__dots" aria-hidden="true">
      <i v-for="n in 3" :key="n" :class="{ 'is-done': n < step, 'is-current': n === step }"></i>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
