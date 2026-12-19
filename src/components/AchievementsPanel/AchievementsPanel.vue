<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_GROUPS,
  achievementIcon,
  loadAchievementsSeen,
  saveAchievementsSeen,
  type AchievementGroup,
  type AchievementStore,
} from '../../services/achievements'

/**
 * Коллекция значков: открытые — цветные, закрытые — серые с замком, секретные — со знаком вопроса.
 * Наведение или нажатие на значок показывает карточку рядом с ним: условие, прогресс или «Получено».
 */
const props = defineProps<{
  store: AchievementStore
  progress?: Record<string, { now: number; goal: number }>
}>()
defineEmits<{ close: [] }>()
const number = new Intl.NumberFormat('ru-RU')
// открытые после прошлого просмотра коллекции светятся, пока окно открыто
const seenAt = loadAchievementsSeen()
onMounted(() => saveAchievementsSeen())
const badges = computed(() =>
  ACHIEVEMENTS.map((a) => {
    const at = props.store.unlocked[a.id],
      open = !!at
    const hidden = a.group === 'secret' && !open
    const p = open || hidden ? undefined : props.progress?.[a.id]
    return {
      id: a.id,
      group: a.group,
      open,
      hidden,
      fresh: open && at > seenAt,
      icon: achievementIcon(a, open),
      name: hidden ? 'Секретное достижение' : a.title,
      text: hidden ? 'Условия откроются вместе с достижением.' : `${a.text}.`,
      status: open ? 'Достижение получено' : p ? `${number.format(p.now)} / ${number.format(p.goal)}` : '',
      share: p && `${(p.now / p.goal) * 100}%`,
    }
  }),
)
/**
 * Раздел на сетке в пять колонок: разделы идут подряд и делят ряд, если влезают; у каждого ряда разделов —
 * строка заголовков и строка значков.
 */
const COLUMNS = 5
let column = 1,
  row = 1
const groups = (Object.keys(ACHIEVEMENT_GROUPS) as AchievementGroup[]).map((group) => {
  const count = ACHIEVEMENTS.filter((a) => a.group === group).length
  if (column + count - 1 > COLUMNS) [column, row] = [1, row + 2]
  const at = { group, title: ACHIEVEMENT_GROUPS[group], column, row }
  column += count
  return at
})
const inGroup = (group: AchievementGroup) => badges.value.filter((b) => b.group === group)
const openedIn = (group: AchievementGroup) => inGroup(group).filter((b) => b.open).length
const opened = computed(() => badges.value.filter((b) => b.open).length)

/** Карточка значка под курсором или последнего нажатого — рядом с ним, в пределах окна. */
const windowEl = ref<HTMLElement>()
const hovered = ref<string | null>(null)
const pinned = ref<string | null>(null)
const anchors = ref<Record<string, { x: number; y: number; arrow: number; below: boolean }>>({})
const shown = computed(() => badges.value.find((b) => b.id === (hovered.value ?? pinned.value)))
const CARD_WIDTH = 240
/** Отступ карточки от краёв окна. */
const EDGE = 16
function point(id: string, event: Pick<Event, 'currentTarget'>) {
  const box = windowEl.value?.getBoundingClientRect(),
    icon = (event.currentTarget as HTMLElement).querySelector('.achievements-panel__icon')?.getBoundingClientRect()
  if (!box || !icon) return
  // по умолчанию — под значком; у нижних рядов — над ним. Отступ — под указатель карточки.
  const below = icon.bottom + 120 < box.bottom
  anchors.value[id] = {
    x: Math.min(
      Math.max(icon.left + icon.width / 2 - box.left, CARD_WIDTH / 2 + EDGE),
      box.width - CARD_WIDTH / 2 - EDGE,
    ),
    y: below ? icon.bottom - box.top + 10 : icon.top - box.top - 10,
    arrow: icon.left + icon.width / 2 - box.left,
    below,
  }
}
const anchor = computed(() => shown.value && anchors.value[shown.value.id])
// на ПК карточка — по наведению с короткой задержкой; на сенсорном экране — только по нажатию
const HOVER_DELAY_MS = 250
let hoverTimer: ReturnType<typeof setTimeout> | undefined
function enter(id: string, event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  const target = event.currentTarget
  clearTimeout(hoverTimer)
  hoverTimer = setTimeout(() => {
    hovered.value = id
    point(id, { currentTarget: target })
  }, HOVER_DELAY_MS)
}
function leave() {
  clearTimeout(hoverTimer)
  hovered.value = null
}
onBeforeUnmount(() => clearTimeout(hoverTimer))
function pin(id: string, event: Event) {
  pinned.value = id
  point(id, event)
}
function unpin() {
  pinned.value = null
}
</script>

