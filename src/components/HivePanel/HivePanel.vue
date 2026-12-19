<script setup lang="ts">
import { lookIcon } from '../../services/look-icons'
import { hiveKey } from '../../game/model/look-keys'
import { BUILDING_HELP } from '../../services/building-help'
import { computed } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { perMinute, type FarmView } from '../../view-models/blender-farm'
import type { TutorialHint } from '../../view-models/blender-hint'
import type { HiveSpec } from '../../game/model/state'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'
import { hiveUpgradeStats } from '../../view-models/upgrade-offers'

const props = withDefaults(
  defineProps<{
    farm: FarmView
    bedBuilt: boolean
    ready: boolean
    hint: TutorialHint
    closable?: boolean
    /** Уровень улья закрыт отметкой цели истории: «Откроется на 25% банки». */
    locked?: string | null
  }>(),
  { closable: true },
)
defineEmits<{
  harvest: []
  bee: []
  upgrade: []
  flower: []
  spec: [spec: HiveSpec | null]
  close: []
}>()
/** «Восковой шедевр»: направление улья — выбор между монетами и материалом для статуи. */
const SPECS: { id: HiveSpec | null; title: string; text: string }[] = [
  { id: 'honey', title: 'Мёд', text: 'дороже мёд, мало сот' },
  { id: null, title: 'Поровну', text: 'мёд и соты' },
  { id: 'wax', title: 'Воск', text: 'много сот, мёд дешевле' },
]

const pips = computed(() => ({
  level: props.farm.level,
  max: props.farm.levelMax,
  label: 'Уровень',
  hint: 'Новый уровень добавляет места для пчёл и ускоряет переработку',
}))
const full = computed(() => props.farm.crew >= props.farm.crewMax)
/** Улей на максимуме и полон: улучшать нечего — раздел скрыт. */
const done = computed(() => full.value && props.farm.hiveUpgrade === null)
const nectarText = computed(() => {
  const text = `Нектар ${props.farm.nectar}/${props.farm.nectarMax}`
  return props.farm.reserved ? `${text} · ещё ${props.farm.reserved} в пути` : text
})
const upgradeText = computed(() => hiveUpgradeStats(props.farm).join('\n'))
</script>

