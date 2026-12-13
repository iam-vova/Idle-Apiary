<script setup lang="ts">
import keeper from '../../assets/onboarding/keeper.webp'

/** Приветствие пасечника в начале истории: кто он, какая цель и первое действие. */
defineProps<{ title: string; text: string; /** Показать «Пропустить обучение». */ skippable?: boolean }>()
defineEmits<{ start: []; skip: [] }>()
</script>

<template>
  <div class="keeper-dialog">
    <section class="keeper-dialog__window" role="dialog" aria-modal="true" :aria-label="title">
      <img class="keeper-dialog__portrait" :src="keeper" alt="Пасечник" />
      <div class="keeper-dialog__body">
        <h2 class="keeper-dialog__title">{{ title }}</h2>
        <p class="keeper-dialog__text">{{ text }}</p>
        <div class="keeper-dialog__actions">
          <button class="game-button game-button--build" @click="$emit('start')">Начнём!</button>
          <button v-if="skippable" class="keeper-dialog__skip" @click="$emit('skip')">Пропустить обучение</button>
        </div>
      </div>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
