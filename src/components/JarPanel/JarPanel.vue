<script setup lang="ts">
import { BUILDING_HELP } from '../../services/building-help'
import { JAR_RULES } from '../../game/slice/jar'
import { coins, perMinute } from '../../view-models/blender-farm'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { formatNumber } from '../../i18n'
import { jarEta, milestoneItems, type JarView } from '../../view-models/jar-view'
import { BUILDING_ICONS } from '../../services/building-icons'
import { lookIcon } from '../../services/look-icons'
import PanelHead from '../../ui/PanelHead/PanelHead.vue'
import { useLocale } from '../../composables/useLocale'
import GameBar from '../../ui/GameBar/GameBar.vue'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'

/**
 * Карточка большой банки: распределение мёда между продажей и банкой — главная развилка сценария.
 * Мёд, отправленный в банку, назад не вернуть.
 */
const props = defineProps<{ jar: JarView }>()
const { t } = useLocale()
defineEmits<{ share: [value: number]; finish: []; close: [] }>()
const items = (at: number) => milestoneItems(props.jar.statue, at)
const nextItems = computed(() => (props.jar.next ? items(props.jar.next.at) : []))
// с десятыми и вниз: «24,9%» не обещает отметку 25%, пока её не прошли
const percent = computed(() =>
  formatNumber(Math.floor(props.jar.fill * 1000) / 1000, { style: 'percent', maximumFractionDigits: 1 }),
)
/** Проценты по правилам языка: «25 %» во французском, «%25» в турецком. */
const pct = (v: number) => formatNumber(v, { style: 'percent', maximumFractionDigits: 0 })
/**
 * Отметка пройдена при открытой панели (звук, праздник у банки и подсветка магазина — в BlenderPilot):
 * 0–250 мс вспышка шкалы, 250–850 мс плитки открытого по очереди, до 3 с — на золотистом фоне,
 * 3–3,3 с — плавная смена на следующее открытие. Пройдено сразу несколько отметок — одна общая плашка.
 * Только при смене отметки на глазах: повторное открытие панели анимацию не повторяет.
 */
const SHOW_MS = 3000,
  LEAVE_MS = 300
const opened = ref<{ at: number; items: ReturnType<typeof milestoneItems>; leaving: boolean } | null>(null)
let openedTimers: ReturnType<typeof setTimeout>[] = []
watch(
  () => props.jar.next?.at ?? 1,
  (now, before) => {
    if (now <= before) return
    const passed = props.jar.milestones.filter((m) => m.at >= before && m.at < now)
    if (!passed.length) return
    openedTimers.forEach(clearTimeout)
    opened.value = { at: passed.at(-1)!.at, items: passed.flatMap((m) => items(m.at)), leaving: false }
    openedTimers = [
      setTimeout(() => opened.value && (opened.value.leaving = true), SHOW_MS),
      setTimeout(() => (opened.value = null), SHOW_MS + LEAVE_MS),
    ]
  },
)
onBeforeUnmount(() => openedTimers.forEach(clearTimeout))
/** «~2 мин», «~1 ч 5 мин»: сколько копить до следующей отметки при текущей доле. */
const nextIn = computed(() => (props.jar.nextInMin === null ? '' : jarEta(props.jar.nextInMin)))
/** Прогноз до полной банки при выбранной доле: с 25% навсегда банка копится часами — это видно сразу. */
const fullIn = computed(() =>
  props.jar.fullInMin === null
    ? t('orders.jarPanel.never')
    : t('orders.jarPanel.fullIn', { time: jarEta(props.jar.fullInMin) }),
)
</script>

