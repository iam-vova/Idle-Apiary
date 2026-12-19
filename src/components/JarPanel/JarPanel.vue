<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { JAR_RULES } from '../../game/slice/jar'
import { coins, perMinute } from '../../view-models/blender-farm'
import { computed } from 'vue'
import { JAR_MILESTONES, jarUnlockItems, type JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import { lookIcon } from '../../services/look-icons'
import PanelHead from '../PanelHead/PanelHead.vue'

/**
 * Карточка большой банки: распределение мёда между продажей и банкой — главная развилка сценария.
 * Мёд, отправленный в банку, назад не вернуть.
 */
const props = defineProps<{ jar: JarView }>()
defineEmits<{ share: [value: number]; finish: []; close: [] }>()
const nextItems = computed(() => (props.jar.next ? jarUnlockItems(props.jar.next.at) : []))
/** «~2 мин», «~1 ч 5 мин»: сколько копить до следующей отметки при текущей доле. */
const nextIn = computed(() => {
  const min = props.jar.nextInMin
  if (min === null) return ''
  // темп меняется — точнее минут не обещаем
  const m = Math.round(min)
  if (m < 1) return 'меньше минуты'
  if (m < 60) return `~${m} мин`
  return `~${Math.floor(m / 60)} ч ${m % 60} мин`
})
</script>

<template>
  <div class="jar-panel">
    <PanelHead :help="BUILDING_HELP.jar" title="Большая банка" @close="$emit('close')">
      <img :src="BUILDING_ICONS.jar" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <div class="jar-panel__progress">
        <b>{{ jar.filled }} / {{ jar.target }}</b>
        <span>· {{ Math.floor(jar.fill * 100) }}%</span>
      </div>
      <div
        class="game-bar jar-panel__bar"
        role="progressbar"
        aria-label="Мёда в банке"
        :aria-valuenow="jar.filled"
        aria-valuemin="0"
        :aria-valuemax="jar.target"
      >
        <span class="game-bar__fill" :style="{ width: `${jar.fill * 100}%` }"></span>
        <i
          v-for="m in JAR_MILESTONES"
          :key="m.at"
          :class="{ 'is-next': m === jar.next }"
          :style="{ left: `${m.at * 100}%` }"
        ></i>
      </div>
      <!-- подписи отметок под полосой; ближайшая — жирная -->
      <div class="jar-panel__marks" aria-hidden="true">
        <span
          v-for="m in JAR_MILESTONES"
          :key="m.at"
          :class="{ 'is-next': m === jar.next, 'is-done': jar.fill >= m.at }"
          :style="{ left: `${m.at * 100}%` }"
        >
          {{ jar.fill >= m.at ? '✓' : `${Math.round(m.at * 100)}%` }}
        </span>
      </div>

      <section v-if="jar.next && !jar.done" class="game-panel__advice jar-panel__next">
        <header>
          <small>Следующее открытие · {{ Math.round(jar.next.at * 100) }}%</small>
          <small v-if="nextIn">{{ nextIn }}</small>
        </header>
        <ul>
          <li v-for="item in nextItems" :key="item.text">
            <span class="jar-panel__unlock-icon">
              <img :src="(item.look && lookIcon(item.look.kind, item.look.key)) ?? BUILDING_ICONS[item.icon]" alt="" />
              <i v-if="item.upgrade" class="game-icon game-icon--arrow" aria-label="улучшение"></i>
            </span>
            <span>{{ item.text }}</span>
          </li>
        </ul>
      </section>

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
