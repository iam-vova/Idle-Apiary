<script setup lang="ts">
import { achievementIcon, type Achievement } from '../../services/achievements'
import { useLocale } from '../../composables/useLocale'

/** Открыто достижение: плашка сверху на несколько секунд, значок выскакивает с искрами. Игру не прерывает. */
defineProps<{ achievement: Achievement }>()
const { t } = useLocale()
</script>

<template>
  <div class="achievement-toast" role="status">
    <span class="achievement-toast__icon">
      <img :src="achievementIcon(achievement)" alt="" />
      <!-- золотые искры разлетаются от значка -->
      <i v-for="n in 8" :key="n" :style="{ '--angle': `${n * 45}deg` }" aria-hidden="true"></i>
    </span>
    <span class="achievement-toast__text">
      <small>{{ t('orders.achievementToast.opened') }}</small>
      <b>{{ achievement.title }}</b>
      <span>{{ achievement.text }}</span>
    </span>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
