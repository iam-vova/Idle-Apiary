<script setup lang="ts">
import { computed, ref } from 'vue'
import hiveIcon from '../../assets/blender/buildings/hive-pilot.png'
import type { BuildOption } from '../../services/blender-build'
import type { TutorialHint } from '../../view-models/blender-hint'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import UpgradeList from '../UpgradeList/UpgradeList.vue'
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
/** Сколько монет не хватает; 0 — хватает. Пока не хватает, постройку не выбрать. */
const short = (o: BuildOption) => Math.max(0, (o.price ?? 0) - props.coins)
const ICONS: Record<BuildOption['icon'], string> = {
  hive: '',
  flower: 'flower',
  lavender: 'flower',
  seeds: 'flower',
  board: 'board',
  well: 'drop',
  buckwheat: 'flower',
  extractor: 'jar',
  shop: 'box',
  festival: 'star',
}
/** Цветы сортов — тот же значок в своих тонах. */
const TINT: Partial<Record<BuildOption['icon'], string>> = {
  lavender: 'build-panel__lavender',
  seeds: 'build-panel__lavender',
  buckwheat: 'build-panel__buckwheat',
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
          v-for="option in visible"
          :key="option.kind"
          :title="option.title"
          :text="option.locked ?? (short(option) ? `Не хватает ${short(option)} монет` : option.text)"
          :price="option.price"
          :picked="picked === option.kind"
          :hint="hint === `row-${option.kind}`"
          :aria-pressed="picked === option.kind"
          :disabled="option.price === null || !!option.locked || short(option) > 0"
          @click="$emit('pick', option.kind)"
        >
          <img v-if="option.icon === 'hive'" :src="hiveIcon" alt="" />
          <i
            v-else
            class="game-icon"
            :class="[`game-icon--${ICONS[option.icon]}`, TINT[option.icon]]"
            aria-hidden="true"
          ></i>
        </RowButton>

        <template v-if="choice">
          <p class="game-panel__text">Место показано на карте. Нажмите на него или на кнопку ниже.</p>
          <button
            class="game-button game-button--build game-button--wide"
            :disabled="!ready || choice.price === null || coins < price"
            @click="$emit('confirm')"
          >
            Построить · {{ price }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          </button>
          <p v-if="coins < price" class="game-panel__warning">Не хватает {{ price - coins }} монет</p>
        </template>
        <div v-else-if="allBuilt" class="build-panel__done">
          <span class="build-panel__done-badge"><i class="game-icon game-icon--star" aria-hidden="true"></i></span>
          <b>Все постройки главы готовы!</b>
          <p>Выполните задания главы — новые постройки откроются в следующей.</p>
          <button class="game-button game-button--plain" @click="$emit('goals')">Цели главы</button>
        </div>
      </template>
    </div>
    <button v-if="choice" class="game-button game-button--plain" @click="$emit('close')">Отмена</button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
