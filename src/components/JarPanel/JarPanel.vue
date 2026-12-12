<script setup lang="ts">
import { JAR_RULES } from '../../game/slice/jar'
import { coins, perMinute } from '../../view-models/blender-farm'
import { JAR_MILESTONES, type JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import PanelHead from '../PanelHead/PanelHead.vue'

/**
 * Карточка цели. Банка: распределение мёда между продажей и банкой — главная развилка сценария, мёд из банки
 * назад не вернуть. Статуя: воск копится сам со сваренного мёда, весь мёд продаётся.
 */
defineProps<{ jar: JarView }>()
defineEmits<{ share: [value: number]; finish: []; close: [] }>()
</script>

<template>
  <div class="jar-panel">
    <PanelHead
      :title="jar.statue ? 'Восковая статуя' : 'Большая банка'"
      :sub="jar.statue ? `Воск ${jar.filled} / ${jar.target}` : `Наполнено ${jar.filled} / ${jar.target}`"
      @close="$emit('close')"
    >
      <img :src="jar.statue ? BUILDING_ICONS.statue : BUILDING_ICONS.jar" alt="" />
    </PanelHead>

    <div class="jar-panel__bar" aria-hidden="true">
      <i :style="{ width: `${jar.fill * 100}%` }"></i>
      <span v-for="m in JAR_MILESTONES" :key="m.at" :style="{ left: `${m.at * 100}%` }"></span>
    </div>

    <p v-if="jar.next && !jar.done" class="game-panel__advice jar-panel__next">
      <small>Следующее открытие · {{ jar.next.at * 100 }}%</small>
      {{ jar.next.text[0]!.toUpperCase() + jar.next.text.slice(1) }}
    </p>

    <template v-if="jar.done">
      <p class="game-panel__advice">{{ jar.statue ? 'Статуя готова!' : 'Банка наполнена!' }}</p>
      <button class="game-button game-button--build game-button--wide" @click="$emit('finish')">
        Завершить сценарий
      </button>
    </template>
    <div v-else-if="jar.statue" class="jar-panel__flows">
      <div class="jar-panel__flow">
        <small>Мёд на продажу</small>
        <b>
          +{{ coins(jar.coinsPerMin) }}
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          /мин
        </b>
      </div>
      <div class="jar-panel__flow jar-panel__flow--jar">
        <small>Воск со сваренного мёда</small>
        <b>+{{ perMinute(jar.waxPerMin) }} воска/мин</b>
      </div>
    </div>
    <template v-else>
      <p class="jar-panel__label">Доля мёда в банку</p>
      <div class="jar-panel__shares" role="radiogroup" aria-label="Доля мёда в банку">
        <button
          v-for="value in JAR_RULES.shares"
          :key="value"
          class="jar-panel__share"
          :class="{ 'jar-panel__share--on': jar.share === value }"
          role="radio"
          :aria-checked="jar.share === value"
          @click="$emit('share', value)"
        >
          {{ value * 100 }}%
        </button>
      </div>

      <div class="jar-panel__flows">
        <div class="jar-panel__flow">
          <small>На продажу · {{ (1 - jar.share) * 100 }}%</small>
          <b>
            +{{ coins(jar.coinsPerMin) }}
            <i class="game-icon game-icon--coin" aria-hidden="true"></i>
            /мин
          </b>
        </div>
        <div class="jar-panel__flow jar-panel__flow--jar">
          <small>В банку · {{ jar.share * 100 }}%</small>
          <b>+{{ perMinute(jar.toJarPerMin) }} мёда/мин</b>
        </div>
      </div>
    </template>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
