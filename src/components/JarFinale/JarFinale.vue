<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'

/** Цель достигнута (банка наполнена или статуя готова): время прохождения и лучшее время. */
defineProps<{ time: string; best: string; record: boolean; statue?: boolean }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="jar-finale" role="dialog" aria-modal="true" :aria-label="statue ? 'Статуя готова' : 'Банка наполнена'">
    <div class="jar-finale__card game-panel">
      <img :src="statue ? BUILDING_ICONS.statue : BUILDING_ICONS.jar" alt="" />
      <h2>{{ statue ? 'Статуя готова!' : 'Банка наполнена!' }}</h2>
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
