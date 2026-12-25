<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'
import SpineArt from '../SpineArt/SpineArt.vue'
import { loadWelcome, welcomePage } from '../../rendering/spine/welcome'

/**
 * «С возвращением!»: сколько игрока не было и сколько пасека заработала (монеты уже начислены); ульи полны мёда.
 * Всё живое (Spine): улей и лесная пчела появляются (welcome) и дальше спокойно живут (idle), так же часы и монета
 * в карточках; нажатие — радость (happy).
 */
defineProps<{ time: string; coins: number }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()
const dialog = ref<HTMLElement>()
// загрузчики постоянные: холст не перезагружает скелет при каждом обновлении окна
const hive = () => loadWelcome('hive'),
  bee = () => loadWelcome('forest'),
  clock = () => loadWelcome('clock'),
  coin = () => loadWelcome('coin')
onMounted(() => dialog.value?.focus())
</script>

<template>
  <div class="away-report" role="dialog" aria-modal="true" aria-labelledby="away-report-title">
    <section ref="dialog" class="away-report__card" tabindex="-1">
      <div class="away-report__hero">
        <div class="away-report__art">
          <SpineArt :load="hive" :page="welcomePage" intro="welcome" tap="happy" :unit="540" />
        </div>
        <div class="away-report__bee">
          <SpineArt :load="bee" :page="welcomePage" intro="welcome" tap="happy" :unit="546" :lift="34" />
        </div>
      </div>
      <h2 id="away-report-title" class="away-report__title">{{ t('misc.away.title') }}</h2>
      <dl class="away-report__tiles">
        <div>
          <span class="away-report__icon">
            <SpineArt :load="clock" :page="welcomePage" intro="welcome" tap="happy" :unit="540" />
          </span>
          <dd>{{ time }}</dd>
          <dt>{{ t('misc.away.time') }}</dt>
        </div>
        <div>
          <span class="away-report__icon">
            <SpineArt :load="coin" :page="welcomePage" intro="welcome" tap="happy" :unit="540" />
          </span>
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
