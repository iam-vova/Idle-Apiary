<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { loadCollection, markBeeSeen, type BeeKind } from '../../services/bee-collection'
import { bookCells } from '../../view-models/bee-book'
import { VARIETIES } from '../../game/model/config'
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
import jarArt from '../../assets/finale/jar.webp'
import catArt from '../../assets/book/guest-cat.webp'
import swarmArt from '../../assets/book/guest-swarm.webp'
import combArt from '../../assets/map-events/golden-comb.webp'
import honeyClover from '../../assets/game-icons/honey-clover.webp'
import honeyLavender from '../../assets/game-icons/honey-lavender.webp'
import honeyBuckwheat from '../../assets/game-icons/honey-buckwheat.webp'

/**
 * «Книга пасеки»: на широком экране разворот (соты видов слева, выбранный вид справа), на узком — одна страница:
 * соты или карточка вида с кнопкой «Все пчёлы». fresh — только что найденный вид: книга открывается на нём.
 */
const props = defineProps<{
  fresh?: BeeKind | null
  /** Гости, которых игрок уже ловил (из счётчиков достижений): cat, swarm, comb. */
  guests?: readonly string[]
}>()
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
type TabId = 'bees' | 'flowers' | 'honey' | 'visitors' | 'achievements'
/** Разделы книги; растения и достижения — позже. */
const TABS: { id: TabId; icon: string; open: boolean }[] = [
  { id: 'bees', icon: iconBees, open: true },
  { id: 'flowers', icon: iconFlowers, open: false },
  { id: 'honey', icon: iconHoney, open: true },
  { id: 'visitors', icon: iconVisitors, open: true },
  { id: 'achievements', icon: iconAchievements, open: false },
]
/** Запись раздела: сота и страница. live — живая пчела Spine вместо картинки (раздел пчёл). */
interface Entry {
  key: string
  found: boolean
  fresh: boolean
  cell: string
  art: string
  tint?: string
  rare?: boolean
  live?: BeeKind
  name: string
  about: string
  hint: string
}
const HONEY_ICON: Record<string, string> = { clover: honeyClover, lavender: honeyLavender, buckwheat: honeyBuckwheat }
/** Цвет мёда в банке: луговой — как есть, лавандовый светлее, гречишный тёмный. */
const HONEY_TINT: Record<string, string> = {
  lavender: 'saturate(0.55) brightness(1.15)',
  buckwheat: 'brightness(0.72) saturate(1.25) hue-rotate(-10deg)',
}
const GUEST_ART: Record<string, string> = { cat: catArt, swarm: swarmArt, comb: combArt }
/** «Найдено / ещё нет» по разделу: в русском у пчелы, мёда и гостя разный род. */
const STATE: Record<TabId, { found: string; unknown: string }> = {
  bees: { found: 'misc.book.found', unknown: 'misc.book.unknown' },
  flowers: { found: 'misc.book.found', unknown: 'misc.book.unknown' },
  honey: { found: 'misc.book.foundHoney', unknown: 'misc.book.unknownHoney' },
  visitors: { found: 'misc.book.foundGuest', unknown: 'misc.book.unknownGuest' },
  achievements: { found: 'misc.book.found', unknown: 'misc.book.unknown' },
}

