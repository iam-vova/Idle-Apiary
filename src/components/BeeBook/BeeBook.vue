<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, watch, type FunctionalComponent } from 'vue'
import { useLocale } from '../../composables/useLocale'
import { loadCollection, markBeeSeen, markEntrySeen, type BeeKind } from '../../services/bee-collection'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_GROUPS,
  achievementIcon,
  loadAchievementsSeen,
  saveAchievementsSeen,
  type AchievementGroup,
  type AchievementStore,
} from '../../services/achievements'
import { formatPlayTime, loadRecords } from '../../services/scenario-records'
import { COMB_BOOST_SEC } from '../../services/map-events'
import { BEE_SKIN, BOOK_BEES, BOOK_GUESTS, bookCells, bookNews, entryKey, herbarium } from '../../view-models/bee-book'
import type { HiveLook } from '../../view-models/hive-looks'
import { GLADE_RULES, VARIETIES } from '../../game/model/config'
import { formatNumber, type MessageKey } from '../../i18n'
import candleUrl from '../../assets/wax-casting/candle.webp'
import starUrl from '../../assets/game-icons/star.webp'
import goldenUrl from '../../assets/herbarium/golden-bee.webp'
import BookBee from '../BookBee/BookBee.vue'
import SpineArt from '../SpineArt/SpineArt.vue'
import { awardsPage, hasAwardRig, loadAward } from '../../rendering/spine/awards'
import { useFocusTrap } from '../../composables/useFocusTrap'
import type { useGlade } from '../../composables/useGlade'
import { GUESTS as SPECIAL, STARS, type Guest } from '../../game/model/glade'
import { portrait as specialArt } from '../../services/glade-art'
import { gladePage, loadVisitors } from '../../rendering/spine/glade'
import { guestPower } from '../../view-models/glade'
import { sfx } from '../../audio/sfx'

/**
 * «Книга пасеки» — зелёный гербарий: на широком экране разворот (записи раздела слева, выбранная справа), на узком —
 * одна страница: записи или карточка со стрелкой назад. Пять закладок: пчёлы, растения, мёд, гости, достижения.
 * Когда открыта Цветочная поляна, у пчёл второй раздел — особые пчёлы с поляны (уровни и выбор улья).
 * Страница нарисована на сцене 1536 × 1024 (портрет 1024 × 1536) и целиком масштабируется под окно.
 */
export type BookTab = 'bees' | 'flowers' | 'honey' | 'visitors' | 'achievements'
const props = defineProps<{
  /** Только что найденная пчела: книга открывается на её странице. */
  fresh?: BeeKind | null
  /** С какой закладки открыть. */
  tab?: BookTab
  /** Гости, которых игрок уже ловил: cat, swarm, comb. */
  guests?: readonly string[]
  achievements: AchievementStore
  collection: ReturnType<typeof loadCollection>
  hiveLooks: readonly HiveLook[]
  progress?: Record<string, { now: number; goal: number }>
  /** Сорта грядок и ульев на пасеке сейчас — для подсказки гербария. */
  apiary?: { beds: readonly string[]; hives: readonly string[] }
  /** Открыта «Маленькая пасека»: лаванда и гречиха растут только в ней — в других историях подсказка ведёт туда. */
  campaign?: boolean
  /** Цветочная поляна: есть — в книге закладка особых пчёл с выбором улья. */
  glade?: ReturnType<typeof useGlade>
  /** Особая пчела, на странице которой открыть книгу; `choose` сразу показывает ульи. */
  special?: { id?: Guest; choose?: boolean }
}>()
const emit = defineEmits<{ close: []; look: [id: number, kind: BeeKind | null]; summon: [] }>()
const { t } = useLocale()
const tt = (key: string, params?: Record<string, string>) => t(key as MessageKey, params)

// --- Картинки: три листа (пчёлы, рамки и закладки, гости) и отдельные файлы ---
const FILES = import.meta.glob<string>('../../assets/herbarium/*.webp', { eager: true, import: 'default' })
const file = (id: string) => FILES[`../../assets/herbarium/${id}.webp`]
const SHEETS: Record<string, [number, number]> = {
  collection: [1774, 887],
  stamps: [1254, 1254],
  encounters: [1254, 1254],
}
const FRAMES: Record<string, [string, number, number, number, number]> = {
  stamp: ['stamps', 32, 114, 572, 561],
  picked: ['stamps', 637, 114, 582, 561],
  tab: ['stamps', 42, 774, 563, 365],
  'tab-on': ['stamps', 652, 774, 563, 365],
  ...Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => [`bee${i}`, ['collection', 3 + (i % 4) * 443, i < 4 ? 3 : 446, 437, 434]]),
  ),
  cat: ['encounters', 0, 0, 627, 627],
  swarm: ['encounters', 627, 0, 627, 627],
  comb: ['encounters', 0, 627, 627, 627],
  fair: ['encounters', 627, 627, 627, 627],
}
/** Картинка книги: кадр листа или отдельный файл (id), либо готовый адрес (src). */
const Art: FunctionalComponent<{ id?: string; src?: string; extra?: string }> = ({ id = '', src, extra }) => {
  const frame = FRAMES[id]
  const classes = ['bee-book__art', id && `bee-book__art--${id}`, frame && `bee-book__art--${frame[0]}`, extra]
  if (!frame)
    return h('span', {
      class: classes,
      style: { backgroundImage: `url("${src ?? file(id)}")` },
      'aria-hidden': 'true',
    })
  const [sheet, x, y, w, hh] = frame,
    [sw, sh] = SHEETS[sheet]!
  return h('span', { class: classes, 'aria-hidden': 'true' }, [
    h('i', {
      style: {
        backgroundImage: `url("${file(sheet)}")`,
        backgroundSize: `${(sw / w) * 100}% ${(sh / hh) * 100}%`,
        backgroundPosition: `${(100 * x) / (sw - w)}% ${(100 * y) / (sh - hh)}%`,
      },
    }),
  ])
}

