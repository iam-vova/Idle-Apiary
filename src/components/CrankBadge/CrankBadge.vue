<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'

/** Значок над медогонкой: можно покрутить ручку самому (мини-игра). Без штрафа, если не нажимать. */
defineProps<{ point: { x: number; y: number } }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button
    class="crank-badge"
    :style="{ left: `${point.x}px`, top: `${point.y}px` }"
    aria-label="Покрутить медогонку"
    title="Покрутить медогонку самому: переработка ×2"
    @click="$emit('open')"
  >
    <img class="crank-badge__machine" :src="BUILDING_ICONS.extractor" alt="" draggable="false" />
    <svg class="crank-badge__wheel" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="28" />
      <line x1="50" y1="50" x2="50" y2="16" />
      <circle class="crank-badge__knob" cx="50" cy="16" r="10" />
    </svg>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
