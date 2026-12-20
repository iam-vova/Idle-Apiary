<script setup lang="ts">
/**
 * Значок мини-игры над постройкой (медогонка, воскоплавка): покачивается, приглашая сыграть. Без штрафа, если не нажимать.
 * wheel — крутящаяся ручка в углу (медогонка).
 */
defineProps<{ point: { x: number; y: number }; icon: string; label: string; wheel?: boolean }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button
    class="mini-game-badge"
    :style="{ left: `${point.x}px`, top: `${point.y}px` }"
    :aria-label="label"
    :title="label"
    @click="$emit('open')"
  >
    <img class="mini-game-badge__icon" :src="icon" alt="" draggable="false" />
    <svg v-if="wheel" class="mini-game-badge__wheel" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="28" />
      <line x1="50" y1="50" x2="50" y2="16" />
      <circle class="mini-game-badge__knob" cx="50" cy="16" r="10" />
    </svg>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
