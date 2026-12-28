<script setup lang="ts">
import { needText } from '../../view-models/errors'
import type { Guest } from '../../game/model/glade'
import { portrait as guestPortrait } from '../../services/glade-art'
import peony from '../../assets/glade/peony.webp'
import { lookIcon } from '../../services/look-icons'
import { hiveKey } from '../../game/model/look-keys'
import { BUILDING_HELP } from '../../services/building-help'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { BUILDING_ICONS } from '../../services/building-icons'
import { perMinute, type FarmView } from '../../view-models/blender-farm'
import type { TutorialHint } from '../../view-models/blender-hint'
import PanelHead from '../../ui/PanelHead/PanelHead.vue'
import RowButton from '../../ui/RowButton/RowButton.vue'
import { hiveChips, hiveUpgradeStats } from '../../view-models/upgrade-offers'
import { useLocale } from '../../composables/useLocale'
import { BOOK_BEES, type BeeKind } from '../../view-models/bee-book'
import type { HiveLook } from '../../view-models/hive-looks'
import GameBar from '../../ui/GameBar/GameBar.vue'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

const props = withDefaults(
  defineProps<{
    farm: FarmView
    guest?: Guest
    look?: HiveLook
    available: readonly BeeKind[]
    bedBuilt: boolean
    ready: boolean
    hint: TutorialHint
    closable?: boolean
    /** Уровень улья закрыт отметкой цели истории: «Откроется на 25% банки». */
    locked?: string | null
  }>(),
  { closable: true },
)
const emit = defineEmits<{
  look: [kind: BeeKind | null]
  glade: []
  harvest: []
  bee: []
  upgrade: []
  flower: []
  close: []
}>()
const { t } = useLocale()
const beeName = (kind: BeeKind) => t(`misc.book.bees.${kind}.name`)
const portrait = computed(() => {
  const slot = BOOK_BEES.indexOf(props.look?.kind ?? 'common')
  return `${((slot % 4) * 100) / 3}% ${slot < 4 ? 0 : 100}%`
})
function choose(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const kind = props.available.find((k) => k === value)
  if (kind || !value) emit('look', kind ?? null)
}
const pips = computed(() => ({
  level: props.farm.level,
  max: props.farm.levelMax,
  label: t('hive.level'),
  hint: t('hive.panel.levelHint'),
}))
/** Мёд продаётся вручную: лавки ещё нет или в ней включена ручная продажа — в улье запас и кнопка «Продать». */
const handSale = computed(() => !props.farm.shopOwned || props.farm.shopManual)
const full = computed(() => props.farm.crew >= props.farm.crewMax)
/** Улей на максимуме и полон: улучшать нечего — раздел скрыт. */
const done = computed(() => full.value && props.farm.hiveUpgrade === null)
const nectarText = computed(() =>
  t('hive.panel.nectarValue', { value: String(props.farm.nectar), max: String(props.farm.nectarMax) }),
)
const upgradeText = computed(() => hiveUpgradeStats(props.farm).join('\n'))
/**
 * Совет держится на экране не меньше ADVICE_HOLD_MS: узкое место пасеки меняется каждые несколько секунд
 * (нектар — мёд — пчёлы), и совет мигал. Новый совет показывается, только когда прежний провисел срок.
 */
const ADVICE_HOLD_MS = 10_000
const adviceNow = () => ({
  short: props.farm.shortAdvice,
  full: props.farm.advice,
  bed: props.farm.bedLimited,
})
const advice = ref(adviceNow())
let adviceAt = performance.now(),
  adviceTimer: ReturnType<typeof setTimeout> | undefined
function refreshAdvice() {
  clearTimeout(adviceTimer)
  const next = adviceNow()
  if (next.short === advice.value.short) return
  // совет пропал (проблема решена) — убираем сразу; смена одного совета на другой — после срока
  const wait = next.short ? ADVICE_HOLD_MS - (performance.now() - adviceAt) : 0
  if (wait > 0 && advice.value.short) {
    adviceTimer = setTimeout(refreshAdvice, wait)
    return
  }
  advice.value = next
  adviceAt = performance.now()
}
watch(() => props.farm.shortAdvice, refreshAdvice)
// другой улей — его совет сразу
watch(
  () => props.farm.hiveId,
  () => {
    clearTimeout(adviceTimer)
    advice.value = adviceNow()
    adviceAt = performance.now()
  },
)
onBeforeUnmount(() => clearTimeout(adviceTimer))
</script>

