<script setup lang="ts">
import { computed } from 'vue'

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

const status = computed(() =>
  props.festival
    ? `Собираем набор · ${props.collected}/${props.amount}`
    : props.step === 1
      ? `${props.phaseText} · ${props.collected}/${props.amount}`
      : props.phaseText,
)
</script>

<template>
  <button
    class="order-tracker"
    :class="{ 'order-tracker--pulse': pulse }"
    :aria-label="`Заказ: ${customer}. ${phaseText}`"
    @click="$emit('open')"
  >
    <i class="game-icon game-icon--board" aria-hidden="true"></i>
    <span class="order-tracker__text">
      <b>{{ customer }}</b>
      <small>{{ status }}</small>
    </span>
    <span v-if="!festival" class="order-tracker__dots" aria-hidden="true">
      <i v-for="n in 3" :key="n" :class="{ 'is-done': n < step, 'is-current': n === step }"></i>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
