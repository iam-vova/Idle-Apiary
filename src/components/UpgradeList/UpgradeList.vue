<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { computed } from 'vue'
import { coins as formatCoins } from '../../view-models/blender-farm'
import { BUILDING_ICONS as ICONS } from '../../services/building-icons'
import { groupTitle, UPGRADE_GROUPS, type UpgradeAction, type UpgradeCard } from '../../view-models/upgrade-offers'
import { useLocale } from '../../composables/useLocale'

const props = defineProps<{ cards: UpgradeCard[]; coins: number; ready: boolean }>()
defineEmits<{ open: [action: UpgradeAction]; buy: [action: UpgradeAction]; hover: [action: UpgradeAction | null] }>()
const { t } = useLocale()

const groups = computed(() =>
  UPGRADE_GROUPS.map((g) => ({
    ...g,
    title: groupTitle(g.id),
    cards: props.cards.filter((c) => c.group === g.id),
  })).filter((g) => g.cards.length),
)
</script>

<template>
  <div class="upgrade-list">
    <div v-if="!groups.length" class="game-panel__empty">
      <span class="game-panel__empty-badge"><i class="game-icon game-icon--star" aria-hidden="true"></i></span>
      <b>{{ t('hud.upgradeList.done') }}</b>
    </div>
    <section v-for="group in groups" :key="group.id" class="upgrade-list__group">
      <h3 class="game-panel__label">{{ group.title }}</h3>
      <!-- наведение на карточку подсвечивает её постройку на карте -->
      <article
        v-for="card in group.cards"
        :key="card.key"
        class="upgrade-list__card"
        @mouseenter="$emit('hover', card.target)"
        @mouseleave="$emit('hover', null)"
      >
        <button
          class="upgrade-list__head"
          :aria-label="t('hud.upgradeList.show', { title: card.title })"
          @click="$emit('open', card.target)"
        >
          <img :src="(card.look && lookIcon(card.look.kind, card.look.key)) ?? ICONS[card.icon]" alt="" />
          <span class="upgrade-list__name">
            <b>{{ card.title }}</b>
            <small>· {{ t('hud.upgradeList.level', { level: String(card.level) }) }}</small>
          </span>
        </button>
        <!-- вся строка — кнопка покупки, как строка улучшения в панели постройки -->
        <button
          v-for="row in card.rows"
          :key="row.key"
          class="upgrade-list__row"
          :class="{ 'upgrade-list__row--short': row.price > coins }"
          :aria-label="
            t('hud.upgradeList.buy', {
              title: card.title,
              label: row.label || t('hud.upgradeList.upgrade'),
              price: String(row.price),
            })
          "
          :disabled="!ready || row.price > coins"
          @click="$emit('buy', row.action)"
        >
          <!-- название и значки характеристик — одной строкой; полное «было → станет» — при наведении -->
          <span class="upgrade-list__text">
            <b v-if="row.label">{{ row.label }}</b>
            <span v-if="row.chips" class="upgrade-list__chips">
              <span v-for="chip in row.chips" :key="chip.icon + chip.title" :title="chip.title">
                <i class="game-icon" :class="`game-icon--${chip.icon}`" aria-hidden="true"></i>
                {{ chip.from }}→
                <b>{{ chip.to }}</b>
              </span>
            </span>
            <template v-else>
              <small v-for="(stat, i) in row.stats" :key="i">{{ stat }}</small>
            </template>
          </span>
          <span class="upgrade-list__buy">
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            {{ formatCoins(row.price) }}
          </span>
        </button>
      </article>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
