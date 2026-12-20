<script setup lang="ts">
import { useLocale } from '../../composables/useLocale'
import { BUILDING_HELP } from '../../services/building-help'
import type { StatuePartId } from '../../game/model/state'
import type { StatueView } from '../../view-models/statue-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import { GOODS_ICONS, PART_ICONS } from '../../services/goods-icons'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

/**
 * Карточка «Воскового шедевра»: этап, бруски из воскоплавки и детали статуи на выбор (улучшения — в панели
 * воскоплавки).
 * Статуя под покрывалом до самого конца; когда готовы все детали — «Снять покрывало».
 */
defineProps<{ statue: StatueView; coins: number; ready: boolean }>()
defineEmits<{
  pedestal: []
  workshop: []
  part: [id: StatuePartId]
  reveal: []
  finish: []
  close: []
}>()
const { t } = useLocale()
</script>

<template>
  <div class="statue-panel">
    <PanelHead :help="BUILDING_HELP.statue" :title="t('hive.statue.title')" :sub="statue.stage" @close="$emit('close')">
      <img :src="statue.revealed ? BUILDING_ICONS.statue : BUILDING_ICONS.veil" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <template v-if="statue.revealed">
        <p class="game-panel__advice">{{ t('hive.statue.revealed') }}</p>
        <button class="game-button game-button--primary game-button--wide" @click="$emit('finish')">
          {{ t('hive.statue.finish') }}
        </button>
      </template>
      <button
        v-else-if="statue.ready"
        class="game-button game-button--primary game-button--wide"
        @click="$emit('reveal')"
      >
        {{ t('hive.statue.reveal') }}
      </button>
      <RowButton
        v-else-if="!statue.pedestal"
        :title="t('hive.statue.pedestal')"
        :text="t('hive.statue.pedestalText')"
        :price="statue.pedestalPrice"
        :disabled="!ready || coins < statue.pedestalPrice"
        @click="$emit('pedestal')"
      >
        <img :src="BUILDING_ICONS.statue" alt="" class="statue-panel__icon" />
      </RowButton>

      <template v-if="statue.pedestal && !statue.ready && !statue.revealed">
        <div class="game-panel__chips" :title="t('hive.statue.barsTitle')">
          <div>
            <img :src="GOODS_ICONS.bar" alt="" />
            <b>{{ statue.bars }}</b>
            <small>{{ t('hive.statue.barsUnit') }}</small>
            <small class="is-trend">
              {{ statue.barsPerMin ? t('hive.income', { value: statue.barsPerMin }) : t('hive.statue.noComb') }}
            </small>
          </div>
        </div>
        <p v-if="!statue.workshop" class="game-panel__text">
          {{ t('hive.statue.noWorkshop') }}
        </p>
        <RowButton
          v-if="!statue.workshop && statue.workshopPrice !== null"
          :title="t('hive.statue.buildWorkshop')"
          :text="statue.workshopNext ?? ''"
          :price="statue.workshopPrice"
          :disabled="!ready || coins < statue.workshopPrice"
          @click="$emit('workshop')"
        >
          <img :src="BUILDING_ICONS.melter" alt="" class="statue-panel__icon" />
        </RowButton>

        <div class="statue-panel__progress">
          <h3 class="game-panel__label">
            {{ t('hive.statue.parts', { done: String(statue.done), total: String(statue.total) }) }}
          </h3>
          <span
            class="game-bar game-bar--thin"
            role="progressbar"
            :aria-label="t('hive.statue.partsLabel')"
            :aria-valuenow="statue.done"
            aria-valuemin="0"
            :aria-valuemax="statue.total"
          >
            <span class="game-bar__fill" :style="{ width: `${(statue.done / statue.total) * 100}%` }"></span>
          </span>
        </div>
        <ul class="statue-panel__parts">
          <li
            v-for="part in statue.parts"
            :key="part.id"
            class="game-panel__card game-panel__card--row"
            :class="{
              'game-panel__card--done': part.state === 'done',
              'game-panel__card--active': part.state === 'craft',
              'statue-panel__part--done': part.state === 'done',
              'statue-panel__part--locked': part.gated,
            }"
          >
            <img :src="PART_ICONS[part.id] ?? BUILDING_ICONS.veil" alt="" class="statue-panel__part-icon" />
            <span
              class="statue-panel__part-text"
              :class="{
                'statue-panel__part-text--locked': part.state === 'locked',
              }"
            >
              <b>{{ part.title }}</b>
              <small v-if="part.state === 'craft'">{{ part.note }}</small>
              <small v-else-if="part.state !== 'done'">
                {{
                  [
                    t('hive.statue.bars', { n: String(part.bars) }),
                    part.coins && t('hive.statue.coins', { n: String(part.coins) }),
                    part.note,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }}
              </small>
              <span
                v-if="part.state === 'craft'"
                class="game-bar game-bar--thin statue-panel__craft"
                aria-hidden="true"
              >
                <span class="game-bar__fill" :style="{ width: `${(part.progress ?? 0) * 100}%` }"></span>
              </span>
            </span>
            <button
              v-if="part.state === 'ready'"
              class="game-button game-button--primary game-button--small statue-panel__make"
              :disabled="!ready"
              @click="$emit('part', part.id)"
            >
              {{ t('hive.statue.make') }}
            </button>
            <i
              v-else-if="part.state === 'done'"
              class="game-icon game-icon--check statue-panel__check"
              aria-hidden="true"
            ></i>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
