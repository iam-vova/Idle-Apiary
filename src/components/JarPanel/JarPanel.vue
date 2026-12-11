<script setup lang="ts">
import { coins, perMinute } from '../../view-models/blender-farm'
import { JAR_MILESTONES, type JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import PanelHead from '../PanelHead/PanelHead.vue'

/**
 * Карточка большой банки: распределение мёда между продажей и банкой — главная развилка сценария.
 * Мёд, отправленный в банку, назад не вернуть. Лавка насыщается: под каждой долей — прогноз монет в минуту.
 */
defineProps<{ jar: JarView }>()
defineEmits<{ share: [value: number]; finish: []; close: [] }>()
</script>

<template>
  <div class="jar-panel">
    <PanelHead title="Большая банка" :sub="`Наполнено ${jar.filled} / ${jar.target}`" @close="$emit('close')">
      <img :src="BUILDING_ICONS.jar" alt="" />
    </PanelHead>

    <div class="jar-panel__bar" aria-hidden="true">
      <i :style="{ width: `${jar.fill * 100}%` }"></i>
      <span v-for="m in JAR_MILESTONES" :key="m.at" :style="{ left: `${m.at * 100}%` }"></span>
    </div>

    <template v-if="jar.done">
      <p class="game-panel__advice">Банка наполнена!</p>
      <button class="game-button game-button--build game-button--wide" @click="$emit('finish')">
        Завершить сценарий
      </button>
    </template>
    <template v-else>
      <p class="jar-panel__label">Распределение мёда</p>
      <div class="jar-panel__shares" role="radiogroup" aria-label="Доля мёда в банку">
        <button
          v-for="option in jar.shares"
          :key="option.share"
          class="jar-panel__share"
          :class="{ 'jar-panel__share--on': jar.share === option.share }"
          role="radio"
          :aria-checked="jar.share === option.share"
          :title="`Продажа: +${coins(option.coinsPerMin)} монет/мин`"
          @click="$emit('share', option.share)"
        >
          {{ option.share * 100 }}%
          <small>+{{ coins(option.coinsPerMin) }}</small>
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
      <p v-if="!jar.shop" class="game-panel__text">
        Лавки пока нет: мёд продаётся и льётся в банку, когда его собирают с ульев.
      </p>
      <p class="game-panel__text">
        Лавка без скидок берёт около {{ jar.demand }} мёда/мин.
        <template v-if="jar.priceDrop >= 0.05">Сейчас мёд дешевле на {{ Math.round(jar.priceDrop * 100) }}%.</template>
      </p>
      <p class="game-panel__text">
        {{ jar.etaMin !== null ? `До полной банки ≈ ${jar.etaMin} мин.` : 'В банку пока ничего не идёт.' }}
      </p>
      <p v-if="jar.next" class="game-panel__advice">{{ jar.next.at * 100 }}% — откроются {{ jar.next.text }}</p>
      <p class="jar-panel__note">Мёд, отправленный в банку, вернуть нельзя.</p>
    </template>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
