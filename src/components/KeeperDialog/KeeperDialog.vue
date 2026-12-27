<script setup lang="ts">
import { ref } from 'vue'
import keeper from '../../assets/onboarding/keeper-portrait.webp'
import { useLocale } from '../../composables/useLocale'
import GameButton from '../../ui/GameButton/GameButton.vue'
import { useFocusTrap } from '../../composables/useFocusTrap'

/** Приветствие пасечника в начале истории: кто он, какая цель и первое действие. */
defineProps<{ title: string; text: string; /** Показать «Пропустить обучение». */ skippable?: boolean }>()
defineEmits<{ start: []; skip: [] }>()
const { t } = useLocale()
// окно держит фокус клавиатуры: Tab и Enter не достают до карты за ним
const dialogEl = ref<HTMLElement>()
useFocusTrap(dialogEl)
</script>

<template>
  <div class="keeper-dialog">
    <section class="keeper-dialog__window" ref="dialogEl" role="dialog" aria-modal="true" :aria-label="title">
      <img class="keeper-dialog__portrait" :src="keeper" :alt="t('quests.keeper.name')" />
      <div class="keeper-dialog__body">
        <h2 class="keeper-dialog__title">{{ title }}</h2>
        <p class="keeper-dialog__text">{{ text }}</p>
        <div class="keeper-dialog__actions">
          <GameButton build @click="$emit('start')">{{ t('quests.keeper.start') }}</GameButton>
          <button v-if="skippable" class="keeper-dialog__skip" @click="$emit('skip')">
            {{ t('quests.keeper.skipTutorial') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