<template>
  <div class="jar-panel">
    <PanelHead :help="BUILDING_HELP.jar" :title="t('orders.jarPanel.title')" @close="$emit('close')">
      <img :src="BUILDING_ICONS.jar" alt="" />
    </PanelHead>
    <div class="game-panel__scroll">
      <div class="jar-panel__progress">
        <b>{{ jar.filled }} / {{ jar.target }}</b>
        <span>· {{ percent }}</span>
      </div>
      <GameBar
        :value="jar.fill"
        class="jar-panel__bar"
        :class="{ 'is-flash': opened }"
        role="progressbar"
        :aria-label="t('orders.jarPanel.honeyLabel')"
        :aria-valuenow="jar.filled"
        aria-valuemin="0"
        :aria-valuemax="jar.target"
      >
        <i
          v-for="m in jar.milestones"
          :key="m.at"
          :class="{ 'is-next': m === jar.next }"
          :style="{ left: `${m.at * 100}%` }"
        ></i>
      </GameBar>
      <!-- подписи отметок под полосой; ближайшая — жирная -->
      <div class="jar-panel__marks" aria-hidden="true">
        <span
          v-for="m in jar.milestones"
          :key="m.at"
          :class="{ 'is-next': m === jar.next, 'is-done': jar.fill >= m.at }"
          :style="{ left: `${m.at * 100}%` }"
        >
          {{ jar.fill >= m.at ? '✓' : pct(m.at) }}
        </span>
        <!-- финальная цель -->
        <span class="is-goal" :class="{ 'is-done': jar.done }">{{ jar.done ? '✓' : pct(1) }}</span>
      </div>

      <section
        v-if="opened"
        :key="opened.at"
        class="game-panel__advice jar-panel__next jar-panel__next--opened"
        :class="{ 'is-leaving': opened.leaving }"
      >
        <header>
          <small>{{ t('orders.jarPanel.opened') }} · {{ pct(opened.at) }}</small>
        </header>
        <ul>
          <li
            v-for="(item, i) in opened.items"
            :key="item.text"
            :style="{ animationDelay: `${0.25 + (i * 0.6) / Math.max(1, opened.items.length)}s` }"
          >
            <span class="jar-panel__unlock-icon">
              <GameIcon :name="item.gameIcon" v-if="item.gameIcon" class="jar-panel__reward" />
              <img
                v-else
                :src="(item.look && lookIcon(item.look.kind, item.look.key)) ?? BUILDING_ICONS[item.icon]"
                alt=""
              />
              <GameIcon name="arrow" v-if="item.upgrade" :aria-label="t('orders.jarPanel.upgrade')" />
            </span>
            <span>{{ item.text }}</span>
          </li>
        </ul>
      </section>
      <section v-else-if="jar.next && !jar.done" class="game-panel__advice jar-panel__next jar-panel__next--fade">
        <header>
          <small>{{ t('orders.jarPanel.nextUnlock') }} · {{ pct(jar.next.at) }}</small>
          <small v-if="nextIn">{{ nextIn }}</small>
        </header>
        <ul>
          <li v-for="item in nextItems" :key="item.text">
            <span class="jar-panel__unlock-icon">
              <GameIcon :name="item.gameIcon" v-if="item.gameIcon" class="jar-panel__reward" />
              <img
                v-else
                :src="(item.look && lookIcon(item.look.kind, item.look.key)) ?? BUILDING_ICONS[item.icon]"
                alt=""
              />
              <GameIcon name="arrow" v-if="item.upgrade" :aria-label="t('orders.jarPanel.upgrade')" />
            </span>
            <span>{{ item.text }}</span>
          </li>
        </ul>
      </section>

      <template v-if="jar.done">
        <p class="game-panel__advice">{{ t('orders.jarPanel.full') }}</p>
        <GameButton build wide @click="$emit('finish')">
          {{ t('orders.jarPanel.finish') }}
        </GameButton>
      </template>
      <template v-else>
        <h3 class="game-panel__label">{{ t('orders.jarPanel.share') }}</h3>
        <div class="game-panel__segmented" role="radiogroup" :aria-label="t('orders.jarPanel.share')">
          <button
            v-for="value in JAR_RULES.shares"
            :key="value"
            :class="{ 'is-on': jar.share === value }"
            role="radio"
            :aria-checked="jar.share === value"
            @click="$emit('share', value)"
          >
            {{ pct(value) }}
          </button>
        </div>
        <p class="jar-panel__forecast">{{ fullIn }}</p>
        <p v-if="!jar.next && jar.share < 1" class="game-panel__advice jar-panel__all-open">
          {{ t('orders.jarPanel.allOpen') }}
        </p>

        <div class="game-panel__stats">
          <div>
            <small>{{ t('orders.jarPanel.forSale') }} · {{ pct(1 - jar.share) }}</small>
            <b>
              <GameIcon name="coin" />
              +{{ coins(jar.coinsPerMin) }}
              {{ t('orders.jarPanel.perMin') }}
            </b>
          </div>
          <div class="is-accent">
            <small>{{ t('orders.jarPanel.toJar') }} · {{ pct(jar.share) }}</small>
            <b>
              +{{ perMinute(jar.toJarPerMin) }}
              <GameIcon name="jar" />
              {{ t('orders.jarPanel.perMin') }}
            </b>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
