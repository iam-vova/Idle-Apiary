<script setup lang="ts">
// Модальное окно поверх карты: затемнение, пергамент, заголовок, текст и кнопки (слот actions).

defineProps<{ title: string }>()
</script>

<template>
  <div class="modal-window">
    <div class="modal-window__box parchment">
      <h2 class="modal-window__title">{{ title }}</h2>
      <div class="modal-window__body"><slot /></div>
      <div class="modal-window__actions"><slot name="actions" /></div>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
