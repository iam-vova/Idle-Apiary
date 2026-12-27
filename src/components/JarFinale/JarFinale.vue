<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import statueArt from '../../assets/finale/statue.webp'
import jarArt from '../../assets/finale/jar.webp'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'
import { useFocusTrap } from '../../composables/useFocusTrap'

/**
 * Итог истории «Большая банка» или «Восковой шедевр» — в одном стиле с финалом фестиваля:
 * иллюстрация, заголовок, строка о завершении, две плитки (время и личный рекорд) и те же две кнопки.
 */
const props = defineProps<{
  time: string
  best: string
  record: boolean
  statue?: boolean
  /** Все истории пройдены: «К историям» вместо «Новые истории». */
  allDone?: boolean
}>()
defineEmits<{ close: []; stories: [] }>()
const { t } = useLocale()
const name = computed(() => (props.statue ? t('orders.jarCard.statue') : t('orders.jarCard.jar')))
// первое прохождение без прежнего рекорда — рекорд и есть это время
const best = computed(() => (props.record || !props.best ? props.time : props.best))
const COLORS = ['#ffd45e', '#f2a62b', '#e86a8f', '#9b7fd6', '#7cc46b', '#fff1cf']
const confetti = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  delay: `${((i * 0.29) % 3).toFixed(2)}s`,
  duration: `${(3.2 + ((i * 0.53) % 2.4)).toFixed(2)}s`,
  color: COLORS[i % COLORS.length],
  tilt: `${(i * 47) % 360}deg`,
}))
const dialog = ref<HTMLElement>()
onMounted(() => dialog.value?.focus())
// окно держит фокус клавиатуры: Tab и Enter не достают до карты за ним
const dialogEl = ref<HTMLElement>()
useFocusTrap(dialogEl)
</script>

<template>
  <div class="jar-finale" ref="dialogEl" role="dialog" aria-modal="true" aria-labelledby="jar-finale-title">
    <div class="jar-finale__confetti" aria-hidden="true">
      <i
        v-for="(c, i) in confetti"
        :key="i"
        :style="{
          left: c.left,
          animationDelay: c.delay,
          animationDuration: c.duration,
          background: c.color,
          rotate: c.tilt,
        }"
      ></i>
    </div>
    <section ref="dialog" class="jar-finale__card" tabindex="-1">
      <div class="jar-finale__hero" aria-hidden="true">
        <i class="jar-finale__rays"></i>
        <img class="jar-finale__art" :src="statue ? statueArt : jarArt" alt="" />
      </div>
      <h2 id="jar-finale-title" class="jar-finale__title">
        {{ statue ? t('orders.jarFinale.statue') : t('orders.jarFinale.jar') }}
      </h2>
      <p class="jar-finale__done">{{ t('orders.jarFinale.done', { name }) }}</p>
      <dl class="jar-finale__tiles">
        <div>
          <GameIcon name="clock" />
          <dd>{{ time }}</dd>
          <dt>{{ t('misc.festival.stats.time') }}</dt>
        </div>
        <div :class="{ 'jar-finale__tile--record': record }">
          <GameIcon name="trophy" />
          <dd>{{ best }}</dd>
          <dt>{{ record ? t('orders.jarFinale.record') : t('orders.jarFinale.bestLabel') }}</dt>
        </div>
      </dl>
      <footer class="jar-finale__actions">
        <GameButton build wide @click="$emit('stories')">
          {{ allDone ? t('orders.jarFinale.toStories') : t('misc.festival.otherStories') }}
        </GameButton>
        <GameButton plain wide @click="$emit('close')">
          {{ t('misc.festival.back') }}
        </GameButton>
      </footer>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
