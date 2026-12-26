<script setup lang="ts">
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'

/**
 * Счётчик «Мёд к фестивалю» в главе 6: сколько мёда пасека собрала из нужного до покупки площадки.
 * По мере наполнения на месте площадки проступает будущий праздник (призрак на карте). Нажатие — к месту площадки.
 */
const props = defineProps<{ have: number; need: number }>()
defineEmits<{ open: [] }>()
const { t } = useLocale()
const detail = computed(() => `${formatNumber(props.have)} / ${formatNumber(props.need)}`)
const percent = computed(() => Math.min(100, Math.floor((props.have / props.need) * 100)))
</script>

<template>
  <button
    class="festival-honey"
    :class="{ 'festival-honey--ready': have >= need }"
    :aria-label="t('hud.pilot.festivalHoney.aria', { have: formatNumber(have), need: formatNumber(need) })"
    @click="$emit('open')"
  >
    <img :src="BUILDING_ICONS.festival" alt="" />
    <span class="festival-honey__text">
      <span class="festival-honey__head">
        <b>{{ t('hud.pilot.festivalHoney.title') }}</b>
        <small>{{ detail }}</small>
      </span>
      <span class="festival-honey__bar" aria-hidden="true"><i :style="{ width: `${percent}%` }"></i></span>
    </span>
  </button>
</template>

<style lang="scss" src="./styles/component.scss"></style>
