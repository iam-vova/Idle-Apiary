<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { loadCollection, markBeeSeen, type BeeKind } from '../../services/bee-collection'
import { BOOK_SLOTS, bookCells } from '../../view-models/bee-book'
import { bookBeePage, loadBookBee } from '../../rendering/spine/book-bee'
import { drawSkeleton, type SkeletonData } from '../../rendering/spine/skeleton'
import type { MessageKey } from '../../i18n'
import title from '../../assets/book/book-title.webp'
import unknownBee from '../../assets/book/bee-unknown.webp'
import unknownIcon from '../../assets/book/icon-unknown.webp'
import sparkle from '../../assets/book/book-sparkle.webp'
import check from '../../assets/book/book-check.webp'
import closeIcon from '../../assets/book/book-close.webp'
import branch from '../../assets/book/book-branch.webp'
import flowers from '../../assets/book/book-flowers.webp'
import commonBee from '../../assets/book/bee-common.webp'
import goldenBee from '../../assets/book/bee-golden.webp'
import scoutBee from '../../assets/book/bee-scout.webp'
import lavenderBee from '../../assets/book/bee-lavender.webp'
import buckwheatBee from '../../assets/book/bee-buckwheat.webp'
import waxBee from '../../assets/book/bee-wax.webp'
import iconBees from '../../assets/book/icon-bees.webp'
import iconFlowers from '../../assets/book/icon-flowers.webp'
import iconHoney from '../../assets/book/icon-honey.webp'
import iconVisitors from '../../assets/book/icon-visitors.webp'
import iconAchievements from '../../assets/book/icon-achievements.webp'

/**
 * «Книга пасеки»: на широком экране разворот (соты видов слева, выбранный вид справа), на узком — одна страница:
 * соты или карточка вида с кнопкой «Все пчёлы». fresh — только что найденный вид: книга открывается на нём.
 */
const props = defineProps<{ fresh?: BeeKind | null }>()
defineEmits<{ close: [] }>()
const { t } = useLocale()

const ART: Record<BeeKind, string> = {
  common: commonBee,
  golden: goldenBee,
  scout: scoutBee,
  lavender: lavenderBee,
  buckwheat: buckwheatBee,
  wax: waxBee,
}
/**
 * Живая пчела: у золотой свой скин, остальные редкие пока — обычный скин в своём цвете (временно, до своих скинов
 * в Spine; портреты в сотах перекрашены так же).
 */
const SKIN: Partial<Record<BeeKind, string>> = { golden: 'golden' }
const TINT: Partial<Record<BeeKind, string>> = {
  scout: 'hue-rotate(100deg) saturate(0.6)',
  lavender: 'hue-rotate(250deg) saturate(0.6)',
  buckwheat: 'hue-rotate(-24deg) brightness(0.75)',
  wax: 'saturate(0.35) brightness(1.12)',
}
const TABS = [
  { id: 'bees', icon: iconBees },
  { id: 'flowers', icon: iconFlowers },
  { id: 'honey', icon: iconHoney },
  { id: 'visitors', icon: iconVisitors },
  { id: 'achievements', icon: iconAchievements },
] as const

const collection = ref(loadCollection())
const cells = computed(() => bookCells(collection.value.bees, collection.value.seen))
const rows = computed(() => [cells.value.slice(0, 3), cells.value.slice(3, 5), cells.value.slice(5, BOOK_SLOTS)])
const foundCount = computed(() => cells.value.filter((c) => c.found).length)
/** Выбранная сота: вид или пустое место (номер). */
const selected = ref<number>(
  Math.max(
    0,
    cells.value.findIndex((c) => c.kind === (props.fresh ?? 'golden') && c.found),
  ),
)
const current = computed(() => cells.value[selected.value]!)
/** Узкий экран: показана карточка вида (иначе соты). */
const detail = ref(!!props.fresh)
const freshShown = ref(props.fresh ?? null)

