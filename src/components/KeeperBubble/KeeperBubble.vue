<script setup lang="ts">
defineProps<{
  /** Что пасечник делает сейчас. */
  text: string
  /** Сколько дел ждёт после текущего. */
  queued: number
}>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button class="keeper-bubble" type="button" :title="'Открыть очередь дел'" @click="$emit('open')">
    <span class="keeper-bubble__text">{{ text }}</span>
    <span v-if="queued" class="keeper-bubble__count">+{{ queued }}</span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