// --- Записи ---
const TABS: { id: BookTab; icon: string }[] = [
  { id: 'bees', icon: 'bee-tab' },
  { id: 'flowers', icon: 'flower-tab' },
  { id: 'honey', icon: 'honey-tab' },
  { id: 'visitors', icon: 'icon-visitors' },
  { id: 'achievements', icon: 'trophy' },
]
/** Скин живой пчелы книги для вида. */
const HERBARIUM_INDEX = ACHIEVEMENTS.findIndex((a) => a.id === 'full-herbarium')
const HERBARIUM_AWARD = ACHIEVEMENTS[HERBARIUM_INDEX]!
const FLOWER_ART = ['clover', 'lavender', 'buckwheat']
const JAR_ART = ['meadow', 'purple', 'dark']
/** Пчела сорта на листе пчёл: лесная, лавандовая, гречишная. */
const VARIETY_BEE = [0, 2, 3]
const GUESTS = BOOK_GUESTS
const STORIES = ['apiary', 'jar', 'statue'] as const
const STATUE_AWARD = ACHIEVEMENTS.find((a) => a.id === 'statue-done')!
/** Лучшее время истории — для достижений за прохождение. */
const RECORD_OF: Record<string, (typeof STORIES)[number]> = {
  'apiary-done': 'apiary',
  'jar-done': 'jar',
  'jar-sprint': 'jar',
  'statue-done': 'statue',
}

interface Tile {
  art?: string
  src?: string
  found: boolean
  fresh?: boolean
  caption?: string
  name: string
}
interface Step {
  art: string
  /** Картинка не из книги (свеча из мини-игры). */
  src?: string
  label: string
  go?: [BookTab, number]
}
type Steps =
  | { kind: 'trail'; items: Step[] }
  | { kind: 'gifts'; items: Step[] }
  | { kind: 'rewards' }
  | { kind: 'progress'; now: number; goal: number }
  | { kind: 'record'; time: string }
  | { kind: 'wreath' }
  | { kind: 'level'; level: number; max: number; next: string; hint?: string }
interface Page {
  title: string
  hero: {
    art?: string
    src?: string
    lockedAward?: boolean
    glint?: boolean
    flower?: boolean
    unknown?: boolean
    /** Живая пчела (скин Spine) поверх картинки. */
    live?: string
    /** Живой значок достижения (скелет Spine) поверх картинки. */
    award?: string
    /** Живая особая пчела с поляны (скин Spine поляны). */
    special?: Guest
    /** Звёзды редкости под названием (особые пчёлы) и подпись редкости рядом. */
    stars?: number
    grade?: string
  }
  meta?: string
  text: string
  steps?: Steps
  status: { icon?: string; text: string; ochre?: boolean }
}

const collection = ref(props.collection)
// Пока книга открыта, на пасеке может созреть первый мёд нового сорта.
watch(
  () => props.collection,
  (next) => (collection.value = next),
)
const records = loadRecords()
const cells = computed(() => bookCells(collection.value.bees, collection.value.seen))
const honeyFound = (i: number) => collection.value.honey.includes(VARIETIES[i]!)
const plants = computed(() => herbarium(collection.value.honey))
const flowerFound = (i: number) => plants.value.includes(VARIETIES[i]!)
const guestFound = (i: number) => !!props.guests?.includes(GUESTS[i]!)
const guestCount = (i: number) => [props.achievements.cats, props.achievements.swarms, props.achievements.combs][i]!
const won = (id: string) => !!props.achievements.unlocked[id]
/** Уровень особой пчелы с поляны; 0 — ещё не призвана. */
const level = (id: Guest) => props.glade?.profile.value.collection[id] ?? 0
const firstSpecial = () => SPECIAL.find((id) => level(id)) ?? SPECIAL[0]!
const honeyName = (i: number) => tt(`hive.varieties.${VARIETIES[i]}.honey`)
const flowerName = (i: number) => tt(`hive.varieties.${VARIETIES[i]}.name`)
/**
 * Подпись плитки мёда: первое слово названия («Луговой», «Meadow»). Где первое слово у всех сортов одно и то же
 * («Miel de…», «Miód…»), — название растения: иначе три плитки подписаны одинаково.
 */
const honeyCaption = (i: number) => {
  const first = (k: number) => honeyName(k).split(' ')[0]
  return VARIETIES.some((_, k) => k !== i && first(k) === first(i)) ? flowerName(i) : first(i)
}
const beeName = (kind: BeeKind | null) => (kind ? tt(`misc.book.bees.${kind}.name`) : t('misc.book.whoIsIt'))
const story = (s: (typeof STORIES)[number]) => tt(`misc.scenarios.cards.${s}.title`)
const trail = (key: string) => tt(`misc.book.trail.${key}`)

/** Когда раздел достижений смотрели до этого открытия книги: позже полученные светятся как новые до закрытия. */
const achievementsSeen = loadAchievementsSeen()
const news = computed(() =>
  bookNews({
    honey: collection.value.honey,
    guests: props.guests ?? [],
    seenEntries: collection.value.seenEntries,
    unlocked: props.achievements.unlocked,
    achievementsSeen,
  }),
)
/** Раздел достижений открыт в этот раз: его точка на закладке гаснет; новые значки светятся, пока их не откроют. */
const achievementsViewed = ref(false)
/** Достижения, чью страницу уже открыли в этот раз: их точка гаснет сразу. */
const awardsOpened = ref<string[]>([])
/** Точка на закладке: в разделе есть непросмотренная находка. */
const tabNew = computed<Record<BookTab, boolean>>(() => ({
  bees: cells.value.some((c) => c.fresh),
  flowers: news.value.flowers.some(Boolean),
  honey: news.value.honey.some(Boolean),
  visitors: news.value.visitors.some(Boolean),
  achievements: !achievementsViewed.value && Object.values(news.value.achievements).some(Boolean),
}))
const tiles = computed<Record<BookTab, Tile[]>>(() => ({
  bees: [
    ...cells.value.map((c, i) => ({
      art: `bee${i}`,
      found: c.found,
      fresh: c.fresh,
      name: beeName(c.found ? c.kind : null),
    })),
    ...(props.glade ? SPECIAL.map((id) => ({ src: specialArt(id), found: !!level(id), name: tt(`glade.${id}`) })) : []),
  ],
  flowers: FLOWER_ART.map((art, i) => ({
    art,
    found: flowerFound(i),
    fresh: news.value.flowers[i],
    caption: flowerName(i),
    name: flowerName(i),
  })),
  honey: JAR_ART.map((art, i) => ({
    art,
    found: honeyFound(i),
    fresh: news.value.honey[i],
    caption: honeyCaption(i),
    name: honeyName(i),
  })),
  visitors: GUESTS.map((g, i) => ({
    art: g,
    found: guestFound(i),
    fresh: news.value.visitors[i],
    caption: tt(`misc.book.guests.${g}.name`),
    name: tt(`misc.book.guests.${g}.name`),
  })),
  achievements: ACHIEVEMENTS.map((a) => ({
    src: achievementIcon(a, won(a.id)),
    found: won(a.id),
    fresh: !!news.value.achievements[a.id] && !awardsOpened.value.includes(a.id),
    name: a.title,
  })),
}))
const groups = computed(() =>
  (Object.keys(ACHIEVEMENT_GROUPS) as AchievementGroup[]).map((group) => {
    const items = ACHIEVEMENTS.flatMap((a, i) => (a.group === group ? [i] : []))
    return {
      group,
      title: ACHIEVEMENT_GROUPS[group],
      items,
      won: items.filter((i) => tiles.value.achievements[i]!.found).length,
    }
  }),
)

