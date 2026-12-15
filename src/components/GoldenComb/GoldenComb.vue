<script setup lang="ts">
/** Золотая сота у улья: неподвижно блестит, пока её не соберут (или сама гаснет). Штрафа за пропуск нет. */
defineProps<{ point: { x: number; y: number } }>()
defineEmits<{ collect: [] }>()
</script>

<template>
  <button
    class="golden-comb"
    :style="{ left: `${point.x}px`, top: `${point.y}px` }"
    aria-label="Собрать золотую соту"
    title="Золотая сота: мёд варится вдвое быстрее"
    @click="$emit('collect')"
  >
    <span class="golden-comb__cell"></span>
    <span class="golden-comb__shine" aria-hidden="true"></span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
