<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocale } from '../../composables/useLocale'

const props = withDefaults(
  defineProps<{
    title: string
    sub?: string
    /** Уровень объекта точками; `hint` объясняет, что даёт улучшение. */
    pips?: { level: number; max: number; label: string; hint: string }
    closable?: boolean
    /** Описание постройки: кнопка «?» в шапке открывает его во всплывашке. */
    help?: string
  }>(),
  { closable: true },
)
defineEmits<{ close: [] }>()
const { t } = useLocale()
const pipsText = (p: { level: number; max: number; label: string }) =>
  t('hud.panelHead.pips', { label: p.label, level: String(p.level), max: String(p.max) })

const helpOpen = ref(false)
// всплывашка закрывается кликом в любом месте
const closeHelp = () => (helpOpen.value = false)
watch(helpOpen, (open) =>
  open
    ? setTimeout(() => addEventListener('pointerdown', closeHelp, { once: true }))
    : removeEventListener('pointerdown', closeHelp),
)
onBeforeUnmount(() => removeEventListener('pointerdown', closeHelp))

// Название не обрезается: сначала переносится на вторую строку, мельче — только если одно слово не влезает
// по ширине (или текст не помещается в две строки). Ширина зависит от языка и экрана — меряем, а не считаем буквы.
const SIZES = ['', 'panel-head__title--long', 'panel-head__title--longer'] as const
const titleEl = ref<HTMLElement>()
const fit = ref<string>('')
function fitTitle() {
  const el = titleEl.value
  if (!el) return
  for (const size of SIZES) {
    el.className = `game-panel__title ${size}`
    if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1) return void (fit.value = size)
  }
  fit.value = SIZES[SIZES.length - 1]!
}
let observer: ResizeObserver | undefined
onMounted(() => {
  fitTitle()
  void document.fonts?.ready.then(fitTitle)
  if (typeof ResizeObserver !== 'undefined' && titleEl.value?.parentElement) {
    observer = new ResizeObserver(() => fitTitle())
    observer.observe(titleEl.value.parentElement)
  }
})
watch(
  () => props.title,
  () => nextTick(fitTitle),
)
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <header class="panel-head">
    <span class="panel-head__avatar"><slot /></span>
    <div class="panel-head__body" :class="{ 'panel-head__body--single': !sub && !pips }">
      <h2 ref="titleEl" class="game-panel__title" :class="fit" :title="title">
        {{ title }}
      </h2>
      <p v-if="sub" class="panel-head__sub" :title="sub">{{ sub }}</p>
      <div
        v-if="pips"
        class="panel-head__pips"
        role="img"
        :aria-label="pipsText(pips)"
        :title="`${pipsText(pips)}. ${pips.hint}`"
      >
        <span v-for="n in pips.max" :key="n" :class="{ 'is-on': n <= pips.level }"></span>
        <small v-if="pips.level >= pips.max" class="panel-head__max">{{ t('hud.panelHead.maxShort') }}</small>
      </div>
    </div>
    <button
      v-if="help"
      class="panel-head__help"
      :class="{ 'panel-head__help--on': helpOpen }"
      type="button"
      :aria-label="t('hud.panelHead.help')"
      :title="t('hud.panelHead.help')"
      :aria-expanded="helpOpen"
      @pointerdown.stop
      @click="helpOpen = !helpOpen"
    >
      <i class="game-icon game-icon--question" aria-hidden="true"></i>
    </button>
    <p v-if="help && helpOpen" class="panel-head__popup" role="tooltip">{{ help }}</p>
    <button
      v-if="closable"
      class="game-button game-button--close"
      :aria-label="t('hud.panelHead.close')"
      @click="$emit('close')"
    >
      <i class="game-icon game-icon--close" aria-hidden="true"></i>
    </button>
  </header>
</template>

<style lang="scss" src="./styles/component.scss"></style>