const tab = ref<BookTab>(props.special && props.glade ? 'bees' : (props.tab ?? 'bees'))
/** Особые пчёлы идут в разделе пчёл после восьми пчёл книги. */
const SPECIAL_AT = BOOK_BEES.length
const freshSlot = props.fresh ? cells.value.findIndex((c) => c.kind === props.fresh) : -1
/** Выбранная запись каждого раздела. */
const picked = ref<Record<BookTab, number>>({
  bees:
    props.special && props.glade
      ? SPECIAL_AT + Math.max(0, SPECIAL.indexOf(props.special.id ?? firstSpecial()))
      : Math.max(0, freshSlot),
  flowers: 0,
  honey: 0,
  visitors: 0,
  achievements: Math.max(
    0,
    ACHIEVEMENTS.findIndex((a) => !won(a.id)),
  ),
})
/** Живой значок какого достижения уже нарисован (картинку под ним можно прятать). */
const awardReady = ref<string | null>(null)
const awardLoaders = new Map<string, () => ReturnType<typeof loadAward>>()
/** Один и тот же загрузчик на значок: SpineArt перезагружается только при смене достижения. */
function awardLoader(id: string) {
  let f = awardLoaders.get(id)
  if (!f) awardLoaders.set(id, (f = () => loadAward(id)))
  return f
}
/** Живая пчела загрузилась: картинку под ней можно прятать. */
const liveReady = ref(false)
/** Какая живая особая пчела уже нарисована. */
const specialReady = ref<Guest | null>(null)
/** Ряды плиток: без поляны 3 + 2 + 3; с поляной по четыре в ряд, ниже раздел особых пчёл. */
const rows = props.glade
  ? [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
    ]
  : [
      [0, 1, 2],
      [3, 4],
      [5, 6, 7],
    ]
const specialRows = [
  [0, 1, 2, 3],
  [4, 5, 6],
].map((row) => row.map((i) => i + SPECIAL_AT))
const specialFound = computed(() => SPECIAL.filter((id) => level(id)).length)
/** Радость (happy) — только у только что найденной пчелы, один раз за открытие книги. */
const freshShown = ref(freshSlot < 0)
/** Узкий экран: открыта карточка записи. */
const detail = ref(freshSlot >= 0 || !!props.special?.id)
const index = computed(() => picked.value[tab.value])
const choosing = ref(!!props.special?.choose && !!props.special.id)
const selectedBee = computed(() => {
  const bee = cells.value[index.value]
  return tab.value === 'bees' && bee?.found && props.hiveLooks.length ? bee.kind : null
})
watch([tab, index, detail], () => (choosing.value = false))
const found = computed(() => tiles.value[tab.value].filter((x) => x.found).length)

