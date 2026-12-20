<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { computed } from 'vue'
import { coins as formatCoins } from '../../view-models/blender-farm'
import type { BuildOption } from '../../services/blender-build'
import type { TutorialHint } from '../../view-models/blender-hint'
import RowButton from '../RowButton/RowButton.vue'
import UpgradeList from '../UpgradeList/UpgradeList.vue'
import { BUILDING_ICONS, type BuildingIcon } from '../../services/building-icons'
import { type UpgradeAction, type UpgradeCard } from '../../view-models/upgrade-offers'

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
  /** Новых построек больше не будет: история без глав или все главы пройдены. */
  noChapters?: boolean
  /** Насколько готова цель истории (0…1): прогресс до ближайшей группы закрытых построек. */
  goalFill?: number
  /** Чего цель — в подписи групп: «Доступно при 50% банки». */
  goalOf?: string
}>()
defineEmits<{
  pick: [kind: BuildOption['kind']]
  confirm: []
  close: []
  open: [action: UpgradeAction]
  upgrade: [action: UpgradeAction]
  goals: []
}>()

/** Раздел магазина; переключается кнопками «Постройки» и «Улучшения» над панелью. */
const tab = defineModel<'build' | 'upgrades'>('tab', { default: 'build' })
const showUpgrades = computed(() => tab.value === 'upgrades' && props.upgrades !== null && !props.picked)

const choice = computed(() => props.options.find((o) => o.kind === props.picked) ?? null)
const price = computed(() => choice.value?.price ?? 0)
/** Уже построенное в списке не показываем: остаётся то, что можно или скоро можно будет построить. */
const visible = computed(() => props.options.filter((o) => o.price !== null))
const allBuilt = computed(() => visible.value.length === 0)
/**
 * Доступные сейчас — сверху; закрытые до отметки банки — ниже, группами по отметкам: карта прогрессии.
 * Только две ближайшие отметки — магазин не вываливает всё содержимое истории заранее.
 */
const open = computed(() => visible.value.filter((o) => o.lockedAt === undefined))
const later = computed(() =>
  [...new Set(visible.value.flatMap((o) => (o.lockedAt === undefined ? [] : [o.lockedAt])))]
    .sort((a, b) => a - b)
    .slice(0, 2)
    .map((at) => ({ at, options: visible.value.filter((o) => o.lockedAt === at) })),
)
const percent = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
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
  melter: 'melter',
}
/** Новая постройка — её вид первого уровня, как она встанет на карту. */
const FIRST_LOOK: Partial<Record<BuildOption['kind'], string | undefined>> = {
  hive: lookIcon('hive', 'clover-1'),
  lavenderHive: lookIcon('hive', 'lavender-1'),
  buckwheatHive: lookIcon('hive', 'buckwheat-1'),
  flower: lookIcon('bed', 'clover-1'),
  lavenderBed: lookIcon('bed', 'lavender-1'),
  buckwheatBed: lookIcon('bed', 'buckwheat-1'),
  extractor: lookIcon('extractor', '1'),
  shop: lookIcon('shop', '1'),
}
const modelIcon = (o: BuildOption) => FIRST_LOOK[o.kind] ?? (MODELS[o.icon] && BUILDING_ICONS[MODELS[o.icon]!])
/** Семена — не постройка: плоский цветок в тонах сорта. */
const SEEDS: Partial<Record<BuildOption['icon'], string>> = {
  seeds: 'build-panel__lavender',
  buckwheatSeeds: 'build-panel__buckwheat',
}
</script>

<template>
  <div class="build-panel" :class="{ 'build-panel--picked': choice }">
    <!-- Заголовок панели — вкладки «Постройки» и «Улучшения» над ней (ShopBar). Прокручивается только список. -->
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
          :warning="!option.locked && short(option) > 0 ? `Не хватает ${formatCoins(short(option))}` : undefined"
          @click="$emit('pick', option.kind)"
        >
          <img v-if="modelIcon(option)" :src="modelIcon(option)" alt="" />
          <i v-else class="game-icon game-icon--flower" :class="SEEDS[option.icon]" aria-hidden="true"></i>
        </RowButton>

        <!-- три состояния: доступно; не хватает монет — подпись «Не хватает»; не открыто — пунктир, блёклая картинка и отметка -->
        <template v-for="(group, i) in choice ? [] : later" :key="group.at">
          <div class="build-panel__group">
            <p>
              Доступно при {{ Math.round(group.at * 100) }}% {{ goalOf ?? 'банки' }}
              <span v-if="i === 0 && goalFill !== undefined">
                {{ percent.format(Math.floor(goalFill * 1000) / 10) }}% / {{ Math.round(group.at * 100) }}%
              </span>
            </p>
            <span v-if="i === 0 && goalFill !== undefined" class="build-panel__group-bar">
              <span :style="{ width: `${Math.min(1, goalFill / group.at) * 100}%` }"></span>
            </span>
          </div>
          <RowButton
            v-for="option in group.options"
            :key="option.kind"
            class="build-panel__locked"
            :title="option.title"
            text=""
            :price="option.price"
            disabled
          >
            <img v-if="modelIcon(option)" :src="modelIcon(option)" alt="" />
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
        <div v-else-if="allBuilt" class="game-panel__empty">
          <span class="game-panel__empty-badge"><i class="game-icon game-icon--star" aria-hidden="true"></i></span>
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
