<script setup lang="ts">
import { computed } from 'vue'
import { jarEta, type JarView } from '../../view-models/jar-view'
import type { StatueView } from '../../view-models/statue-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import { useLocale } from '../../composables/useLocale'

/**
 * Плашка цели на экране: сколько мёда в банке (и доля в банку) или этап статуи и готовые детали. Нажатие — карточка.
 * tip — банку ещё не открывали: плашка мягко пульсирует и подсказывает, что там настраивается доля мёда.
 * unlocked — банка только что прошла отметку: что открылось (несколько секунд).
 */
const props = defineProps<{
  jar: JarView
  statue?: StatueView | null
  tip?: boolean
  unlocked?: string
  /** Всё открыто, а доля в банку не полная: напоминание поднять её, с прогнозом при текущей доле. */
  push?: boolean
}>()
const { t } = useLocale()
/** «Восковой шедевр»: этап и готовые детали — статуя под покрывалом до самого конца. */
const title = computed(() => (props.statue ? t('orders.jarCard.statue') : t('orders.jarCard.jar')))
const detail = computed(() =>
  props.statue
    ? t('orders.jarCard.statueDetail', {
        stage: props.statue.stage,
        done: String(props.statue.done),
        total: String(props.statue.total),
      })
    : t('orders.jarCard.jarDetail', {
        filled: String(props.jar.filled),
        target: String(props.jar.target),
        share: String(props.jar.share * 100),
      }),
)
defineEmits<{ open: [] }>()
const pushText = computed(() =>
  props.jar.fullInMin === null
    ? t('orders.jarCard.pushNone')
    : t('orders.jarCard.push', { share: String(props.jar.share * 100), time: jarEta(props.jar.fullInMin) }),
)
const percent = computed(() => Math.floor(props.jar.fill * 100))
</script>

<template>
  <button
    class="jar-card"
    :class="{ 'jar-card--tip': tip, 'jar-card--unlocked': unlocked }"
    :aria-label="`${title}: ${detail}`"
    @click="$emit('open')"
  >
    <img :src="statue ? (statue.revealed ? BUILDING_ICONS.statue : BUILDING_ICONS.veil) : BUILDING_ICONS.jar" alt="" />
    <span class="jar-card__text">
      <b>{{ title }}</b>
      <small>{{ detail }}</small>
      <span class="jar-card__bar" aria-hidden="true"><i :style="{ width: `${percent}%` }"></i></span>
      <em v-if="unlocked" class="jar-card__unlocked">{{ t('orders.jarCard.unlocked', { list: unlocked }) }}</em>
      <em v-else-if="tip" class="jar-card__tip">{{ t('orders.jarCard.tip') }}</em>
      <em v-else-if="push" class="jar-card__tip">{{ pushText }}</em>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