<template>
  <div class="hive-panel">
    <PanelHead
      :title="`Улей ${farm.hiveNumber}`"
      :help="BUILDING_HELP.hive"
      :sub="farm.honeyName"
      :pips="pips"
      :closable="closable"
      @close="$emit('close')"
    >
      <img
        :src="lookIcon('hive', hiveKey({ variety: farm.hiveVariety, level: farm.level })) ?? BUILDING_ICONS.hive"
        alt=""
      />
    </PanelHead>
    <div class="game-panel__scroll">
      <div class="game-panel__chips">
        <div>
          <i class="game-icon game-icon--bee" aria-hidden="true"></i>
          <b>{{ farm.crew }}</b>
          <small>/ {{ farm.crewMax }} пчёл</small>
        </div>
        <div v-if="farm.crew && farm.shopOwned" title="Мёда в минуту — по самому узкому месту улья">
          <i class="game-icon game-icon--jar" aria-hidden="true"></i>
          <b>{{ perMinute(farm.honeyPerMin) }}</b>
          <small>мёда/мин</small>
        </div>
        <div v-if="!farm.shopOwned">
          <i class="game-icon game-icon--jar" aria-hidden="true"></i>
          <b>{{ farm.honey }}</b>
          <small>/ {{ farm.honeyMax }} мёда</small>
        </div>
        <div v-if="farm.combMax">
          <i class="game-icon game-icon--box" aria-hidden="true"></i>
          <b>{{ farm.comb }}</b>
          <small>/ {{ farm.combMax }} сот</small>
        </div>
      </div>
      <template v-if="farm.combMax">
        <h3 class="game-panel__label">Направление улья</h3>
        <div class="game-panel__segmented" role="radiogroup" aria-label="Направление улья">
          <button
            v-for="s in SPECS"
            :key="s.title"
            :class="{ 'is-on': farm.spec === s.id }"
            role="radio"
            :aria-checked="farm.spec === s.id"
            @click="$emit('spec', s.id)"
          >
            <b>{{ s.title }}</b>
            <small>{{ s.text }}</small>
          </button>
        </div>
      </template>

      <div class="game-panel__meter">
        <i class="game-icon game-icon--drop" aria-hidden="true"></i>
        <div
          class="game-bar game-bar--nectar"
          role="progressbar"
          aria-label="Нектар"
          :aria-valuenow="farm.nectar"
          :aria-valuemax="farm.nectarMax"
          aria-valuemin="0"
        >
          <span class="game-bar__fill" :style="{ width: `${(farm.nectar / farm.nectarMax) * 100}%` }"></span>
          <span class="game-bar__text">{{ nectarText }}</span>
        </div>
      </div>
      <div class="game-panel__meter">
        <i class="game-icon game-icon--jar" aria-hidden="true"></i>
        <div
          class="game-bar game-bar--honey"
          role="progressbar"
          aria-label="Переработка нектара"
          :aria-valuenow="Math.round((farm.processing ?? 0) * 100)"
          aria-valuemax="100"
          aria-valuemin="0"
        >
          <span class="game-bar__fill" :style="{ width: `${(farm.processing ?? 0) * 100}%` }"></span>
          <span class="game-bar__text">{{ farm.processing === null ? 'Ждём нектар' : 'Переработка в мёд' }}</span>
        </div>
      </div>

      <button
        v-if="!farm.shopOwned"
        class="game-button game-button--primary game-button--wide"
        :class="{ 'game-button--hint': hint === 'harvest' }"
        :disabled="!ready || farm.honey === 0"
        @click="$emit('harvest')"
      >
        {{ farm.honeyReserved || (farm.jar && !farm.wax) ? 'Собрать мёд' : 'Продать мёд' }}
        <span v-if="farm.honeyValue > 0">
          +{{ farm.honeyValue }}
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
        </span>
        <span v-if="farm.honeyToJar > 0">
          +{{ farm.honeyToJar }}
          <i class="game-icon game-icon--jar" aria-hidden="true"></i>
        </span>
      </button>
      <p v-if="farm.honeyReserved" class="game-panel__text">В заказ уйдёт: {{ farm.honeyReserved }}</p>

      <p v-if="farm.shortAdvice && !farm.jar" class="game-panel__advice" :title="farm.advice">
        {{ farm.shortAdvice }}
        <button v-if="farm.bedLimited" class="hive-panel__link" @click="$emit('flower')">
          {{ bedBuilt ? 'К цветнику' : 'Построить' }} →
        </button>
      </p>

      <h3 v-if="!done" class="game-panel__label">Улучшения</h3>
      <RowButton
        v-if="!done"
        title="Добавить пчелу"
        :text="full ? 'Улей полон' : `Сборщиц: ${farm.crew} → ${farm.crew + 1}`"
        :price="farm.beePrice"
        :show-price="!full"
        :hint="hint === 'bee'"
        :disabled="!ready || full || farm.coins < farm.beePrice"
        @click="$emit('bee')"
      >
        <i class="game-icon game-icon--bee" aria-hidden="true"></i>
      </RowButton>
      <RowButton
        v-if="farm.hiveUpgrade !== null"
        :title="`Уровень ${farm.level + 1}`"
        :text="locked ?? upgradeText"
        :price="farm.hiveUpgrade"
        :hint="hint === 'upgrade' && !locked"
        :disabled="!ready || !!locked || farm.coins < farm.hiveUpgrade"
        @click="$emit('upgrade')"
      >
        <i class="game-icon game-icon--box" aria-hidden="true"></i>
      </RowButton>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
