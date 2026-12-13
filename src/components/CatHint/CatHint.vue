<script setup lang="ts">
import { computed } from 'vue'

/**
 * Подсказка к пролетающему котику-пчёлке: пузырь «Поймай кота!» с подарком впереди по курсу и пульсирующий круг
 * с лапкой и рукой под ним. Клики проходят насквозь — ловит сама карта.
 */
const props = defineProps<{ point: { x: number; y: number; width: number; height: number; right: boolean } }>()
const bubble = computed(() => ({
  left: `${props.point.x + (props.point.right ? 1 : -1) * props.point.width * 0.55}px`,
  top: `${props.point.y - props.point.height * 0.45}px`,
}))
const ring = computed(() => ({
  left: `${props.point.x}px`,
  top: `${props.point.y + props.point.height * 0.65}px`,
}))
</script>

<template>
  <div class="cat-hint" aria-hidden="true">
    <div class="cat-hint__bubble" :class="{ 'cat-hint__bubble--left': !point.right }" :style="bubble">
      <svg class="cat-hint__gift" viewBox="0 0 32 32">
        <rect x="4" y="13" width="24" height="16" rx="2" fill="#f6b93b" stroke="#7a4a1a" stroke-width="2" />
        <rect x="2" y="9" width="28" height="6" rx="2" fill="#ffd45e" stroke="#7a4a1a" stroke-width="2" />
        <rect x="14" y="9" width="4" height="20" fill="#e8574a" />
        <path
          d="M16 9c-3-6-9-5-8-1 1 2 5 1 8 1zm0 0c3-6 9-5 8-1-1 2-5 1-8 1z"
          fill="#e8574a"
          stroke="#7a4a1a"
          stroke-width="1.5"
        />
      </svg>
      Поймай кота!
    </div>
    <div class="cat-hint__ring" :style="ring">
      <svg class="cat-hint__paw" viewBox="0 0 32 32">
        <ellipse cx="16" cy="21" rx="7" ry="6" fill="#f6b93b" />
        <circle cx="8" cy="13" r="3" fill="#f6b93b" />
        <circle cx="13" cy="9" r="3" fill="#f6b93b" />
        <circle cx="19" cy="9" r="3" fill="#f6b93b" />
        <circle cx="24" cy="13" r="3" fill="#f6b93b" />
      </svg>
      <svg class="cat-hint__hand" viewBox="0 0 32 32">
        <path
          d="M12 4a2 2 0 0 1 4 0v10l1-1a2 2 0 0 1 3 1l1-1a2 2 0 0 1 3 1l1-.5a2 2 0 0 1 3 1.5v6c0 5-3 9-8 9h-2c-3 0-5-2-7-4l-4-5a2 2 0 0 1 3-3l2 2z"
          fill="#fff"
          stroke="#4a2f17"
          stroke-width="1.8"
          stroke-linejoin="round"
        />
      </svg>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