function beePage(i: number): Page {
  const cell = cells.value[i]!,
    kind = cell.kind
  if (!kind)
    return {
      title: t('misc.book.whoIsIt'),
      hero: { art: `bee${i}`, unknown: true },
      text: t('misc.book.future'),
      status: { icon: 'lock', text: t('misc.book.unknown'), ochre: true },
    }
  const v = ({ common: 0, scout: 0, lavender: 1, buckwheat: 2 } as Partial<Record<BeeKind, number>>)[kind]
  const items: Step[] =
    v !== undefined
      ? [
          { art: FLOWER_ART[v]!, label: flowerName(v), go: ['flowers', v] },
          { art: `bee${i}`, label: trail('bee') },
          { art: 'hive', label: tt('buildings.build.hive.title') },
        ]
      : kind === 'wax'
        ? [
            { art: 'melter', label: tt('buildings.build.melter.title') },
            { art: '', src: candleUrl, label: trail('candles') },
            { art: `bee${i}`, label: trail('bee') },
          ]
        : kind === 'dew'
          ? [
              { art: 'well', label: tt('buildings.build.well.title') },
              { art: 'water', label: trail('water') },
              { art: `bee${i}`, label: trail('bee') },
            ]
          : kind === 'festive'
            ? [
                { art: 'fair', label: story('apiary') },
                { art: 'final-jar', label: story('jar') },
                // статуя под покрывалом, пока её не открыли
                won('statue-done')
                  ? { art: 'final-statue', label: story('statue') }
                  : { art: '', src: achievementIcon(STATUE_AWARD, false), label: story('statue') },
              ]
            : JAR_ART.map((art, k) => ({ art, label: honeyName(k), go: ['honey', k] as [BookTab, number] }))
  return {
    title: cell.found ? beeName(kind) : t('misc.book.whoIsIt'),
    // золотая перерисована без короны, а её скелет Spine ещё с короной: в книге пока статичная картинка
    hero:
      kind === 'golden'
        ? { art: `bee${i}`, src: cell.found ? goldenUrl : undefined, glint: cell.found, unknown: !cell.found }
        : { art: `bee${i}`, glint: cell.found, unknown: !cell.found, live: cell.found ? BEE_SKIN[kind] : undefined },
    meta: cell.found ? undefined : t('misc.book.howTo'),
    text: tt(`misc.book.bees.${kind}.${cell.found ? 'about' : 'hint'}`),
    steps: { kind: 'trail', items },
    status: cell.found
      ? { icon: 'book-check', text: t('misc.book.inCollection') }
      : { icon: 'lock', text: t('misc.book.unknown'), ochre: true },
  }
}
function chain(i: number): Steps {
  return {
    kind: 'trail',
    items: [
      { art: FLOWER_ART[i]!, label: flowerName(i), go: ['flowers', i] },
      { art: `bee${VARIETY_BEE[i]}`, label: trail('bee'), go: ['bees', VARIETY_BEE[i]!] },
      { art: JAR_ART[i]!, label: honeyName(i), go: ['honey', i] },
    ],
  }
}
function guestPage(i: number): Page {
  const g = GUESTS[i]!,
    seen = guestFound(i)
  const steps: Steps =
    g === 'cat'
      ? {
          kind: 'gifts',
          items: (['coin', 'final-jar', 'bar'] as const).map((art, k) => ({ art, label: story(STORIES[k]!) })),
        }
      : g === 'swarm'
        ? { kind: 'rewards' }
        : {
            kind: 'trail',
            items: [
              { art: 'hive', label: trail('byHive') },
              { art: 'honey-tab', label: trail('double') },
              { art: 'clock', label: tt('misc.book.trail.seconds', { n: String(COMB_BOOST_SEC) }) },
            ],
          }
  return {
    title: tt(`misc.book.guests.${g}.name`),
    hero: { art: g, glint: seen && g !== 'swarm', unknown: !seen },
    meta: seen ? undefined : t('misc.book.howTo'),
    text: tt(`misc.book.guests.${g}.${seen ? 'about' : 'hint'}`),
    steps,
    status: seen
      ? {
          icon: 'book-check',
          text: `${t('misc.book.chapter', { n: String(i + 1) })} · ${t('misc.book.met', { n: formatNumber(guestCount(i)) })}`,
        }
      : { icon: 'lock', text: t('misc.book.unknownGuest'), ochre: true },
  }
}
function awardPage(i: number): Page {
  const a = ACHIEVEMENTS[i]!,
    earned = won(a.id),
    // статуя под покрывалом, пока её не открыли
    rig = earned ? a.id : a.id === 'statue-done' ? 'statue-done-locked' : undefined
  const p = earned ? undefined : props.progress?.[a.id]
  const best = earned && RECORD_OF[a.id] ? records[RECORD_OF[a.id]!]?.bestMs : undefined
  return {
    title: a.title,
    hero: {
      src: achievementIcon(a, earned),
      award: rig && hasAwardRig(rig) ? rig : undefined,
      lockedAward: !earned,
      glint: earned,
    },
    text: `${a.text}.`,
    steps: p
      ? { kind: 'progress', now: p.now, goal: p.goal }
      : best !== undefined
        ? { kind: 'record', time: formatPlayTime(best) }
        : earned
          ? { kind: 'wreath' }
          : undefined,
    status: earned
      ? { icon: 'book-check', text: t('misc.book.received') }
      : { text: t('misc.book.locked'), ochre: true },
  }
}
const RARITY = { 3: 'base', 4: 'epic', 5: 'legendary' } as const
/** Где живёт особая пчела в этой истории. */
const homeOf = (id: Guest) => props.glade?.sites.value.find((s) => s.kind === id)
function specialPage(i: number): Page {
  const id = SPECIAL[i]!,
    lv = level(id),
    home = homeOf(id)
  return {
    title: tt(`glade.${id}`),
    hero: {
      src: specialArt(id),
      glint: !!lv,
      unknown: !lv,
      special: lv ? id : undefined,
      stars: STARS[id],
      grade: tt(`glade.${RARITY[STARS[id]]}`),
    },
    meta: lv ? '' : t('misc.book.howTo'),
    text: lv ? guestPower(id, lv) : t('misc.book.special.hint'),
    // прокачка: уровень точками и что даст следующий повтор
    steps: lv
      ? {
          kind: 'level',
          level: lv,
          max: GLADE_RULES.maxLevel,
          // на максимуме вместо следующего бонуса — сколько янтаря даст повтор
          next:
            lv < GLADE_RULES.maxLevel
              ? t('misc.book.special.next', { n: String(lv + 1), bonus: guestPower(id, lv + 1) })
              : t('misc.book.special.refund', { n: String(GLADE_RULES.refund[STARS[id]]) }),
          hint: lv < GLADE_RULES.maxLevel ? t('misc.book.special.howLevel') : undefined,
        }
      : undefined,
    status: !lv
      ? { icon: 'lock', text: t('misc.book.special.locked'), ochre: true }
      : home
        ? { icon: 'book-check', text: t('glade.here', { n: home.index }) }
        : { icon: 'hive', text: t('misc.book.special.free'), ochre: true },
  }
}
/** Выбор улья для открытой особой пчелы: как выбор вида улья у пчёл книги. */
const selectedSpecial = computed(() => {
  const id = tab.value === 'bees' ? SPECIAL[index.value - SPECIAL_AT] : undefined
  return id && level(id) && props.glade ? id : null
})
function settle(site: string, id: Guest, remove: boolean) {
  if (props.glade?.move(site, remove ? null : id) && !remove) sfx.bee()
}
const page = computed<Page>(() => {
  const i = index.value
  switch (tab.value) {
    case 'bees':
      return i >= SPECIAL_AT ? specialPage(i - SPECIAL_AT) : beePage(i)
    case 'flowers':
      return {
        title: flowerName(i),
        hero: { art: FLOWER_ART[i], flower: true, unknown: !flowerFound(i) },
        text: tt(`misc.book.flowers.${VARIETIES[i]}.about`),
        steps: chain(i),
        status: flowerFound(i)
          ? { icon: 'book-check', text: t('misc.book.inCollection') }
          : { icon: 'lock', text: t('misc.book.locked'), ochre: true },
      }
    case 'honey':
      return {
        title: honeyName(i),
        hero: { art: JAR_ART[i], glint: honeyFound(i), unknown: !honeyFound(i) },
        meta: honeyFound(i) ? undefined : t('misc.book.howTo'),
        text:
          !honeyFound(i) && i > 0 && props.campaign === false
            ? t('misc.book.herbarium.campaign')
            : tt(`misc.book.honey.${VARIETIES[i]}.${honeyFound(i) ? 'about' : 'hint'}`),
        steps: chain(i),
        status: honeyFound(i)
          ? { icon: 'honey-tab', text: t('misc.book.foundHoney'), ochre: true }
          : { icon: 'lock', text: t('misc.book.unknownHoney'), ochre: true },
      }
    case 'visitors':
      return guestPage(i)
    default:
      return awardPage(i)
  }
})

