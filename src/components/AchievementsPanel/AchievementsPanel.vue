<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_GROUPS,
  achievementIcon,
  type AchievementGroup,
  type AchievementStore,
} from '../../services/achievements'

/**
 * Коллекция значков: открытые — цветные, закрытые — приглушены с замком, секретные — «???».
 * Условие и прогресс — в строке внизу при наведении или нажатии на значок.
 */
const props = defineProps<{
  store: AchievementStore
  progress?: Record<string, { now: number; goal: number }>
}>()
defineEmits<{ close: [] }>()
const number = new Intl.NumberFormat('ru-RU')
const badges = computed(() =>
  ACHIEVEMENTS.map((a) => {
    const open = !!props.store.unlocked[a.id]
    const hidden = a.group === 'secret' && !open
    const p = open || hidden ? undefined : props.progress?.[a.id]
    return {
      id: a.id,
      group: a.group,
      open,
      hidden,
      icon: achievementIcon(a, open),
      title: hidden ? '???' : a.title,
      /** Для строки внизу: название, состояние и условие. */
      name: hidden ? 'Секретное достижение' : a.title,
      status: open
        ? 'Получено'
        : p
          ? `${number.format(p.now)} / ${number.format(p.goal)}`
          : hidden
            ? ''
            : 'Не получено',
      text: hidden ? 'Условия пока неизвестны.' : `${a.text}.`,
      share: p && `${(p.now / p.goal) * 100}%`,
    }
  }),
)
/**
 * Раздел на сетке в пять колонок: разделы идут подряд и делят ряд, если влезают
 * («Котик» и «Секретные»); у каждого ряда разделов — строка заголовков и строка значков.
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
const opened = computed(() => badges.value.filter((b) => b.open).length)
/** Значок под курсором или последний нажатый — его условие в строке внизу. */
const hovered = ref<string | null>(null)
const pinned = ref<string | null>(null)
const shown = computed(() => badges.value.find((b) => b.id === (hovered.value ?? pinned.value)))
</script>

<template>
  <div class="achievements-panel" @click.self="$emit('close')">
    <section class="achievements-panel__window" role="dialog" aria-modal="true" aria-label="Достижения">
      <header class="achievements-panel__head">
        <h2>Достижения</h2>
        <span class="achievements-panel__count">{{ opened }} / {{ badges.length }}</span>
        <button class="achievements-panel__close" aria-label="Закрыть" @click="$emit('close')">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>
      <div class="achievements-panel__body">
        <section v-for="g in groups" :key="g.group" class="achievements-panel__group">
          <h3 :style="{ gridArea: `${g.row} / ${g.column} / auto / span ${inGroup(g.group).length}` }">
            {{ g.title }}
          </h3>
          <ul>
            <li v-for="(b, i) in inGroup(g.group)" :key="b.id" :style="{ gridArea: `${g.row + 1} / ${g.column + i}` }">
              <button
                class="achievements-panel__badge"
                :class="{
                  'achievements-panel__badge--open': b.open,
                  'achievements-panel__badge--active': shown?.id === b.id,
                }"
                :aria-label="`${b.name}. ${b.text}`"
                @mouseenter="hovered = b.id"
                @mouseleave="hovered = null"
                @focus="pinned = b.id"
                @click="pinned = b.id"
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
                <span class="achievements-panel__title">{{ b.title }}</span>
              </button>
            </li>
          </ul>
        </section>
      </div>
      <footer class="achievements-panel__info" aria-live="polite">
        <template v-if="shown">
          <b>{{ shown.name }}</b>
          <small v-if="shown.status" :class="{ 'achievements-panel__status--open': shown.open }">
            {{ shown.status }}
          </small>
          <span>{{ shown.text }}</span>
        </template>
        <span v-else class="achievements-panel__hint">Выберите достижение</span>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
