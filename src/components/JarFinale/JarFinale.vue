<script setup lang="ts">
import { BUILDING_ICONS } from '../../services/building-icons'
import { useLocale } from '../../composables/useLocale'

/** Цель достигнута (банка наполнена или статуя готова): время прохождения и лучшее время. */
defineProps<{ time: string; best: string; record: boolean; statue?: boolean }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()
</script>

<template>
  <div
    class="jar-finale"
    role="dialog"
    aria-modal="true"
    :aria-label="statue ? t('orders.jarFinale.statueLabel') : t('orders.jarFinale.jarLabel')"
  >
    <div class="jar-finale__card game-panel">
      <img :src="statue ? BUILDING_ICONS.statue : BUILDING_ICONS.jar" alt="" />
      <h2>{{ statue ? t('orders.jarFinale.statue') : t('orders.jarFinale.jar') }}</h2>
      <p>
        {{ t('orders.jarFinale.time') }}
        <b>{{ time }}</b>
      </p>
      <p v-if="record" class="jar-finale__record">{{ t('orders.jarFinale.record') }}</p>
      <p v-else>
        {{ t('orders.jarFinale.best') }}
        <b>{{ best }}</b>
      </p>
      <button class="game-button game-button--build" @click="$emit('close')">{{ t('orders.jarFinale.back') }}</button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
