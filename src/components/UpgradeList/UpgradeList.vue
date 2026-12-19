<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { computed } from 'vue'
import { coins as formatCoins } from '../../view-models/blender-farm'
import { BUILDING_ICONS as ICONS } from '../../services/building-icons'
import { UPGRADE_GROUPS, type UpgradeAction, type UpgradeCard } from '../../view-models/upgrade-offers'

const props = defineProps<{ cards: UpgradeCard[]; coins: number; ready: boolean }>()
defineEmits<{ open: [action: UpgradeAction]; buy: [action: UpgradeAction] }>()

const groups = computed(() =>
  UPGRADE_GROUPS.map((g) => ({ ...g, cards: props.cards.filter((c) => c.group === g.id) })).filter(
    (g) => g.cards.length,
  ),
)
</script>

<template>
  <div class="upgrade-list">
    <div v-if="!groups.length" class="game-panel__empty">
      <span class="game-panel__empty-badge"><i class="game-icon game-icon--star" aria-hidden="true"></i></span>
      <b>Всё улучшено!</b>
    </div>
    <section v-for="group in groups" :key="group.id" class="upgrade-list__group">
      <h3 class="game-panel__label">{{ group.title }}</h3>
      <article v-for="card in group.cards" :key="card.key" class="upgrade-list__card">
        <button class="upgrade-list__head" :aria-label="`Показать: ${card.title}`" @click="$emit('open', card.target)">
          <img :src="(card.look && lookIcon(card.look.kind, card.look.key)) ?? ICONS[card.icon]" alt="" />
          <span class="upgrade-list__name">
            <b>{{ card.title }}</b>
            <small>Уровень {{ card.level }}</small>
          </span>
        </button>
        <div
          v-for="row in card.rows"
          :key="row.key"
          class="upgrade-list__row"
          :class="{ 'upgrade-list__row--short': row.price > coins }"
        >
          <span class="upgrade-list__text">
            <b v-if="row.label">{{ row.label }}</b>
            <small v-for="(stat, i) in row.stats" :key="i">{{ stat }}</small>
          </span>
          <button
            class="upgrade-list__buy"
            :aria-label="`${card.title}: ${row.label || 'улучшить'} за ${row.price} монет`"
            :disabled="!ready || row.price > coins"
            @click="$emit('buy', row.action)"
          >
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            {{ formatCoins(row.price) }}
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
