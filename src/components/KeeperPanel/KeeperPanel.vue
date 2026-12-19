<script setup lang="ts">
import keeper from '../../assets/onboarding/keeper.webp'
import PanelHead from '../PanelHead/PanelHead.vue'
import type { AdviceTarget, KeeperAdvice } from '../../view-models/blender-bottleneck'

defineProps<{
  /** Самое узкое место хозяйства и где его решить. */
  advice: KeeperAdvice
}>()
defineEmits<{ show: [target: AdviceTarget]; close: [] }>()
</script>

<template>
  <div class="keeper-panel">
    <PanelHead
      title="Пасечник"
      sub="Подсказывает, что сделать"
      help="Пасечник сам делает всю работу: носит мёд, поливает, строит, упаковывает заказы. Он замечает, что сейчас тормозит хозяйство, и подсказывает, что сделать. «Показать» — камера к нужному месту."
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
        Показать
      </button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
