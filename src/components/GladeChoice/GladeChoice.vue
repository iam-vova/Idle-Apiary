<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { LEGENDS, drawOdds, guarantees, type Glade, type Legend } from '../../game/model/glade'
import { gladePage, loadVisitors } from '../../rendering/spine/glade'
import SpineArt from '../SpineArt/SpineArt.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'
import { portrait } from '../../services/glade-art'
import check from '../../assets/herbarium/book-check.webp'
import star from '../../assets/game-icons/star.webp'

const props = defineProps<{ profile: Glade; animate: boolean; blocked: boolean; ability: string; promise: string }>()
defineEmits<{ select: [id: Legend]; rules: [] }>()
const { t } = useLocale()
const odds = computed(() => drawOdds(props.profile))
const left = computed(() => guarantees(props.profile).legendary)
const grades = [3, 4, 5] as const
const ready = ref<Partial<Record<Legend, boolean>>>({})
watch(
  () => props.animate,
  () => {
    ready.value = {}
  },
)
const sprig =
  'M32 34Q8 21 5 8Q32 11 32 34M49 26Q29 19 30 3Q49 8 49 26M57 21Q63 0 84 3Q76 17 57 21M45 29Q60 20 76 25Q62 40 45 29M25 36Q43 28 55 40Q40 49 25 36'
</script>

<template>
  <section class="glade-choice flower-glade__choice">
    <h2 class="glade-choice__title">
      <svg v-for="side in [0, 1]" :key="side" viewBox="0 0 90 48" aria-hidden="true">
        <path fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" d="M6 37 Q36 39 74 10" />
        <path fill="currentColor" :d="sprig" />
      </svg>
      <span>{{ t('glade.title') }}</span>
    </h2>
    <p class="glade-choice__prompt">{{ t('glade.prompt') }}</p>
    <div class="glade-choice__targets" role="group" :aria-label="t('glade.prompt')">
      <button
        v-for="id in LEGENDS"
        :key="id"
        class="flower-glade__target"
        :aria-pressed="profile.wish === id"
        :disabled="blocked"
        @click="$emit('select', id)"
      >
        <span class="flower-glade__stamp">
          <img v-if="!ready[id]" class="flower-glade__thumb" :src="portrait(id)" alt="" />
          <SpineArt
            v-if="animate"
            class="flower-glade__thumb"
            :skin="id"
            :page="gladePage"
            :load="loadVisitors"
            :unit="535"
            :lift="20"
            @ready="ready[id] = true"
          />
          <img v-if="profile.wish === id" class="flower-glade__check" :src="check" alt="" />
        </span>
        <span class="glade-choice__name">{{ t(`glade.${id}`) }}</span>
      </button>
    </div>
    <p class="glade-choice__mobile-power" aria-live="polite">{{ ability }}</p>
    <button class="flower-glade__odds" @click="$emit('rules')">
      <span class="glade-choice__subtitle">
        {{ t('glade.current') }}
        <GameIcon name="question" />
      </span>
      <span class="flower-glade__rates">
        <b v-for="tier in grades" :key="tier">
          {{ tier }}
          <img :src="star" alt="★" />
          <strong>{{ odds[tier] }}%</strong>
        </b>
      </span>
      <span v-if="profile.guaranteed" class="glade-choice__condition">{{ promise }}</span>
      <span class="glade-choice__pity">{{ t('glade.next', { star: 5, n: left }) }}</span>
    </button>
    <slot />
  </section>
</template>

<style lang="scss" src="./styles/component.scss"></style>
