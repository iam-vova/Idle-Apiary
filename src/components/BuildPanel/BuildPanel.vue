<script setup lang="ts">
import { computed } from 'vue'
import hiveIcon from '../../assets/blender/buildings/hive-pilot.png'
import type { BuildOption } from '../../services/blender-build'
import type { TutorialHint } from '../../view-models/blender-hint'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

const props = defineProps<{
  options: BuildOption[]
  /** Свободные монеты. */
  coins: number
  /** Какая постройка сейчас размещается; null — выбор ещё не сделан. */
  picked: BuildOption['kind'] | null
  ready: boolean
  hint: TutorialHint
}>()
defineEmits<{ pick: [kind: BuildOption['kind']]; confirm: []; close: [] }>()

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
    <PanelHead title="Стройка" sub="Выберите постройку" @close="$emit('close')">
      <i class="game-icon game-icon--hammer-dark" aria-hidden="true"></i>
    </PanelHead>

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
    <p v-else-if="allBuilt" class="game-panel__text">В этой главе всё построено.</p>
    <button class="game-button game-button--plain" @click="$emit('close')">{{ choice ? 'Отмена' : 'Закрыть' }}</button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
