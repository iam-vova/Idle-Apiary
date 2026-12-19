<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { JAR_RULES } from '../../game/slice/jar'
import { coins, perMinute } from '../../view-models/blender-farm'
import { JAR_MILESTONES, type JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import PanelHead from '../PanelHead/PanelHead.vue'

/**
 * Карточка большой банки: распределение мёда между продажей и банкой — главная развилка сценария.
 * Мёд, отправленный в банку, назад не вернуть.
 */
defineProps<{ jar: JarView }>()
defineEmits<{ share: [value: number]; finish: []; close: [] }>()
</script>

<template>
  <div class="jar-panel">
    <PanelHead
      :help="BUILDING_HELP.jar"
      title="Большая банка"
      :sub="`Наполнено ${Math.floor(jar.fill * 100)}%`"
      @close="$emit('close')"
    >
      <img :src="BUILDING_ICONS.jar" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <div
        class="game-bar jar-panel__bar"
        role="progressbar"
        aria-label="Мёда в банке"
        :aria-valuenow="jar.filled"
        aria-valuemin="0"
        :aria-valuemax="jar.target"
      >
        <span class="game-bar__fill" :style="{ width: `${jar.fill * 100}%` }"></span>
        <i v-for="m in JAR_MILESTONES" :key="m.at" :style="{ left: `${m.at * 100}%` }"></i>
        <span class="game-bar__text">{{ jar.filled }} / {{ jar.target }}</span>
      </div>

      <p v-if="jar.next && !jar.done" class="game-panel__advice jar-panel__next">
        <small>Следующее открытие · {{ jar.next.at * 100 }}%</small>
        {{ jar.next.text[0]!.toUpperCase() + jar.next.text.slice(1) }}
      </p>

      <template v-if="jar.done">
        <p class="game-panel__advice">Банка наполнена!</p>
        <button class="game-button game-button--build game-button--wide" @click="$emit('finish')">
          Завершить сценарий
        </button>
      </template>
      <template v-else>
        <h3 class="game-panel__label">Доля мёда в банку</h3>
        <div class="game-panel__segmented" role="radiogroup" aria-label="Доля мёда в банку">
          <button
            v-for="value in JAR_RULES.shares"
            :key="value"
            :class="{ 'is-on': jar.share === value }"
            role="radio"
            :aria-checked="jar.share === value"
            @click="$emit('share', value)"
          >
            {{ value * 100 }}%
          </button>
        </div>

        <div class="game-panel__stats">
          <div>
            <small>На продажу · {{ (1 - jar.share) * 100 }}%</small>
            <b>
              +{{ coins(jar.coinsPerMin) }}
              <i class="game-icon game-icon--coin" aria-hidden="true"></i>
              /мин
            </b>
          </div>
          <div class="is-accent">
            <small>В банку · {{ jar.share * 100 }}%</small>
            <b>
              +{{ perMinute(jar.toJarPerMin) }}
              <i class="game-icon game-icon--jar" aria-hidden="true"></i>
              /мин
            </b>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
