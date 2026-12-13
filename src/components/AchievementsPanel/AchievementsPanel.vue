<script setup lang="ts">
import { computed } from 'vue'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_GROUPS,
  type AchievementGroup,
  type AchievementStore,
} from '../../services/achievements'

/** Все достижения по разделам: открытые — с кубком, закрытые приглушены, секретные — без условия. */
const props = defineProps<{ store: AchievementStore }>()
defineEmits<{ close: [] }>()
const groups = computed(() =>
  (Object.keys(ACHIEVEMENT_GROUPS) as AchievementGroup[]).map((group) => ({
    group,
    title: ACHIEVEMENT_GROUPS[group],
    items: ACHIEVEMENTS.filter((a) => a.group === group).map((a) => {
      const open = !!props.store.unlocked[a.id]
      const hidden = group === 'secret' && !open
      return { ...a, open, title: hidden ? '???' : a.title, text: hidden ? 'Секретное достижение' : a.text }
    }),
  })),
)
const opened = computed(() => ACHIEVEMENTS.filter((a) => props.store.unlocked[a.id]).length)
</script>

<template>
  <div class="achievements-panel" @click.self="$emit('close')">
    <section class="achievements-panel__window" role="dialog" aria-modal="true" aria-label="Достижения">
      <header class="achievements-panel__head">
        <h2>Достижения</h2>
        <span class="achievements-panel__count">{{ opened }} / {{ ACHIEVEMENTS.length }}</span>
        <button class="achievements-panel__close" aria-label="Закрыть" @click="$emit('close')">
          <i class="game-icon game-icon--close" aria-hidden="true"></i>
        </button>
      </header>
      <div class="achievements-panel__body">
        <section v-for="g in groups" :key="g.group">
          <h3 class="achievements-panel__group">{{ g.title }}</h3>
          <ul class="achievements-panel__list">
            <li
              v-for="a in g.items"
              :key="a.id"
              class="achievements-panel__item"
              :class="{ 'achievements-panel__item--open': a.open }"
            >
              <span class="achievements-panel__cup" aria-hidden="true">{{ a.open ? '🏆' : '🔒' }}</span>
              <span class="achievements-panel__text">
                <b>{{ a.title }}</b>
                <small>{{ a.text }}</small>
              </span>
            </li>
          </ul>
        </section>
      </div>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
