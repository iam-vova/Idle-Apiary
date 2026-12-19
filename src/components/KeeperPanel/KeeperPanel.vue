<script setup lang="ts">
import keeper from '../../assets/onboarding/keeper.webp'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

defineProps<{
  /** Что пасечник делает сейчас; null — ничего. */
  current: string | null
  /** Дела, которые ждут своей очереди. */
  queued: readonly string[]
  /** Самое узкое место хозяйства. */
  hint: string
}>()
defineEmits<{ prioritize: [index: number]; close: [] }>()
</script>

<template>
  <div class="keeper-panel">
    <PanelHead
      title="Пасечник"
      sub="Делает дела по очереди"
      help="Пасечник сам выполняет физическую работу: собирает мёд, поливает, строит, упаковывает заказы. Здесь видно, что он делает сейчас, и можно поставить нужное дело первым."
      @close="$emit('close')"
    >
      <img :src="keeper" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <p class="game-panel__card">
        <span class="keeper-panel__now">Сейчас: {{ current ?? 'ничего' }}</span>
      </p>
      <h3 class="game-panel__label">Очередь</h3>
      <p v-if="!queued.length" class="keeper-panel__empty">Пока пусто — пасечник успевает всё.</p>
      <RowButton
        v-for="(task, i) in queued"
        :key="`${i}-${task}`"
        :title="task"
        :text="i === 0 ? 'Следующее дело' : 'Сначала это'"
        :price="null"
        :show-price="false"
        :disabled="i === 0"
        @click="$emit('prioritize', i)"
      />
      <h3 class="game-panel__label">Совет</h3>
      <p class="game-panel__card keeper-panel__hint">{{ hint }}</p>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
