<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'

/** Банка наполнена: время прохождения и лучшее время. */
defineProps<{ time: string; best: string; record: boolean }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="jar-finale" role="dialog" aria-modal="true" aria-label="Банка наполнена">
    <div class="jar-finale__card game-panel">
      <img :src="BUILDING_ICONS.jar" alt="" />
      <h2>Банка наполнена!</h2>
      <p>
        Время:
        <b>{{ time }}</b>
      </p>
      <p v-if="record" class="jar-finale__record">Новый рекорд!</p>
      <p v-else>
        Лучшее время:
        <b>{{ best }}</b>
      </p>
      <button class="game-button game-button--build" @click="$emit('close')">К сценариям</button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
