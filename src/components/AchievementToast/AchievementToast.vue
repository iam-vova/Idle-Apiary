<script setup lang="ts">
import { ref } from 'vue'
import { achievementIcon, type Achievement } from '../../services/achievements'
import { useLocale } from '../../composables/useLocale'
import { awardsPage, loadAward } from '../../rendering/spine/awards'
import SpineArt from '../SpineArt/SpineArt.vue'

/** Открыто достижение: плашка сверху на несколько секунд, значок выскакивает с искрами. Игру не прерывает. */
const props = defineProps<{ achievement: Achievement }>()
const { t } = useLocale()
const animate = props.achievement.group === 'glade' && !matchMedia('(prefers-reduced-motion: reduce)').matches
const ready = ref(false)
const load = () => loadAward(props.achievement.id)
</script>

<template>
  <div class="achievement-toast" role="status">
    <span class="achievement-toast__icon">
      <img v-if="!ready" :src="achievementIcon(achievement)" alt="" />
      <SpineArt
        v-if="animate"
        v-show="ready"
        :load="load"
        :page="awardsPage(achievement.id)"
        intro="unlock"
        @ready="ready = true"
      />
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
