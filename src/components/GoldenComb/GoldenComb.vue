<script setup lang="ts">
import combUrl from '../../assets/map-events/golden-comb.webp'

/**
 * Золотая сота у улья: покачивается и пульсирует, по ней пробегает блик, вокруг вспыхивают искры —
 * редкий бонус, а не обычный ресурс. Гаснет сама, штрафа за пропуск нет.
 * Вспышку при поимке играет <Transition name="golden-comb--take"> снаружи.
 */
defineProps<{ point: { x: number; y: number } }>()
defineEmits<{ collect: [] }>()
</script>

<template>
  <button
    class="golden-comb"
    :style="{ left: `${point.x}px`, top: `${point.y}px`, '--golden-comb': `url(${combUrl})` }"
    aria-label="Собрать золотую соту"
    title="Золотая сота: мёд варится вдвое быстрее"
    @click="$emit('collect')"
  >
    <span class="golden-comb__body">
      <img class="golden-comb__image" :src="combUrl" alt="" draggable="false" />
      <span class="golden-comb__glare" aria-hidden="true"></span>
    </span>
    <span v-for="i in 4" :key="i" :class="['golden-comb__spark', `golden-comb__spark--${i}`]" aria-hidden="true"></span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
