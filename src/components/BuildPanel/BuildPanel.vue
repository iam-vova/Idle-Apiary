<script setup lang="ts">
import { computed } from 'vue'
import hiveIcon from '../../assets/blender/buildings/hive-pilot.png'
import type { TutorialHint } from '../../view-models/blender-hint'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

type BuildKind = 'hive' | 'flower' | 'board'
const props = defineProps<{
  /** Свободные монеты. */
  coins: number
  prices: Record<BuildKind, number>
  /** Какая постройка сейчас размещается; `null` — выбор ещё не сделан. */
  picked: BuildKind | null
  hiveCount: number
  /** Вместимость нового улья — для подписи. */
  hiveBees: number
  /** Мест под ульи больше нет. */
  hivesBuilt: boolean
  bedBuilt: boolean
  board: 'none' | 'pending' | 'owned'
  ready: boolean
  hint: TutorialHint
}>()
defineEmits<{ pick: [kind: BuildKind]; confirm: []; close: [] }>()

const price = computed(() => (props.picked ? props.prices[props.picked] : 0))
const unavailable = computed(
  () =>
    (props.picked === 'hive' && props.hivesBuilt) ||
    (props.picked === 'flower' && props.bedBuilt) ||
    (props.picked === 'board' && props.board !== 'none'),
)
const boardText = computed(
  () => ({ none: 'Заказы жителей долины', pending: 'Устанавливается', owned: 'Уже построена' })[props.board],
)
</script>

<template>
  <div class="build-panel">
    <PanelHead title="Стройка" sub="Выберите постройку" @close="$emit('close')">
      <i class="game-icon game-icon--hammer-dark" aria-hidden="true"></i>
    </PanelHead>

    <RowButton
      :title="hiveCount ? 'Второй улей' : 'Улей'"
      :text="hivesBuilt ? 'Оба улья построены' : `Дом для пчёл, до ${hiveBees} пчёл`"
      :price="hivesBuilt ? null : prices.hive"
      :picked="picked === 'hive'"
      :hint="hint === 'row-hive'"
      :aria-pressed="picked === 'hive'"
      :disabled="hivesBuilt"
      @click="$emit('pick', 'hive')"
    >
      <img :src="hiveIcon" alt="" />
    </RowButton>
    <RowButton
      title="Цветник"
      :text="bedBuilt ? 'Уже разбит' : 'Клевер: нектар для пчёл'"
      :price="bedBuilt ? null : prices.flower"
      :picked="picked === 'flower'"
      :hint="hint === 'row-flower'"
      :aria-pressed="picked === 'flower'"
      :disabled="bedBuilt"
      @click="$emit('pick', 'flower')"
    >
      <i class="game-icon game-icon--flower" aria-hidden="true"></i>
    </RowButton>
    <RowButton
      title="Доска объявлений"
      :text="boardText"
      :price="board === 'owned' ? null : prices.board"
      :picked="picked === 'board'"
      :hint="hint === 'row-board'"
      :aria-pressed="picked === 'board'"
      :disabled="board !== 'none'"
      @click="$emit('pick', 'board')"
    >
      <i class="game-icon game-icon--board" aria-hidden="true"></i>
    </RowButton>

    <template v-if="picked">
      <p class="game-panel__text">Место показано на карте. Нажмите на него или на кнопку ниже.</p>
      <button
        class="game-button game-button--build game-button--wide"
        :disabled="!ready || unavailable || coins < price"
        @click="$emit('confirm')"
      >
        Построить · {{ price }}
        <i class="game-icon game-icon--coin" aria-hidden="true"></i>
      </button>
      <p v-if="coins < price" class="game-panel__warning">Не хватает {{ price - coins }} монет</p>
    </template>
    <p v-else-if="hivesBuilt && bedBuilt && board !== 'none'" class="game-panel__text">В этой главе всё построено.</p>
    <button class="game-button game-button--plain" @click="$emit('close')">{{ picked ? 'Отмена' : 'Закрыть' }}</button>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
