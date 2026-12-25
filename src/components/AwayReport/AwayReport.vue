<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'
import hiveArt from '../../assets/herbarium/hive.webp'

/** «Пока вас не было»: сколько времени игрока не было и сколько пасека заработала; ульи полны мёда. */
defineProps<{ time: string; coins: number }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()
const dialog = ref<HTMLElement>()
onMounted(() => dialog.value?.focus())
</script>

<template>
  <div class="away-report" role="dialog" aria-modal="true" aria-labelledby="away-report-title">
    <section ref="dialog" class="away-report__card" tabindex="-1">
      <img class="away-report__art" :src="hiveArt" alt="" />
      <h2 id="away-report-title" class="away-report__title">{{ t('misc.away.title') }}</h2>
      <dl class="away-report__tiles">
        <div>
          <i class="game-icon game-icon--clock" aria-hidden="true"></i>
          <dd>{{ time }}</dd>
          <dt>{{ t('misc.away.time') }}</dt>
        </div>
        <div>
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          <dd>+{{ formatNumber(coins) }}</dd>
          <dt>{{ t('misc.away.coins') }}</dt>
        </div>
      </dl>
      <p class="away-report__note">{{ t('misc.away.hives') }}</p>
      <button class="game-button game-button--build game-button--wide" @click="$emit('close')">
        {{ t('misc.away.take') }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
