<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'
import heroArt from '../../assets/away/hero.webp'
import SpineArt from '../SpineArt/SpineArt.vue'
import { awayCoinPage, loadAwayCoin } from '../../rendering/spine/away-coin'
import GameButton from '../../ui/GameButton/GameButton.vue'
import { useFocusTrap } from '../../composables/useFocusTrap'

/**
 * «С возвращением!» — компактное окно: улей с пчелой, сколько пасека заработала и за сколько (монеты уже начислены),
 * кнопка «На пасеку». Монета живая (Spine): появляется и поблёскивает.
 */
defineProps<{ time: string; coins: number }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()
const dialog = ref<HTMLElement>()
onMounted(() => dialog.value?.focus())
// окно держит фокус клавиатуры: Tab и Enter не достают до карты за ним
const dialogEl = ref<HTMLElement>()
useFocusTrap(dialogEl)
</script>

<template>
  <div class="away-report" ref="dialogEl" role="dialog" aria-modal="true" aria-labelledby="away-report-title">
    <section ref="dialog" class="away-report__card" tabindex="-1">
      <div class="away-report__hero" aria-hidden="true">
        <i class="away-report__star away-report__star--a"></i>
        <i class="away-report__star away-report__star--b"></i>
        <img class="away-report__art" :src="heroArt" alt="" draggable="false" />
        <i class="away-report__star away-report__star--glint"></i>
      </div>
      <h2 id="away-report-title" class="away-report__title">{{ t('misc.away.title') }}</h2>
      <p class="away-report__earned">
        <span class="away-report__coin">
          <SpineArt :load="loadAwayCoin" :page="awayCoinPage" intro="welcome" tap="happy" :unit="540" />
        </span>
        <strong class="away-report__sum">+{{ formatNumber(coins) }}</strong>
        <span class="away-report__for">{{ t('misc.away.for', { time }) }}</span>
      </p>
      <GameButton wide build class="away-report__go" @click="$emit('close')">
        {{ t('misc.away.take') }}
      </GameButton>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