const nameOf = (kind: BeeKind) => t(`misc.book.bees.${kind}.name` as MessageKey)
function choose(i: number) {
  selected.value = i
  detail.value = true
  const kind = cells.value[i]?.kind
  if (kind && cells.value[i]!.found) {
    markBeeSeen(kind)
    collection.value = loadCollection()
  }
}
// --- Живая пчела на странице вида (Spine): парит (idle); только что найденная сначала радостно подлетает (happy),
// по нажатию — осматривается (curious). Пока скелет грузится, на её месте картинка. ---
const live = ref<HTMLCanvasElement>()
const ready = ref(false)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
let data: SkeletonData | null = null
let image: HTMLImageElement | null = null
let frame = 0
let clip = { name: props.fresh ? 'happy' : 'idle', start: performance.now() }
function play(name: string) {
  clip = { name, start: performance.now() }
}
function draw(now: number) {
  frame = requestAnimationFrame(draw)
  const canvas = live.value,
    kind = current.value.kind
  if (!canvas || !data || !image || !kind || !current.value.found) return
  const dpr = Math.min(devicePixelRatio || 1, 2),
    w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const g = canvas.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  let anim = data.animations[clip.name] ? clip.name : 'idle'
  let time = calm ? 0 : (now - clip.start) / 1000
  const duration = data.animations[anim]?.duration ?? 1
  // разовые клипы (радость, любопытство) проигрываются один раз и возвращаются к парению
  if (anim !== 'idle' && time > duration) {
    play('idle')
    anim = 'idle'
    time = 0
  }
  // скелет 600 × 565 единиц с запасом на взмахи, начало координат над низом на 210: вписать по центру
  const s = Math.min(w / 600, h / 565) * 1.12
  g.filter = TINT[kind] ?? 'none'
  drawSkeleton(
    g,
    data,
    image,
    anim,
    anim === 'idle' ? time % duration : time,
    { x: w / 2, y: h / 2 + 72.5 * s, scale: s },
    undefined,
    SKIN[kind] ?? 'common',
  )
  g.filter = 'none'
}
// на другой пчеле — снова спокойное парение
watch(selected, () => play('idle'))
onMounted(() => {
  // открытая сразу страница вида — уже просмотрена
  const kind = current.value.kind
  if (kind && current.value.found) markBeeSeen(kind)
  const img = new Image()
  img.src = bookBeePage
  void Promise.all([loadBookBee(), img.decode()])
    .then(([d]) => {
      data = d
      image = img
      ready.value = true
      frame = requestAnimationFrame(draw)
    })
    .catch(() => {})
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="bee-book" role="dialog" aria-modal="true" :aria-label="t('misc.book.title')" @click.self="$emit('close')">
    <div class="bee-book__book" :class="{ 'bee-book__book--detail': detail }">
      <div class="bee-book__tabs">
        <button
          v-for="(tab, i) in TABS"
          :key="tab.id"
          class="bee-book__tab"
          :class="{ 'bee-book__tab--active': i === 0 }"
          :disabled="i > 0"
          :title="i > 0 ? `${t(`misc.book.tabs.${tab.id}`)} · ${t('misc.book.soon')}` : t(`misc.book.tabs.${tab.id}`)"
          :aria-label="t(`misc.book.tabs.${tab.id}`)"
        >
          <img :src="tab.icon" alt="" />
        </button>
      </div>
      <div class="bee-book__paper"></div>
      <div class="bee-book__title">
        <img :src="title" alt="" />
        <b>{{ t('misc.book.title') }}</b>
      </div>
      <button class="bee-book__close" :aria-label="t('misc.book.close')" @click="$emit('close')">
        <img :src="closeIcon" alt="" />
      </button>

      <section class="bee-book__page bee-book__page--list">
        <h2 class="bee-book__heading">{{ t('misc.book.tabs.bees') }}</h2>
        <p class="bee-book__sub">{{ t('misc.book.progress', { n: String(foundCount), total: String(BOOK_SLOTS) }) }}</p>
        <div class="bee-book__cells">
          <div v-for="(row, r) in rows" :key="r" class="bee-book__row">
            <button
              v-for="(cell, c) in row"
              :key="c"
              class="bee-book__cell"
              :class="{
                'bee-book__cell--found': cell.found,
                'bee-book__cell--fresh': cell.fresh,
              }"
              :aria-pressed="selected === (r === 0 ? 0 : r === 1 ? 3 : 5) + c"
              :aria-label="cell.kind && cell.found ? nameOf(cell.kind) : t('misc.book.unknown')"
              @click="choose((r === 0 ? 0 : r === 1 ? 3 : 5) + c)"
            >
              <img v-if="cell.kind && cell.found" :src="ART[cell.kind]" alt="" />
              <template v-else>
                <img class="bee-book__silhouette" :src="unknownBee" alt="" />
                <img class="bee-book__question" :src="unknownIcon" alt="" />
              </template>
            </button>
          </div>
        </div>
        <div class="bee-book__progress" aria-hidden="true">
          <i :style="{ width: `${(foundCount / BOOK_SLOTS) * 100}%` }"></i>
        </div>
      </section>

      <section class="bee-book__page bee-book__page--detail" aria-live="polite">
        <template v-if="current.kind && current.found">
          <p v-if="freshShown === current.kind" class="bee-book__fresh">{{ t('misc.book.fresh') }}</p>
          <h2 class="bee-book__heading">{{ nameOf(current.kind) }}</h2>
          <div class="bee-book__hero" :class="{ 'bee-book__hero--rare': current.kind !== 'common' }">
            <img v-show="!ready" class="bee-book__portrait" :src="ART[current.kind]" alt="" />
            <canvas
              v-show="ready"
              ref="live"
              class="bee-book__live"
              :aria-label="nameOf(current.kind)"
              @click="play('curious')"
            ></canvas>
            <template v-if="current.kind !== 'common'">
              <img class="bee-book__shine" :src="sparkle" alt="" />
              <img class="bee-book__shine bee-book__shine--2" :src="sparkle" alt="" />
              <img class="bee-book__shine bee-book__shine--3" :src="sparkle" alt="" />
            </template>
          </div>
          <p class="bee-book__about">{{ t(`misc.book.bees.${current.kind}.about` as MessageKey) }}</p>
          <p class="bee-book__tag">
            <img :src="check" alt="" />
            {{ t('misc.book.found') }}
          </p>
        </template>
        <template v-else>
          <h2 class="bee-book__heading">{{ t('misc.book.unknown') }}</h2>
          <div class="bee-book__hero">
            <img class="bee-book__portrait bee-book__portrait--unknown" :src="unknownBee" alt="" />
          </div>
          <!-- известный вид — подсказка, где его искать; пустое место — общая -->
          <p class="bee-book__about">
            {{ current.kind ? t(`misc.book.bees.${current.kind}.hint` as MessageKey) : t('misc.book.hint') }}
          </p>
        </template>
      </section>

      <img class="bee-book__flowers" :src="flowers" alt="" />
      <img class="bee-book__branch" :src="branch" alt="" />
      <button class="bee-book__nav game-button game-button--build" @click="detail = false">
        {{ t('misc.book.all') }}
      </button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
