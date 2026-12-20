<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

withDefaults(
  defineProps<{
    title: string
    sub?: string
    /** Уровень объекта точками; `hint` объясняет, что даёт улучшение. */
    pips?: { level: number; max: number; label: string; hint: string }
    closable?: boolean
    /** Описание постройки: кнопка «?» в шапке открывает его во всплывашке. */
    help?: string
  }>(),
  { closable: true },
)
defineEmits<{ close: [] }>()

const helpOpen = ref(false)
// всплывашка закрывается кликом в любом месте
const closeHelp = () => (helpOpen.value = false)
watch(helpOpen, (open) =>
  open
    ? setTimeout(() => addEventListener('pointerdown', closeHelp, { once: true }))
    : removeEventListener('pointerdown', closeHelp),
)
onBeforeUnmount(() => removeEventListener('pointerdown', closeHelp))
</script>

<template>
  <header class="panel-head">
    <span class="panel-head__avatar"><slot /></span>
    <div class="panel-head__body" :class="{ 'panel-head__body--single': !sub && !pips }">
      <h2
        class="game-panel__title"
        :class="{
          'panel-head__title--long': title.length > 12,
          'panel-head__title--longer': title.length > 14,
          'panel-head__title--wrap': title.length > 16,
        }"
        :title="title"
      >
        {{ title }}
      </h2>
      <p v-if="sub" class="panel-head__sub" :title="sub">{{ sub }}</p>
      <div
        v-if="pips"
        class="panel-head__pips"
        role="img"
        :aria-label="`${pips.label} ${pips.level} из ${pips.max}`"
        :title="`${pips.label} ${pips.level} из ${pips.max}. ${pips.hint}`"
      >
        <span v-for="n in pips.max" :key="n" :class="{ 'is-on': n <= pips.level }"></span>
      </div>
    </div>
    <button
      v-if="help"
      class="panel-head__help"
      :class="{ 'panel-head__help--on': helpOpen }"
      type="button"
      aria-label="Что это за постройка"
      title="Что это за постройка"
      :aria-expanded="helpOpen"
      @pointerdown.stop
      @click="helpOpen = !helpOpen"
    >
      <i class="game-icon game-icon--question" aria-hidden="true"></i>
    </button>
    <p v-if="help && helpOpen" class="panel-head__popup" role="tooltip">{{ help }}</p>
    <button v-if="closable" class="game-button game-button--close" aria-label="Закрыть панель" @click="$emit('close')">
      <i class="game-icon game-icon--close" aria-hidden="true"></i>
    </button>
  </header>
</template>

<style lang="scss" src="./styles/component.scss"></style>
