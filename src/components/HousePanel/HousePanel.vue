<script setup lang="ts">
import PanelHead from '../PanelHead/PanelHead.vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { coins } from '../../view-models/blender-farm'
import type { HouseJournal } from '../../view-models/blender-house'

defineProps<{
  /** Журнал хозяйства: последние заказы, записи и итоги. */
  journal: HouseJournal
}>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="house-panel">
    <PanelHead
      title="Дом"
      sub="Журнал хозяйства"
      help="В доме пасечник ведёт журнал: последние выполненные заказы, недавние события и общие итоги хозяйства."
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.house" alt="" />
    </PanelHead>
    <h3 class="game-panel__label">Последние заказы</h3>
    <p v-if="!journal.receipts.length" class="house-panel__empty">Заказов пока не было.</p>
    <div v-for="row in journal.receipts" :key="row.id" class="game-panel__card house-panel__receipt">
      <span class="house-panel__receipt-text">
        <b>{{ row.title }}</b>
        <small>{{ row.text }}</small>
      </span>
      <span class="house-panel__reward">
        {{ coins(row.reward) }}
        <i class="game-icon game-icon--coin" aria-hidden="true"></i>
      </span>
    </div>
    <h3 class="game-panel__label">Записи</h3>
    <p v-if="!journal.history.length" class="house-panel__empty">Записей пока нет.</p>
    <ul v-else class="game-panel__card house-panel__history">
      <li v-for="(line, i) in journal.history" :key="`${i}-${line}`">{{ line }}</li>
    </ul>
    <h3 class="game-panel__label">Итоги</h3>
    <dl class="game-panel__card house-panel__stats">
      <template v-for="row in journal.stats" :key="row.label">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
      </template>
    </dl>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
