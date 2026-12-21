<script setup lang="ts">
import keeper from '../../assets/onboarding/keeper-portrait.webp'
import PanelHead from '../PanelHead/PanelHead.vue'
import { useLocale } from '../../composables/useLocale'
import type { AdviceTarget, KeeperAdvice } from '../../view-models/blender-bottleneck'

defineProps<{
  /** Самое узкое место хозяйства и где его решить. */
  advice: KeeperAdvice
}>()
defineEmits<{ show: [target: AdviceTarget]; close: [] }>()
const { t } = useLocale()
</script>

<template>
  <div class="keeper-panel">
    <PanelHead
      :title="t('quests.keeper.name')"
      :sub="t('quests.keeper.hints')"
      :help="t('quests.keeper.help')"
      @close="$emit('close')"
    >
      <img :src="keeper" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <p :class="advice.target ? 'game-panel__card keeper-panel__advice' : 'game-panel__advice'">{{ advice.text }}</p>
      <button
        v-if="advice.target"
        class="game-button game-button--primary game-button--wide"
        @click="$emit('show', advice.target)"
      >
        {{ t('quests.keeper.show') }}
      </button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