// --- Переходы ---
function openTab(id: BookTab) {
  tab.value = id
  detail.value = false
}
/**
 * Выбранная плитка в рамке — только в развороте, где запись видна рядом. В портрете запись открывается
 * отдельной страницей, и рамка читалась бы как выбор: там все открытые плитки одинаковые.
 */
const isPicked = (i: number) => !portrait.value && index.value === i
/** Галочка: в развороте — у выбранной найденной записи; в портрете — у каждой изученной (не новой) находки. */
const sealed = (i: number, item: { found: boolean; fresh?: boolean }) =>
  item.found && (portrait.value ? !item.fresh : index.value === i)
/**
 * Портрет, «Растения»: подсказка про первое растение, которого нет в гербарии, по тому, что уже стоит на пасеке
 * (растение попадает в гербарий с первым мёдом своего сорта).
 */
const herbariumHint = computed(() => {
  const i = tiles.value.flowers.findIndex((f) => !f.found)
  if (i < 0) return t('misc.book.herbarium.done')
  if (i > 0 && props.campaign === false) return t('misc.book.herbarium.campaign')
  const v = VARIETIES[i]!,
    bed = props.apiary?.beds.includes(v),
    hive = props.apiary?.hives.includes(v)
  return tt(`misc.book.herbarium.${v}.${bed && hive ? 'wait' : bed ? 'hive' : hive ? 'bed' : 'both'}`)
})
/** Портрет: свайп по странице записи листает соседние записи раздела (пчёл, растения…). */
let swipe: { x: number; y: number } | null = null
function swipeStart(e: PointerEvent) {
  swipe = portrait.value && detail.value ? { x: e.clientX, y: e.clientY } : null
}
function swipeEnd(e: PointerEvent) {
  if (!swipe) return
  const dx = e.clientX - swipe.x,
    dy = e.clientY - swipe.y
  swipe = null
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
  const next = index.value + (dx < 0 ? 1 : -1)
  if (next >= 0 && next < tiles.value[tab.value].length) picked.value[tab.value] = next
}
function choose(i: number) {
  picked.value[tab.value] = i
  detail.value = true
}
function go([id, i]: [BookTab, number]) {
  tab.value = id
  choose(i)
}
/** Открытая страница — находка просмотрена; открытый раздел достижений — все новые значки просмотрены. */
watch(
  [tab, index],
  () => {
    const i = index.value
    if (tab.value === 'achievements') {
      if (!achievementsViewed.value) {
        achievementsViewed.value = true
        saveAchievementsSeen()
      }
      const id = ACHIEVEMENTS[i]?.id
      if (id && !awardsOpened.value.includes(id)) awardsOpened.value = [...awardsOpened.value, id]
    }
    const cell = tab.value === 'bees' ? cells.value[i] : undefined
    const key =
      tab.value === 'flowers' && news.value.flowers[i]
        ? entryKey('flower', VARIETIES[i]!)
        : tab.value === 'honey' && news.value.honey[i]
          ? entryKey('honey', VARIETIES[i]!)
          : tab.value === 'visitors' && news.value.visitors[i]
            ? entryKey('guest', GUESTS[i]!)
            : null
    if (cell?.kind && cell.fresh) markBeeSeen(cell.kind)
    else if (key) markEntrySeen(key)
    else return
    collection.value = loadCollection()
  },
  { immediate: true },
)

// --- Сцена: масштаб под окно, портрет на узком экране, подгонка шрифтов под строку ---
const stage = ref<HTMLElement>()
const scale = ref(1)
const portrait = ref(false)
function fit() {
  const w = document.documentElement.clientWidth,
    hh = document.documentElement.clientHeight
  portrait.value = w / hh < 1.02
  scale.value = Math.min(w / (portrait.value ? 900 : 1490), hh / (portrait.value ? 1600 : 1020))
  void nextTick(fitText)
}
/** Заголовки и подписи уменьшаются, пока не влезут в своё место (длинные названия на других языках). */
const FIT: [string, number, number][] = [
  ['h1', 50, 31],
  ['h2', 46, 26],
  ['.bee-book__copy', 28, 20],
  ['.bee-book__status', 25, 18],
  ['.bee-book__step-label', 21, 16],
  ['.bee-book__caption', 29, 20],
  ['h3', 26, 19],
]
function fitText() {
  for (const [q, max, min] of FIT)
    stage.value?.querySelectorAll<HTMLElement>(q).forEach((e) => {
      if (!e.clientWidth) return
      let n = max
      e.style.fontSize = `${n}px`
      while (n > min && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1))
        e.style.fontSize = `${--n}px`
    })
}
watch([tab, index, detail], () => void nextTick(fitText))
watch([tab, index], () => (freshShown.value = true))
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.repeat) return
  e.stopImmediatePropagation()
  if (choosing.value) choosing.value = false
  else if (portrait.value && detail.value) detail.value = false
  else emit('close')
}
onMounted(() => {
  fit()
  addEventListener('resize', fit)
  addEventListener('keydown', onKey, true)
  void document.fonts?.ready.then(fitText)
})
onBeforeUnmount(() => {
  removeEventListener('resize', fit)
  removeEventListener('keydown', onKey, true)
})
// окно держит фокус клавиатуры: Tab и Enter не достают до карты за ним
const dialogEl = ref<HTMLElement>()
useFocusTrap(dialogEl)
</script>

