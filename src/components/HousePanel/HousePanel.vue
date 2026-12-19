<script setup lang="ts">
import PanelHead from '../PanelHead/PanelHead.vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import type { HouseJournal } from '../../view-models/blender-house'

defineProps<{
  /** Короткие итоги хозяйства. */
  journal: HouseJournal
}>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="house-panel">
    <PanelHead
      title="Дом"
      sub="Итоги хозяйства"
      help="Дом пасечника. Здесь видно, сколько всего сделано на пасеке."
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