const collection = ref(loadCollection())
const tab = ref<TabId>('bees')
const tt = (key: string) => t(key as MessageKey)
const nameOf = (kind: BeeKind) => tt(`misc.book.bees.${kind}.name`)
const entries = computed<Entry[]>(() => {
  if (tab.value === 'honey')
    return VARIETIES.map((v) => ({
      key: v,
      found: collection.value.honey.includes(v),
      fresh: false,
      cell: HONEY_ICON[v]!,
      art: jarArt,
      tint: HONEY_TINT[v],
      name: tt(`hive.varieties.${v}.honey`),
      about: tt(`misc.book.honey.${v}.about`),
      hint: tt(`misc.book.honey.${v}.hint`),
    }))
  if (tab.value === 'visitors')
    return ['cat', 'swarm', 'comb'].map((g) => ({
      key: g,
      found: !!props.guests?.includes(g),
      fresh: false,
      cell: GUEST_ART[g]!,
      art: GUEST_ART[g]!,
      rare: g !== 'cat',
      name: tt(`misc.book.guests.${g}.name`),
      about: tt(`misc.book.guests.${g}.about`),
      hint: tt(`misc.book.guests.${g}.hint`),
    }))
  return bookCells(collection.value.bees, collection.value.seen).map((c, i) => ({
    key: c.kind ?? `empty-${i}`,
    found: c.found,
    fresh: c.fresh,
    cell: c.kind ? ART[c.kind] : unknownBee,
    art: c.kind ? ART[c.kind] : unknownBee,
    rare: !!c.kind && c.kind !== 'common',
    live: c.kind ?? undefined,
    name: c.kind ? nameOf(c.kind) : '',
    about: c.kind ? tt(`misc.book.bees.${c.kind}.about`) : '',
    hint: c.kind ? tt(`misc.book.bees.${c.kind}.hint`) : t('misc.book.hint'),
  }))
})
/** Соты разворота: пчёлы — 3 + 2 + 3, мёд и гости — одним рядом. */
const rows = computed(() =>
  tab.value === 'bees'
    ? [
        [0, 1, 2],
        [3, 4],
        [5, 6, 7],
      ]
    : [entries.value.map((_, i) => i)],
)
const foundCount = computed(() => entries.value.filter((c) => c.found).length)
/** Выбранная сота раздела (номер); книга открывается на только что найденной пчеле или на золотой. */
const selected = ref<number>(
  Math.max(
    0,
    bookCells(collection.value.bees, collection.value.seen).findIndex(
      (c) => c.kind === (props.fresh ?? 'golden') && c.found,
    ),
  ),
)
const current = computed(() => entries.value[selected.value] ?? entries.value[0]!)
/** Узкий экран: показана карточка записи (иначе соты). */
const detail = ref(!!props.fresh)
const freshShown = ref(props.fresh ?? null)
function openTab(id: TabId) {
  tab.value = id
  // в новом разделе — первая найденная запись
  selected.value = Math.max(
    0,
    entries.value.findIndex((e) => e.found),
  )
  detail.value = false
  freshShown.value = null
}
function choose(i: number) {
  selected.value = i
  detail.value = true
  const e = entries.value[i]
  if (e?.live && e.found) {
    markBeeSeen(e.live)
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
    kind = current.value.live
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
  const kind = current.value.live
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
          v-for="item in TABS"
          :key="item.id"
          class="bee-book__tab"
          :class="{ 'bee-book__tab--active': item.id === tab }"
          :disabled="!item.open"
          :aria-pressed="item.id === tab"
          :title="
            item.open ? tt(`misc.book.tabs.${item.id}`) : `${tt(`misc.book.tabs.${item.id}`)} · ${t('misc.book.soon')}`
          "
          :aria-label="tt(`misc.book.tabs.${item.id}`)"
          @click="openTab(item.id)"
        >
          <img :src="item.icon" alt="" />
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
        <h2 class="bee-book__heading">{{ tt(`misc.book.tabs.${tab}`) }}</h2>
        <p class="bee-book__sub">
          {{ t('misc.book.progress', { n: String(foundCount), total: String(entries.length) }) }}
        </p>
        <div class="bee-book__cells">
          <div v-for="(row, r) in rows" :key="`${tab}-${r}`" class="bee-book__row">
            <button
              v-for="i in row"
              :key="entries[i]!.key"
              class="bee-book__cell"
              :class="{ 'bee-book__cell--found': entries[i]!.found, 'bee-book__cell--fresh': entries[i]!.fresh }"
              :aria-pressed="selected === i"
              :aria-label="entries[i]!.found ? entries[i]!.name : tt(STATE[tab].unknown)"
              @click="choose(i)"
            >
              <img v-if="entries[i]!.found" :src="entries[i]!.cell" alt="" />
              <template v-else>
                <img class="bee-book__silhouette" :src="entries[i]!.cell" alt="" />
                <img class="bee-book__question" :src="unknownIcon" alt="" />
              </template>
            </button>
          </div>
        </div>
        <div class="bee-book__progress" aria-hidden="true">
          <i :style="{ width: `${(foundCount / entries.length) * 100}%` }"></i>
        </div>
      </section>

      <section class="bee-book__page bee-book__page--detail" aria-live="polite">
        <template v-if="current.found">
          <p v-if="current.live && freshShown === current.live" class="bee-book__fresh">{{ t('misc.book.fresh') }}</p>
          <h2 class="bee-book__heading">{{ current.name }}</h2>
          <div class="bee-book__hero" :class="{ 'bee-book__hero--rare': current.rare }">
            <img
              v-show="!current.live || !ready"
              class="bee-book__portrait"
              :class="{ 'bee-book__portrait--still': !current.live }"
              :src="current.art"
              :style="current.tint ? { filter: current.tint } : undefined"
              alt=""
            />
            <canvas
              v-if="current.live"
              v-show="ready"
              ref="live"
              class="bee-book__live"
              :aria-label="current.name"
              @click="play('curious')"
            ></canvas>
            <template v-if="current.rare">
              <img class="bee-book__shine" :src="sparkle" alt="" />
              <img class="bee-book__shine bee-book__shine--2" :src="sparkle" alt="" />
              <img class="bee-book__shine bee-book__shine--3" :src="sparkle" alt="" />
            </template>
          </div>
          <p class="bee-book__about">{{ current.about }}</p>
          <p class="bee-book__tag">
            <img :src="check" alt="" />
            {{ tt(STATE[tab].found) }}
          </p>
        </template>
        <template v-else>
          <h2 class="bee-book__heading">{{ tt(STATE[tab].unknown) }}</h2>
          <div class="bee-book__hero">
            <img class="bee-book__portrait bee-book__portrait--unknown" :src="current.cell" alt="" />
          </div>
          <!-- известная запись — подсказка, где её искать; пустое место — общая -->
          <p class="bee-book__about">{{ current.hint }}</p>
        </template>
      </section>

      <img class="bee-book__flowers" :src="flowers" alt="" />
      <img class="bee-book__branch" :src="branch" alt="" />
      <button class="bee-book__nav game-button game-button--build" @click="detail = false">
        {{ tab === 'bees' ? t('misc.book.all') : t('misc.book.back') }}
      </button>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
