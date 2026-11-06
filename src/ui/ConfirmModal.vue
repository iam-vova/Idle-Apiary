<script setup lang="ts">
// Подтверждение необратимого действия (сброс прогресса).

defineProps<{ title: string; text: string; confirm: string }>()
const emit = defineEmits<{ yes: []; no: [] }>()
</script>

<template>
  <div class="modal-bg">
    <div class="modal parchment">
      <h2>{{ title }}</h2>
      <p>{{ text }}</p>
      <button class="btn-wood danger" @click="emit('yes')">{{ confirm }}</button>
      <button class="btn-wood plain" @click="emit('no')">Отмена</button>
    </div>
  </div>
</template>
