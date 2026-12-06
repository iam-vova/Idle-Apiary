<script setup lang="ts">
import { computed } from 'vue'
import { CONFIG } from '../../game/model/config'
import PanelHead from '../PanelHead/PanelHead.vue'

const props = defineProps<{
  kind: 'extractor' | 'shop'
}>()
defineEmits<{ close: [] }>()

const INFO = {
  extractor: {
    title: 'Медогонка',
    sub: 'Переработка мёда',
    icon: 'jar',
    lines: [
      `Нектар в ульях превращается в мёд в ${String(1 + CONFIG.extractorSpeedBonus).replace('.', ',')} раза быстрее.`,
      'Работает для всех ульев сразу, ничего нажимать не нужно.',
    ],
  },
  shop: {
    title: 'Лавка',
    sub: 'Продажа без хлопот',
    icon: 'box',
    lines: [
      'Сама забирает готовый мёд из ульев: сначала в принятый заказ, остальное продаёт по обычной цене.',
      'Заказы с доски покупатели забирают у лавки.',
    ],
  },
} as const
const info = computed(() => INFO[props.kind])
</script>

<template>
  <div class="workshop-panel">
    <PanelHead :title="info.title" :sub="info.sub" @close="$emit('close')">
      <i class="game-icon" :class="`game-icon--${info.icon}`" aria-hidden="true"></i>
    </PanelHead>
    <p v-for="line in info.lines" :key="line" class="game-panel__text">{{ line }}</p>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