<template>
  <div class="hive-panel">
    <PanelHead
      :title="t('hive.panel.title', { n: String(farm.hiveNumber) })"
      :help="BUILDING_HELP.hive"
      :sub="t(`hive.varieties.${farm.hiveVariety}.honey`)"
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
        <div :title="t('hive.panel.beesTitle')">
          <GameIcon name="bee" />
          <b>{{ farm.crew }}</b>
          <small>{{ t('hive.panel.beesOf', { max: String(farm.crewMax) }) }}</small>
        </div>
        <div v-if="farm.crew && !handSale" :title="t('hive.panel.rateTitle')">
          <GameIcon :name="`honey-${farm.hiveVariety}`" />
          <b>{{ perMinute(farm.honeyPerMin) }}</b>
          <small>{{ t('hive.panel.rateUnit') }}</small>
        </div>
        <div v-if="handSale" :title="t('hive.panel.honeyTitle')">
          <GameIcon :name="`honey-${farm.hiveVariety}`" />
          <b>{{ farm.honey }}</b>
          <small>{{ t('hive.panel.honeyOf', { max: String(farm.honeyMax) }) }}</small>
        </div>
      </div>

      <div class="hive-panel__meters">
        <div class="game-panel__meter">
          <GameIcon name="drop" />
          <GameBar
            nectar
            :value="farm.nectar / farm.nectarMax"
            role="progressbar"
            :aria-label="t('hive.panel.nectar')"
            :aria-valuenow="farm.nectar"
            :aria-valuemax="farm.nectarMax"
            aria-valuemin="0"
          >
            <template #text>
              {{ nectarText }}
              <span v-if="farm.reserved" class="hive-panel__more">
                {{ t('hive.panel.nectarOnWay', { n: String(farm.reserved) }) }}
              </span>
            </template>
          </GameBar>
        </div>
        <div class="game-panel__meter">
          <GameIcon :name="`honey-${farm.hiveVariety}`" />
          <GameBar
            honey
            :value="farm.processing ?? 0"
            :text="farm.processing === null ? t('hive.panel.waitingNectar') : t('hive.panel.processing')"
            role="progressbar"
            :aria-label="t('hive.panel.processingLabel')"
            :aria-valuenow="Math.round((farm.processing ?? 0) * 100)"
            aria-valuemax="100"
            aria-valuemin="0"
          ></GameBar>
        </div>
      </div>

      <GameButton
        primary
        wide
        :hint="hint === 'harvest'"
        v-if="handSale"
        :disabled="!ready || farm.honey === 0"
        @click="$emit('harvest')"
      >
        {{ farm.honeyReserved || (farm.jar && !farm.wax) ? t('hive.panel.collect') : t('hive.panel.sell') }}
        <span v-if="farm.honeyValue > 0">
          <GameIcon name="coin" />
          +{{ farm.honeyValue }}
        </span>
        <span v-if="farm.honeyToJar > 0">
          +{{ farm.honeyToJar }}
          <GameIcon :name="`honey-${farm.hiveVariety}`" />
        </span>
      </GameButton>
      <p v-if="farm.honeyReserved" class="game-panel__text">
        {{ t('hive.panel.toOrder', { n: String(farm.honeyReserved) }) }}
      </p>

      <p v-if="advice.short && !farm.jar" class="game-panel__advice hive-panel__advice" :title="advice.full">
        {{ advice.short }}
        <button v-if="advice.bed" class="hive-panel__link" @click="$emit('flower')">
          {{ bedBuilt ? t('hive.panel.toBed') : t('hive.panel.build') }} →
        </button>
      </p>

      <h3 v-if="!done" class="game-panel__label">{{ t('hive.upgrades') }}</h3>
      <RowButton
        v-if="!done"
        :title="t('hive.panel.addBee')"
        :text="
          full ? t('hive.panel.full') : t('hive.panel.crew', { from: String(farm.crew), to: String(farm.crew + 1) })
        "
        :price="farm.beePrice"
        :show-price="!full"
        :warning="farm.beeNeedsBed && !full ? needText(farm.beeNeedsBed) : undefined"
        :hint="hint === 'bee' && !farm.beeNeedsBed"
        :disabled="!ready || full || farm.beeNeedsBed || farm.coins < farm.beePrice"
        @click="$emit('bee')"
      >
        <GameIcon name="up-bee" />
      </RowButton>
      <RowButton
        v-if="farm.hiveUpgrade !== null"
        :title="t('hive.panel.nextLevel', { n: String(farm.level + 1) })"
        :text="locked ?? upgradeText"
        :chips="locked ? undefined : hiveChips(farm)"
        :price="farm.hiveUpgrade"
        :locked="!!locked"
        :warning="farm.hiveUpgradeBlock && !locked ? needText(farm.hiveUpgradeBlock) : undefined"
        :hint="hint === 'upgrade' && !locked && !farm.hiveUpgradeBlock"
        :disabled="!ready || !!locked || !!farm.hiveUpgradeBlock || farm.coins < farm.hiveUpgrade"
        @click="$emit('upgrade')"
      >
        <GameIcon name="up-hive" />
      </RowButton>
      <label v-if="look && available.length > 1" class="hive-panel__look">
        <span class="hive-panel__portrait" aria-hidden="true" :style="{ backgroundPosition: portrait }"></span>
        <span>
          <b>{{ t('misc.book.look') }}</b>
          <small>{{ look.choice ? beeName(look.kind) : `${t('misc.book.autoLook')} · ${beeName(look.auto)}` }}</small>
        </span>
        <select :aria-label="t('misc.book.look')" :value="look.choice ?? ''" @change="choose">
          <option value="">{{ t('misc.book.autoLook') }} · {{ beeName(look.auto) }}</option>
          <option v-for="kind in available" :key="kind" :value="kind">{{ beeName(kind) }}</option>
        </select>
      </label>
      <button v-if="farm.crew > 0" class="hive-panel__guest" @click="$emit('glade')">
        <img :src="guest ? guestPortrait(guest) : peony" alt="" />
        <span>
          <b>{{ t('glade.bonus') }}</b>
          <small>{{ guest ? t(`glade.${guest}`) : t('glade.title') }}</small>
        </span>
        <b>›</b>
      </button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
