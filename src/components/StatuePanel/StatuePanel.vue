<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import type { StatuePartId } from '../../game/model/state'
import type { StatueView } from '../../view-models/statue-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import PanelHead from '../PanelHead/PanelHead.vue'
import RowButton from '../RowButton/RowButton.vue'

/**
 * Карточка «Воскового шедевра»: этап, воск в мастерской, её уровень и детали статуи на выбор.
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
</script>

<template>
  <div class="statue-panel">
    <PanelHead :help="BUILDING_HELP.statue" title="Восковой шедевр" :sub="statue.stage" @close="$emit('close')">
      <img :src="statue.revealed ? BUILDING_ICONS.statue : BUILDING_ICONS.veil" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <template v-if="statue.revealed">
        <p class="game-panel__advice">Статуя открыта!</p>
        <button class="game-button game-button--primary game-button--wide" @click="$emit('finish')">
          Завершить сценарий
        </button>
      </template>
      <button
        v-else-if="statue.ready"
        class="game-button game-button--primary game-button--wide"
        @click="$emit('reveal')"
      >
        Снять покрывало
      </button>
      <RowButton
        v-else-if="!statue.pedestal"
        title="Заложить постамент"
        text="Основание для статуи у дома"
        :price="statue.pedestalPrice"
        :disabled="!ready || coins < statue.pedestalPrice"
        @click="$emit('pedestal')"
      >
        <img :src="BUILDING_ICONS.statue" alt="" class="statue-panel__icon" />
      </RowButton>

      <template v-if="statue.pedestal && !statue.ready && !statue.revealed">
        <div class="game-panel__stats">
          <div>
            <small>Соты в мастерской</small>
            <b>{{ statue.raw }}</b>
          </div>
          <div class="is-accent">
            <small>Чистый воск</small>
            <b>{{ statue.wax }}</b>
          </div>
        </div>
        <p class="game-panel__text">
          <template v-if="statue.workshop">
            Мастерская ур. {{ statue.workshop }} плавит до {{ statue.meltPerMin }} воска в минуту
          </template>
          <template v-else>Соты копятся в ульях и при сборе мёда идут в мастерскую — постройте её.</template>
        </p>
        <RowButton
          v-if="statue.workshopPrice !== null"
          :title="statue.workshop ? `Мастерская ур. ${statue.workshop + 1}` : 'Построить мастерскую'"
          :text="statue.workshopNext ?? ''"
          :price="statue.workshopPrice"
          :disabled="!ready || coins < statue.workshopPrice"
          @click="$emit('workshop')"
        >
          <img :src="BUILDING_ICONS.workshop" alt="" class="statue-panel__icon" />
        </RowButton>

        <div v-if="statue.craft" class="game-panel__card game-panel__card--active">
          <h3>Лепится: {{ statue.craft.title }}</h3>
          <span class="game-bar game-bar--thin" aria-hidden="true">
            <span class="game-bar__fill" :style="{ width: `${statue.craft.progress * 100}%` }"></span>
          </span>
        </div>

        <h3 class="game-panel__label">Детали · {{ statue.done }} / {{ statue.total }}</h3>
        <ul class="statue-panel__parts">
          <li
            v-for="part in statue.parts"
            :key="part.id"
            class="game-panel__card game-panel__card--row"
            :class="{
              'game-panel__card--done': part.state === 'done',
              'game-panel__card--active': part.state === 'craft',
            }"
          >
            <span
              class="statue-panel__part-text"
              :class="{
                'statue-panel__part-text--locked': part.state === 'locked',
              }"
            >
              <b>{{ part.title }}</b>
              <small>
                {{ part.wax }} воска
                <template v-if="part.coins">· {{ part.coins }} монет</template>
                · {{ part.note }}
              </small>
            </span>
            <button
              v-if="part.state === 'ready'"
              class="game-button game-button--primary game-button--small"
              :disabled="!ready"
              @click="$emit('part', part.id)"
            >
              Лепить
            </button>
            <i v-else-if="part.state === 'done'" class="game-icon game-icon--check" aria-hidden="true"></i>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
