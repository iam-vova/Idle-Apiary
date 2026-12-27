<script setup lang="ts">
import PanelHead from '../../ui/PanelHead/PanelHead.vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import type { HouseJournal } from '../../view-models/blender-house'
import { useLocale } from '../../composables/useLocale'

defineProps<{
  /** Короткие итоги хозяйства. */
  journal: HouseJournal
}>()
defineEmits<{ close: [] }>()

const { t } = useLocale()
</script>

<template>
  <div class="house-panel">
    <PanelHead
      :title="t('buildings.house.title')"
      :sub="t('buildings.house.sub')"
      :help="t('buildings.house.help')"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.house" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <dl class="game-panel__card house-panel__stats">
        <template v-for="row in journal.stats" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </template>
      </dl>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
