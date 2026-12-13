<script setup lang="ts">
import { computed, ref } from 'vue'
import { coins as formatCoins } from '../../view-models/blender-farm'
import type { BuildOption } from '../../services/blender-build'
import type { TutorialHint } from '../../view-models/blender-hint'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import UpgradeList from '../UpgradeList/UpgradeList.vue'
import { BUILDING_ICONS, type BuildingIcon } from '../../services/building-icons'
import { upgradeRows, type UpgradeAction, type UpgradeCard } from '../../view-models/upgrade-offers'

const props = defineProps<{
  options: BuildOption[]
  /** Свободные монеты. */
  coins: number
  /** Какая постройка сейчас размещается; null — выбор ещё не сделан. */
  picked: BuildOption['kind'] | null
  ready: boolean
  hint: TutorialHint
  /** Улучшения построек; null — вкладка ещё не открыта (до второго улья). */
  upgrades: UpgradeCard[] | null
  /** Без глав (сценарий «Большая банка»): когда всё построено, просто «Всё построено» — без заданий главы. */
  noChapters?: boolean
  /** Подпись групп закрытых построек: чем они открываются («Наполнение банки», «Готовность статуи»). */
  lockedLabel?: string
}>()
defineEmits<{
  pick: [kind: BuildOption['kind']]
  confirm: []
  close: []
  open: [action: UpgradeAction]
  upgrade: [action: UpgradeAction]
  goals: []
}>()

const tab = ref<'build' | 'upgrades'>('build')
/** Сколько улучшений можно купить прямо сейчас — число на вкладке. */
const affordable = computed(() => upgradeRows(props.upgrades ?? []).filter((r) => r.price <= props.coins).length)
const showUpgrades = computed(() => tab.value === 'upgrades' && props.upgrades !== null && !props.picked)

const choice = computed(() => props.options.find((o) => o.kind === props.picked) ?? null)
const price = computed(() => choice.value?.price ?? 0)
/** Уже построенное в списке не показываем: остаётся то, что можно или скоро можно будет построить. */
const visible = computed(() => props.options.filter((o) => o.price !== null))
const allBuilt = computed(() => visible.value.length === 0)
/** Доступные сейчас — сверху; закрытые до отметки банки — ниже, группами по отметкам: карта прогрессии. */
const open = computed(() => visible.value.filter((o) => o.lockedAt === undefined))
const later = computed(() =>
  [...new Set(visible.value.flatMap((o) => (o.lockedAt === undefined ? [] : [o.lockedAt])))]
    .sort((a, b) => a - b)
    .map((at) => ({ at, options: visible.value.filter((o) => o.lockedAt === at) })),
)
/** Сколько монет не хватает; 0 — хватает. Пока не хватает, постройку не выбрать. */
const short = (o: BuildOption) => Math.max(0, (o.price ?? 0) - props.coins)
/** Постройки — миниатюрами своих моделей, как в шапках панелей. */
const MODELS: Partial<Record<BuildOption['icon'], BuildingIcon>> = {
  hive: 'hive',
  flower: 'clover',
  lavender: 'lavender',
  buckwheat: 'buckwheat',
  board: 'board',
  well: 'well',
  extractor: 'extractor',
  shop: 'shop',
  festival: 'festival',
  workshop: 'workshop',
}
/** Семена — не постройка: плоский цветок в тонах сорта. */
const SEEDS: Partial<Record<BuildOption['icon'], string>> = {
  seeds: 'build-panel__lavender',
  buckwheatSeeds: 'build-panel__buckwheat',
}
</script>

<template>
  <div class="build-panel">
    <PanelHead title="Магазин" :sub="upgrades ? undefined : 'Постройки и семена'" @close="$emit('close')">
      <i class="game-icon game-icon--shop-dark" aria-hidden="true"></i>
    </PanelHead>

    <div v-if="upgrades && !picked" class="build-panel__tabs" role="tablist">
      <button role="tab" :aria-selected="tab === 'build'" @click="tab = 'build'">Постройки</button>
      <button role="tab" :aria-selected="tab === 'upgrades'" @click="tab = 'upgrades'">
        Улучшения
        <template v-if="affordable">· {{ affordable }}</template>
      </button>
    </div>

    <!-- Прокручивается только список: заголовок и вкладки остаются на месте. -->
    <div class="build-panel__body">
      <UpgradeList
        v-if="showUpgrades"
        :cards="upgrades!"
        :coins="coins"
        :ready="ready"
        @open="$emit('open', $event)"
        @buy="$emit('upgrade', $event)"
      />
      <template v-else>
        <RowButton
          v-for="option in open"
          :key="option.kind"
          :title="option.title"
          :text="option.locked ?? option.text"
          :price="option.price"
          :picked="picked === option.kind"
          :hint="hint === `row-${option.kind}`"
          :aria-pressed="picked === option.kind"
          :disabled="option.price === null || !!option.locked || short(option) > 0"
          @click="$emit('pick', option.kind)"
        >
          <img v-if="MODELS[option.icon]" :src="BUILDING_ICONS[MODELS[option.icon]!]" alt="" />
          <i v-else class="game-icon game-icon--flower" :class="SEEDS[option.icon]" aria-hidden="true"></i>
        </RowButton>

        <template v-for="group in choice ? [] : later" :key="group.at">
          <p class="build-panel__group">{{ lockedLabel ?? 'Наполнение банки' }} · {{ Math.round(group.at * 100) }}%</p>
          <RowButton
            v-for="option in group.options"
            :key="option.kind"
            class="build-panel__locked"
            :title="option.title"
            text=""
            :price="option.price"
            disabled
          >
            <img v-if="MODELS[option.icon]" :src="BUILDING_ICONS[MODELS[option.icon]!]" alt="" />
          </RowButton>
        </template>

        <template v-if="choice">
          <p class="game-panel__text">Место показано на карте. Нажмите на него или на кнопку ниже.</p>
          <button
            class="game-button game-button--build game-button--wide"
            :disabled="!ready || choice.price === null || coins < price"
            @click="$emit('confirm')"
          >
            Построить · {{ formatCoins(price) }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          </button>
        </template>
        <div v-else-if="allBuilt" class="build-panel__done">
          <span class="build-panel__done-badge"><i class="game-icon game-icon--star" aria-hidden="true"></i></span>
          <b v-if="noChapters">Всё построено!</b>
          <template v-else>
            <b>Все постройки главы готовы!</b>
            <p>Выполните задания главы — новые постройки откроются в следующей.</p>
            <button class="game-button game-button--plain" @click="$emit('goals')">Цели главы</button>
          </template>
        </div>
      </template>
    </div>
    <button v-if="choice" class="game-button game-button--plain" @click="$emit('close')">Отмена</button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
