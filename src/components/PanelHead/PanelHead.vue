<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    sub?: string
    /** Уровень объекта точками; `hint` объясняет, что даёт улучшение. */
    pips?: { level: number; max: number; label: string; hint: string }
    closable?: boolean
  }>(),
  { closable: true },
)
defineEmits<{ close: [] }>()
</script>

<template>
  <header class="panel-head">
    <span class="panel-head__avatar"><slot /></span>
    <div class="panel-head__body">
      <h2 class="game-panel__title">{{ title }}</h2>
      <p v-if="sub" class="panel-head__sub">{{ sub }}</p>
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
    <button v-if="closable" class="game-button game-button--close" aria-label="Закрыть панель" @click="$emit('close')">
      <i class="game-icon game-icon--close" aria-hidden="true"></i>
    </button>
  </header>
</template>

<style lang="scss" src="./styles/component.scss"></style>