<template>
  <div
    class="bee-book"
    ref="dialogEl"
    role="dialog"
    aria-modal="true"
    :aria-label="t('misc.book.title')"
    @click.self="$emit('close')"
  >
    <svg class="bee-book__defs" width="0" height="0" aria-hidden="true">
      <defs>
        <filter id="bee-book-clean" color-interpolation-filters="sRGB">
          <feComponentTransfer><feFuncA type="linear" slope="1.77" intercept="-.68" /></feComponentTransfer>
        </filter>
        <filter id="bee-book-edge" color-interpolation-filters="sRGB">
          <feComponentTransfer><feFuncA type="linear" slope="1.28" intercept="-.24" /></feComponentTransfer>
        </filter>
        <filter id="bee-book-latent" color-interpolation-filters="sRGB">
          <feFlood flood-color="#ac6d26" result="sepia" />
          <feComposite in="sepia" in2="SourceGraphic" operator="in" />
        </filter>
        <g id="bee-book-sprig" fill="currentColor">
          <path fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" d="M6 37 Q36 39 74 10" />
          <path
            d="M32 34Q8 21 5 8Q32 11 32 34M49 26Q29 19 30 3Q49 8 49 26M57 21Q63 0 84 3Q76 17 57 21M45 29Q60 20 76 25Q62 40 45 29M25 36Q43 28 55 40Q40 49 25 36"
          />
        </g>
      </defs>
    </svg>
    <div
      ref="stage"
      class="bee-book__stage"
      :class="{ 'bee-book__stage--portrait': portrait, 'bee-book__stage--detail': detail }"
      :style="{ '--k': scale }"
      :data-section="tab"
    >
      <div class="bee-book__shadow" aria-hidden="true"><div class="bee-book__paper"></div></div>
      <nav class="bee-book__nav" :aria-label="t('misc.book.title')">
        <button
          v-for="item in TABS"
          :key="item.id"
          class="bee-book__tab"
          :class="{ 'bee-book__tab--now': item.id === tab, 'bee-book__tab--new': tabNew[item.id] }"
          :aria-pressed="item.id === tab"
          :title="tt(`misc.book.tabs.${item.id}`)"
          :aria-label="tt(`misc.book.tabs.${item.id}`)"
          @click="openTab(item.id)"
        >
          <Art :id="item.id === tab ? 'tab-on' : 'tab'" extra="bee-book__frame" />
          <Art :id="item.icon" extra="bee-book__thumb" />
        </button>
      </nav>
      <button
        class="bee-book__close"
        :title="t('misc.book.close')"
        :aria-label="t('misc.book.close')"
        @click="$emit('close')"
      ></button>

      <div class="bee-book__left" :inert="portrait && detail">
        <div class="bee-book__heading">
          <h1>
            <svg class="bee-book__sprig bee-book__sprig--flipped" viewBox="0 0 90 48" aria-hidden="true">
              <use href="#bee-book-sprig" />
            </svg>
            {{ tt(`misc.book.tabs.${tab}`) }}
            <svg class="bee-book__sprig" viewBox="0 0 90 48" aria-hidden="true">
              <use href="#bee-book-sprig" />
            </svg>
          </h1>
          <p>
            {{ tt(`misc.book.count.${tab}`) }}
            <b>{{ t('misc.book.ofTotal', { n: String(found), total: String(tiles[tab].length) }) }}</b>
          </p>
          <div v-if="portrait && tab === 'flowers'" class="bee-book__herbarium-bar" aria-hidden="true">
            <i :style="{ width: `${(found / tiles.flowers.length) * 100}%` }"></i>
          </div>
        </div>

        <div v-if="tab === 'bees'" class="bee-book__queens" :class="{ 'bee-book__queens--glade': glade }">
          <template v-for="(group, g) in glade ? [rows, specialRows] : [rows]" :key="g">
            <h3 v-if="g" class="bee-book__special-head">
              {{ t('misc.book.special.title') }}
              <i></i>
              <span>{{ specialFound }} / {{ SPECIAL.length }}</span>
              <button class="bee-book__summon" :title="t('glade.title')" @click="emit('summon')">
                {{ t('glade.title') }} ›
              </button>
            </h3>
            <div v-for="row in group" :key="row[0]" class="bee-book__line">
              <button
                v-for="i in row"
                :key="i"
                class="bee-book__tile bee-book__tile--bee"
                :class="[
                  { 'bee-book__tile--current': isPicked(i), 'bee-book__tile--fresh': tiles.bees[i]!.fresh },
                  i >= SPECIAL_AT && `bee-book__tile--grade${STARS[SPECIAL[i - SPECIAL_AT]!]}`,
                ]"
                :aria-pressed="isPicked(i)"
                :title="tiles.bees[i]!.name"
                :aria-label="tiles.bees[i]!.name"
                @click="choose(i)"
              >
                <Art :id="isPicked(i) ? 'picked' : 'stamp'" extra="bee-book__frame" />
                <span class="bee-book__holder" :class="{ 'bee-book__holder--muted': !tiles.bees[i]!.found }">
                  <Art :id="tiles.bees[i]!.art" :src="tiles.bees[i]!.src" />
                </span>
                <!-- особая пчела: значок улья, если она в нём живёт; выбор показывает золотая рамка -->
                <Art
                  v-if="i >= SPECIAL_AT ? !!homeOf(SPECIAL[i - SPECIAL_AT]!) : sealed(i, tiles.bees[i]!)"
                  :id="i >= SPECIAL_AT ? 'hive' : 'book-check'"
                  :extra="i >= SPECIAL_AT ? 'bee-book__seal bee-book__seal--hive' : 'bee-book__seal'"
                />
              </button>
            </div>
          </template>
        </div>

        <div v-else-if="tab === 'achievements'" class="bee-book__awards">
          <div v-for="g in groups" :key="g.group" class="bee-book__family">
            <h3>
              {{ g.title }}
              <i></i>
              <span>{{ g.won }} / {{ g.items.length }}</span>
            </h3>
            <div class="bee-book__line bee-book__line--badges">
              <button
                v-for="i in g.items"
                :key="i"
                class="bee-book__tile bee-book__tile--badge"
                :class="{
                  'bee-book__tile--current': isPicked(i),
                  'bee-book__tile--fresh': tiles.achievements[i]!.fresh,
                }"
                :aria-pressed="isPicked(i)"
                :title="tiles.achievements[i]!.name"
                :aria-label="tiles.achievements[i]!.name"
                @click="choose(i)"
              >
                <Art :id="isPicked(i) ? 'picked' : 'stamp'" extra="bee-book__frame" />
                <span class="bee-book__holder" :class="{ 'bee-book__holder--muted': !tiles.achievements[i]!.found }">
                  <Art :src="tiles.achievements[i]!.src" />
                </span>
                <Art v-if="!tiles.achievements[i]!.found" id="lock" extra="bee-book__tiny-lock" />
              </button>
            </div>
          </div>
        </div>

        <div v-else class="bee-book__triple">
          <button
            v-for="(item, i) in tiles[tab]"
            :key="i"
            class="bee-book__tile bee-book__tile--entry"
            :class="{ 'bee-book__tile--current': isPicked(i), 'bee-book__tile--fresh': item.fresh }"
            :aria-pressed="isPicked(i)"
            :title="item.name"
            :aria-label="item.name"
            @click="choose(i)"
          >
            <Art :id="isPicked(i) ? 'picked' : 'stamp'" extra="bee-book__frame" />
            <span class="bee-book__holder" :class="{ 'bee-book__holder--muted': !item.found }">
              <Art :id="item.art" />
            </span>
            <Art v-if="sealed(i, item)" id="book-check" extra="bee-book__seal" />
            <span class="bee-book__caption">{{ item.caption }}</span>
          </button>
        </div>
        <button
          v-if="tab === 'flowers' && won(HERBARIUM_AWARD.id)"
          class="bee-book__herbarium-prize"
          @click="go(['achievements', HERBARIUM_INDEX])"
        >
          <Art :src="achievementIcon(HERBARIUM_AWARD)" />
          {{ HERBARIUM_AWARD.title }}
          <Art id="book-check" />
        </button>
        <p v-else-if="portrait && tab === 'flowers'" class="bee-book__herbarium">{{ herbariumHint }}</p>
      </div>

      <section
        class="bee-book__right"
        :class="{
          'bee-book__right--choosing': choosing,
          'bee-book__right--dressable': selectedBee || selectedSpecial,
          'bee-book__right--special': page.steps?.kind === 'level',
        }"
        aria-live="polite"
        :inert="portrait && !detail"
        @pointerdown="swipeStart"
        @pointerup="swipeEnd"
        @pointercancel="swipe = null"
      >
        <button
          class="bee-book__back"
          :title="t('misc.book.back')"
          :aria-label="t('misc.book.back')"
          @click="choosing ? (choosing = false) : (detail = false)"
        >
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path
              d="M20 6L10 16 20 26"
              fill="none"
              stroke="currentColor"
              stroke-width="5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <h2>{{ page.title }}</h2>
        <div v-if="page.hero.stars" class="bee-book__grade">
          <span :aria-label="`${page.hero.stars}★`">
            <img v-for="n in page.hero.stars" :key="n" :src="starUrl" alt="" />
          </span>
          <b :class="`bee-book__grade--${page.hero.stars}`">{{ page.hero.grade }}</b>
        </div>
        <div
          class="bee-book__figure"
          :class="{
            'bee-book__figure--locked-award': page.hero.lockedAward,
            'bee-book__figure--unknown': page.hero.unknown,
            'bee-book__figure--flower': page.hero.flower,
          }"
        >
          <svg class="bee-book__sprig bee-book__sprig--blind" viewBox="0 0 90 48" aria-hidden="true">
            <use href="#bee-book-sprig" />
          </svg>
          <div v-if="page.hero.flower" class="bee-book__satellite"><Art id="bee0" /></div>
          <div v-if="page.hero.flower" class="bee-book__washi"></div>
          <template v-if="page.hero.glint">
            <Art id="book-sparkle" extra="bee-book__glow bee-book__glow--one" />
            <Art id="book-sparkle" extra="bee-book__glow bee-book__glow--two" />
            <Art id="book-sparkle" extra="bee-book__glow bee-book__glow--three" />
          </template>
          <div class="bee-book__object">
            <Art
              v-show="
                !(page.hero.live && liveReady) &&
                !(page.hero.award && awardReady === page.hero.award) &&
                !(page.hero.special && specialReady === page.hero.special)
              "
              :id="page.hero.art"
              :src="page.hero.src"
              extra="bee-book__specimen"
            />
            <div v-if="page.hero.live" v-show="liveReady" class="bee-book__live">
              <BookBee :skin="page.hero.live" :intro="freshShown ? undefined : 'happy'" @ready="liveReady = true" />
            </div>
            <div v-if="page.hero.special" v-show="specialReady === page.hero.special" class="bee-book__live">
              <SpineArt
                :key="page.hero.special"
                :skin="page.hero.special"
                :page="gladePage"
                :load="loadVisitors"
                :unit="565"
                :lift="20"
                tap="happy"
                @ready="specialReady = page.hero.special ?? null"
              />
            </div>
            <div v-if="page.hero.award" v-show="awardReady === page.hero.award" class="bee-book__award">
              <SpineArt
                :key="page.hero.award"
                :load="awardLoader(page.hero.award)"
                :page="awardsPage(page.hero.award)"
                tap="tap"
                @ready="awardReady = page.hero.award ?? null"
              />
            </div>
          </div>
          <Art v-if="page.hero.unknown" id="lock" extra="bee-book__biglock" />
          <Art v-if="page.hero.lockedAward" id="lock" extra="bee-book__award-lock" />
        </div>
        <div class="bee-book__copy">
          <b v-if="page.meta">{{ page.meta }}</b>
          {{ page.text }}
        </div>

        <div v-if="page.steps?.kind === 'trail'" class="bee-book__trail">
          <svg viewBox="0 0 480 94" aria-hidden="true">
            <path
              d="M55 49C98 80 115 19 147 36S181 82 237 42C292 3 304 83 341 57S380 18 424 49"
              stroke="#be7c31"
              stroke-width="4"
              stroke-linecap="round"
              stroke-dasharray="3 11"
              fill="none"
            />
          </svg>
          <component
            :is="step.go && !(step.go[0] === tab && step.go[1] === index) ? 'button' : 'div'"
            v-for="(step, k) in page.steps.items"
            :key="k"
            class="bee-book__step"
            :class="{ 'bee-book__step--link': step.go && !(step.go[0] === tab && step.go[1] === index) }"
            :title="step.label"
            @click="step.go && !(step.go[0] === tab && step.go[1] === index) && go(step.go)"
          >
            <Art :id="step.art" :src="step.src" />
            <span class="bee-book__step-label">{{ step.label }}</span>
          </component>
        </div>
        <div v-else-if="page.steps?.kind === 'gifts'" class="bee-book__gifts">
          <div v-for="(step, k) in page.steps.items" :key="k" class="bee-book__step bee-book__step--gift">
            <Art :id="step.art" />
            <span class="bee-book__step-label">{{ step.label }}</span>
          </div>
        </div>
        <div v-else-if="page.steps?.kind === 'rewards'" class="bee-book__rewards">
          <Art id="bee0" />
          <strong>+1</strong>
          <em>{{ t('misc.book.orWord') }}</em>
          <Art id="coin" />
        </div>
        <div v-else-if="page.steps?.kind === 'progress'" class="bee-book__progress">
          <div>
            {{ t('misc.book.progressOf', { n: formatNumber(page.steps.now), total: formatNumber(page.steps.goal) }) }}
          </div>
          <div class="bee-book__track">
            <span :style="{ width: `${(page.steps.now / page.steps.goal) * 100}%` }"></span>
          </div>
        </div>
        <div v-else-if="page.steps?.kind === 'record'" class="bee-book__record">
          <Art id="clock" />
          <div>
            {{ t('misc.book.bestTime') }}
            <strong>{{ page.steps.time }}</strong>
          </div>
        </div>
        <div v-else-if="page.steps?.kind === 'level'" class="bee-book__level">
          <div
            class="bee-book__pips"
            role="img"
            :aria-label="t('misc.book.special.level', { n: String(page.steps.level), max: String(page.steps.max) })"
          >
            <span>
              {{ t('misc.book.special.level', { n: String(page.steps.level), max: String(page.steps.max) }) }}
            </span>
            <i v-for="n in page.steps.max" :key="n" :class="{ 'is-on': n <= page.steps.level }"></i>
          </div>
          <p>{{ page.steps.next }}</p>
          <small v-if="page.steps.hint">{{ page.steps.hint }}</small>
        </div>
        <div v-else-if="page.steps?.kind === 'wreath'" class="bee-book__wreath">
          <svg class="bee-book__sprig bee-book__sprig--flipped" viewBox="0 0 90 48" aria-hidden="true">
            <use href="#bee-book-sprig" />
          </svg>
          <Art id="trophy" />
          <svg class="bee-book__sprig" viewBox="0 0 90 48" aria-hidden="true"><use href="#bee-book-sprig" /></svg>
        </div>

        <div v-if="selectedBee" class="bee-book__dress">
          <button
            class="bee-book__apply"
            :class="{ 'bee-book__apply--go': !choosing }"
            :aria-expanded="choosing"
            @click="choosing = !choosing"
          >
            <Art :id="choosing ? 'book-check' : 'hive'" />
            {{ choosing ? t('misc.book.lookDone') : t('misc.book.chooseHive') }}
          </button>
          <div v-if="choosing" class="bee-book__targets">
            <p>{{ t('misc.book.lookHint') }}</p>
            <!-- облик, выбранный вручную, можно отменить: улей вернётся к облику по своему сорту -->
            <button
              v-for="(hive, n) in hiveLooks"
              :key="hive.id"
              :aria-pressed="hive.kind === selectedBee"
              :disabled="hive.kind === selectedBee && !hive.choice"
              :class="{ 'bee-book__undo': hive.kind === selectedBee && hive.choice }"
              @click="emit('look', hive.id, hive.kind === selectedBee ? null : selectedBee)"
            >
              <Art :id="`bee${BOOK_BEES.indexOf(hive.kind)}`" />
              <span>
                <b>
                  {{ t('hive.panel.title', { n: String(n + 1) }) }} · {{ t(`hive.varieties.${hive.variety}.name`) }}
                </b>
                <small>{{ beeName(hive.kind) }}</small>
              </span>
              <strong v-if="hive.kind === selectedBee && hive.choice">{{ t('misc.book.lookUndo') }}</strong>
              <Art v-else-if="hive.kind === selectedBee" id="book-check" />
            </button>
          </div>
        </div>
        <div v-else-if="selectedSpecial && glade" class="bee-book__dress bee-book__dress--special">
          <button
            class="bee-book__apply"
            :class="{ 'bee-book__apply--go': !choosing }"
            :aria-expanded="choosing"
            @click="choosing = !choosing"
          >
            <Art :id="choosing ? 'book-check' : 'hive'" />
            {{ choosing ? t('misc.book.lookDone') : homeOf(selectedSpecial) ? page.status.text : t('glade.hives') }}
          </button>
          <div v-if="choosing" class="bee-book__targets bee-book__targets--special">
            <p>{{ t('glade.one') }}</p>
            <p v-if="!glade.sites.value.length">{{ t('glade.none') }}</p>
            <button
              v-for="s in glade.sites.value"
              :key="s.site"
              :aria-pressed="s.kind === selectedSpecial"
              :disabled="glade.error.value || (!s.available && s.kind !== selectedSpecial)"
              @click="settle(s.site, selectedSpecial, s.kind === selectedSpecial)"
            >
              <Art v-if="s.kind" :src="specialArt(s.kind)" />
              <Art v-else id="hive" />
              <span>
                <b>{{ t('glade.hive', { n: s.index }) }} · {{ t(`hive.varieties.${s.variety}.name`) }}</b>
                <small>
                  {{ !s.available ? t('glade.needs') : s.kind ? t(`glade.${s.kind}`) : t('glade.available') }}
                </small>
              </span>
              <strong>
                {{
                  s.kind === selectedSpecial
                    ? t('glade.remove')
                    : homeOf(selectedSpecial)
                      ? t('glade.move')
                      : t('glade.join')
                }}
              </strong>
            </button>
          </div>
        </div>
        <div
          v-else
          class="bee-book__status"
          :class="{
            'bee-book__status--ochre': page.status.ochre,
            'bee-book__status--standalone': page.hero.lockedAward && !page.steps,
          }"
        >
          <Art v-if="page.status.icon" :id="page.status.icon" />
          <svg
            v-if="page.hero.lockedAward"
            class="bee-book__sprig bee-book__sprig--flipped"
            viewBox="0 0 90 48"
            aria-hidden="true"
          >
            <use href="#bee-book-sprig" />
          </svg>
          <span>{{ page.status.text }}</span>
          <svg v-if="page.hero.lockedAward" class="bee-book__sprig" viewBox="0 0 90 48" aria-hidden="true">
            <use href="#bee-book-sprig" />
          </svg>
        </div>
      </section>
    </div>
  </div>
</template>

<style lang="scss" src="./styles/component.scss"></style>
