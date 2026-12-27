<script setup lang="ts">
// Панель интерфейса. Внутренние элементы — классы блока: game-panel__title, __card, __chips, __scroll и др.
withDefaults(defineProps<{ tag?: string }>(), { tag: 'section' })
</script>

<template>
  <component :is="tag" class="game-panel"><slot /></component>
</template>

<style lang="scss" src="./styles/component.scss"></style>
