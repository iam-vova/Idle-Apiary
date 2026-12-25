<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'
import hiveArt from '../../assets/herbarium/hive.webp'
import { bookBeePage, loadBookBee } from '../../rendering/spine/book-bee'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'

/**
 * «С возвращением!»: сколько игрока не было и сколько пасека заработала (монеты уже начислены); ульи полны мёда.
 * У улья радуется пчела из книги (Spine): подлетает (happy) и дальше парит (idle).
 */
defineProps<{ time: string; coins: number }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()
const dialog = ref<HTMLElement>()
const bee = ref<HTMLCanvasElement>()
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let frame = 0
function play(data: SkeletonData, image: HTMLImageElement) {
  const start = performance.now()
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw)
    const canvas = bee.value
    if (!canvas?.clientWidth) return
    const dpr = Math.min(devicePixelRatio || 1, 2),
      w = canvas.clientWidth,
      h = canvas.clientHeight
    if (canvas.width !== Math.round(w * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    const g = canvas.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    // разовая радость, потом спокойное парение
    const time = calm ? 0 : (now - start) / 1000,
      happy = data.animations.happy?.duration ?? 0,
      idle = data.animations.idle?.duration ?? 1
    const [anim, at] = time < happy ? ['happy', time] : ['idle', (time - happy) % idle]
    // скелет 600 × 565 единиц, начало координат над низом на 210 (как в книге)
    const s = Math.min(w / 600, h / 565) * 1.12
    drawSkeleton(g, data, image, anim, at, { x: w / 2, y: h / 2 + 72.5 * s, scale: s }, undefined, 'common')
  }
  frame = requestAnimationFrame(draw)
}
onMounted(() => {
  dialog.value?.focus()
  const img = new Image()
  img.src = bookBeePage
  void Promise.all([loadBookBee(), img.decode()])
    .then(([data]) => play(data, img))
    .catch(() => {})
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="away-report" role="dialog" aria-modal="true" aria-labelledby="away-report-title">
    <section ref="dialog" class="away-report__card" tabindex="-1">
      <div class="away-report__hero">
        <img class="away-report__art" :src="hiveArt" alt="" />
        <canvas ref="bee" class="away-report__bee" aria-hidden="true"></canvas>
      </div>
      <h2 id="away-report-title" class="away-report__title">{{ t('misc.away.title') }}</h2>
      <dl class="away-report__tiles">
        <div>
          <i class="game-icon game-icon--clock" aria-hidden="true"></i>
          <dd>{{ time }}</dd>
          <dt>{{ t('misc.away.time') }}</dt>
        </div>
        <div>
          <i class="game-icon game-icon--coin" aria-hidden="true"></i>
          <dd>+{{ formatNumber(coins) }}</dd>
          <dt>{{ t('misc.away.coins') }}</dt>
        </div>
      </dl>
      <p class="away-report__note">{{ t('misc.away.hives') }}</p>
      <button class="game-button game-button--build game-button--wide" @click="$emit('close')">
        {{ t('misc.away.take') }}
      </button>
    </section>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