<template>
  <div class="achievements-panel" @click.self="$emit('close')">
    <section
      ref="windowEl"
      class="achievements-panel__window"
      role="dialog"
      aria-modal="true"
      aria-label="Достижения"
      @click.self="unpin"
    >
      <header class="achievements-panel__head">
        <h2>Достижения</h2>
        <button class="achievements-panel__close" aria-label="Закрыть" @click="$emit('close')">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>
      <div class="achievements-panel__total">
        <span>Открыто {{ opened }} из {{ badges.length }}</span>
        <span
          class="achievements-panel__total-bar"
          role="progressbar"
          :aria-valuenow="opened"
          aria-valuemin="0"
          :aria-valuemax="badges.length"
        >
          <span :style="{ width: `${(opened / badges.length) * 100}%` }"></span>
        </span>
      </div>
      <div class="achievements-panel__body" @click.self="unpin">
        <section v-for="g in groups" :key="g.group" class="achievements-panel__group">
          <h3 :style="{ gridArea: `${g.row} / ${g.column} / auto / span ${inGroup(g.group).length}` }">
            {{ g.title }}
            <small :class="{ 'achievements-panel__done': openedIn(g.group) === inGroup(g.group).length }">
              {{ openedIn(g.group) }} / {{ inGroup(g.group).length }}
            </small>
          </h3>
          <ul>
            <li v-for="(b, i) in inGroup(g.group)" :key="b.id" :style="{ gridArea: `${g.row + 1} / ${g.column + i}` }">
              <button
                class="achievements-panel__badge"
                :class="{
                  'achievements-panel__badge--open': b.open,
                  'achievements-panel__badge--fresh': b.fresh,
                  'achievements-panel__badge--active': shown?.id === b.id,
                }"
                :aria-label="`${b.name}. ${b.text}`"
                @pointerenter="enter(b.id, $event)"
                @pointerleave="leave"
                @focus="pin(b.id, $event)"
                @click="pin(b.id, $event)"
              >
                <span class="achievements-panel__icon" :class="{ 'achievements-panel__icon--secret': b.hidden }">
                  <span v-if="b.hidden" class="game-icon game-icon--question" aria-hidden="true"></span>
                  <img v-else-if="b.icon" :src="b.icon" alt="" />
                  <i v-if="!b.open && !b.hidden" class="game-icon game-icon--lock" aria-hidden="true"></i>
                </span>
                <!-- место под полоску есть у всех значков, чтобы названия стояли на одной линии -->
                <span class="achievements-panel__bar" :class="{ 'achievements-panel__bar--none': !b.share }">
                  <span :style="{ width: b.share }"></span>
                </span>
                <span class="achievements-panel__title">{{ b.hidden ? '???' : b.name }}</span>
              </button>
            </li>
          </ul>
        </section>
      </div>
      <div
        v-if="shown && anchor"
        class="achievements-panel__card"
        :class="{ 'achievements-panel__card--above': !anchor.below }"
        :style="{
          left: `${anchor.x}px`,
          top: `${anchor.y}px`,
          width: `${CARD_WIDTH}px`,
          '--arrow': `${anchor.arrow - anchor.x + CARD_WIDTH / 2}px`,
        }"
        aria-live="polite"
      >
        <b>{{ shown.name }}</b>
        <span>{{ shown.text }}</span>
        <small v-if="shown.status" :class="{ 'achievements-panel__status--open': shown.open }">
          {{ shown.status }}
        </small>
      </div>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
