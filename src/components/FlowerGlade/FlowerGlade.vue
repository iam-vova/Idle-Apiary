<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { useGlade } from '../../composables/useGlade'
import { useLocale } from '../../composables/useLocale'
import { formatNumber } from '../../i18n'
import { sfx } from '../../audio/sfx'
import {
  GUESTS,
  LEGENDS,
  STARS,
  isLegend,
  repeatAmber,
  drawOdds,
  guarantees,
  skill,
  type Guest,
  type Legend,
} from '../../game/model/glade'
import { GLADE_RULES as rules } from '../../game/model/config'
import { gladePage, loadBloom, loadVisitors } from '../../rendering/spine/glade'
import { portrait } from '../../services/glade-art'
import SpineArt from '../SpineArt/SpineArt.vue'
import GameButton from '../../ui/GameButton/GameButton.vue'
import GameIcon from '../../ui/GameIcon/GameIcon.vue'
import ticket from '../../assets/glade/ticket.webp'
import amber from '../../assets/glade/amber.webp'
import star from '../../assets/game-icons/star.webp'
import flower from '../../assets/glade/peony.webp'
import pollen from '../../assets/glade/pollen.webp'
import { celebrateGlade } from '../../rendering/glade-celebration'
import check from '../../assets/herbarium/book-check.webp'
import hive from '../../assets/herbarium/hive.webp'

const props = defineProps<{ control: ReturnType<typeof useGlade> }>()

const { profile: g, opened, prize, sites, target, choose, draw, buy, move, error } = props.control
const { t } = useLocale()
const dialog = ref<HTMLDialogElement>()
type Page = 'home' | 'rules' | 'mine' | 'homes'
type Step = 'idle' | 'opening' | 'arrival' | 'result'
const current = sites.value.find((s) => s.id === target.value)?.kind
const page = ref<Page>(target.value !== null && Object.keys(g.value.collection).length ? 'mine' : 'home')
const phase = ref<Step>('idle')
const featured = ref<Guest>(current ?? 'queen')
const owned = computed(() => GUESTS.filter((id) => !!g.value.collection[id]))
const homeOf = (id: Guest) => sites.value.find((s) => s.kind === id)
const home = computed(() => homeOf(featured.value))
const chance = computed(() => guarantees(g.value))
const rates = computed(() => drawOdds(g.value))
const grades = [3, 4, 5] as const
const rarity = { 3: 'base', 4: 'epic', 5: 'legendary' } as const
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const busy = computed(() => phase.value === 'opening' || phase.value === 'arrival')
const showingPrize = computed(() => phase.value === 'result' && !!prize.value)
const beeReady = ref(false),
  flowerReady = ref(false)
const portraits = ref<Partial<Record<Legend, boolean>>>({})
const skipped = ref(false)
const scene = ref<HTMLElement>()
const confetti = ref<HTMLCanvasElement>()
const celebrating = ref(false)
const legend = computed(() => (prize.value && isLegend(prize.value.kind) ? prize.value.kind : null))
watch(
  confetti,
  (canvas, _, cleanup) => {
    if (canvas && scene.value && legend.value) {
      cleanup(celebrateGlade(canvas, scene.value, legend.value, prize.value?.wish === legend.value))
    }
  },
  { flush: 'post' },
)
const guaranteedText = computed(() => (g.value.wish ? t('glade.guaranteed', { name: t(`glade.${g.value.wish}`) }) : ''))
const title = computed(() => {
  if (page.value === 'homes') return t('glade.hives')
  if (page.value === 'rules') return t('glade.details')
  if (page.value === 'mine') return t('glade.mine')
  if (busy.value) return t('glade.setting')
  if (showingPrize.value) return t(prize.value?.kind === prize.value?.wish ? 'glade.hit' : 'glade.received')
  return t('glade.title')
})
const skills = {
  berry: 'flight',
  mint: 'gather',
  blueberry: 'regen',
  bolt: 'flight',
  fairy: 'water',
  queen: 'swarm',
  luna: 'nectar',
} as const

function power(id: Guest) {
  return t(`glade.${skills[id]}`, { n: skill(id, g.value.collection[id] ?? 1) })
}
function levelLabel(level: number) {
  return t(level === rules.maxLevel ? 'glade.levelMax' : 'glade.level', { n: level })
}
const nextAmber = computed(() => (prize.value ? repeatAmber(prize.value.kind, prize.value.level) : 0))
const receipt = computed(() => {
  if (!prize.value) return ''
  const { refund, previous, level } = prize.value
  return refund
    ? t('glade.full', { n: refund })
    : previous
      ? t('glade.upgrade', { a: previous, b: level })
      : t('glade.new')
})
const payout = [
  ['orders', rules.orderAmber, amber],
  ['ticketBatch', 1, ticket],
  ['chapter', rules.chapter, amber],
  ['quarter', rules.milestone, amber],
  ['achievement', rules.achievement, amber],
  ['finish', rules.finish, ticket],
] as const
const orderProgress = (batch: number) => (g.value.orders % batch) + '/' + batch

let enter: number | undefined, finish: number | undefined
/** Звук прилёта играет один раз: по таймеру появления или сразу, если анимацию пропустили. */
let arrived = true
function arrive() {
  if (arrived || !prize.value) return
  arrived = true
  sfx.gladeBee(STARS[prize.value.kind])
}
function top() {
  nextTick(() => dialog.value?.scrollTo(0, 0))
}
function finishDraw(skip = false) {
  clearTimeout(enter)
  clearTimeout(finish)
  arrive()
  if (skip) {
    celebrating.value = false
    skipped.value = true
    beeReady.value = false
    flowerReady.value = false
  }
  phase.value = 'result'
  top()
}
function switchTo(to: Page) {
  celebrating.value = false
  page.value = to
  if (to === 'home') {
    portraits.value = {}
    beeReady.value = false
    flowerReady.value = false
  }
  top()
}
function setWish(id: Legend) {
  if (page.value === 'home' && phase.value === 'idle' && !error.value) choose(id)
}
function action() {
  if (phase.value !== 'idle' || page.value !== 'home' || error.value) return
  if (!g.value.tickets) {
    if (g.value.amber >= rules.price) {
      if (buy()) sfx.gladeTicket()
    } else switchTo('rules')
    return
  }
  if (!g.value.wish) return
  draw()
  if (prize.value && !error.value) reveal()
}
// Повторный показ уже выданной награды не вызывает команду призыва.
function reveal() {
  celebrating.value = !!legend.value && !calm
  beeReady.value = false
  flowerReady.value = false
  skipped.value = false
  arrived = false
  if (calm) {
    finishDraw()
    return
  }
  phase.value = 'opening'
  sfx.gladeSummon()
  enter = window.setTimeout(() => {
    phase.value = 'arrival'
    arrive()
  }, 560)
  finish = window.setTimeout(() => finishDraw(), 2150)
}
function house(id: Guest) {
  if (!g.value.collection[id]) return
  featured.value = id
  switchTo('homes')
}
function assign(site: string, remove: boolean) {
  if (move(site, remove ? null : featured.value)) {
    if (!remove) sfx.bee()
    prize.value = null
    phase.value = 'idle'
    switchTo('mine')
  }
}
function back() {
  if (busy.value) {
    finishDraw(true)
    return
  }
  if (page.value === 'homes') {
    switchTo(showingPrize.value ? 'home' : 'mine')
    return
  }
  if (page.value !== 'home') {
    switchTo('home')
    return
  }
  if (showingPrize.value) {
    prize.value = null
    phase.value = 'idle'
    switchTo('home')
    return
  }
  opened.value = false
}
const isMain = computed(() => page.value === 'home' && phase.value === 'idle')
/** Клик по затемнению вокруг окна закрывает его, как крестик. Окно — сам dialog, поэтому сверяем координаты с его рамкой. */
function outside(e: MouseEvent) {
  const box = dialog.value?.getBoundingClientRect()
  if (!box || e.target !== dialog.value) return
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
    opened.value = false
}
onMounted(() => {
  dialog.value?.showModal()
  if (prize.value) reveal()
  void Promise.all([loadVisitors(), loadBloom()]).catch(() => {})
})
onBeforeUnmount(() => {
  clearTimeout(enter)
  clearTimeout(finish)
  dialog.value?.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="flower-glade"
    :class="{ 'flower-glade--legend': page === 'home' && !!legend, 'flower-glade--celebrating': celebrating }"
    :aria-label="title"
    @cancel.prevent="back"
    @keydown.esc.stop
    @click="outside"
  >
    <header class="flower-glade__head">
      <GameButton
        close
        class="flower-glade__circle"
        :aria-label="isMain ? t('glade.details') : t('glade.back')"
        @click="isMain ? switchTo('rules') : back()"
      >
        <GameIcon :name="isMain ? 'question' : 'arrow'" :class="{ 'flower-glade__back': !isMain }" />
      </GameButton>
      <h2>
        <slot name="title" :title="title">{{ title }}</slot>
      </h2>
      <GameButton close :aria-label="t('common.close')" @click="opened = false">
        <GameIcon name="close" />
      </GameButton>
    </header>
    <p v-if="error" class="flower-glade__warning" role="alert">{{ t('glade.error') }}</p>
    <template v-if="isMain">
      <div class="flower-glade__scene flower-glade__scene--goals">
        <div class="flower-glade__wallet">
          <button @click="switchTo('rules')" :aria-label="t('glade.earn')">
            <img :src="amber" alt="" />
            {{ g.amber }}
          </button>
          <button @click="switchTo('rules')" :aria-label="t('glade.earn')">
            <img :src="ticket" alt="" />
            {{ g.tickets }}
          </button>
        </div>
        <div class="flower-glade__targets" role="group" :aria-label="t('glade.prompt')">
          <button
            v-for="id in LEGENDS"
            :key="id"
            class="flower-glade__target"
            :aria-pressed="g.wish === id"
            :disabled="error"
            @click="setWish(id)"
          >
            <span class="flower-glade__portrait">
              <img v-if="!portraits[id]" :src="portrait(id)" alt="" />
              <SpineArt
                :skin="id"
                :page="gladePage"
                :load="loadVisitors"
                :unit="565"
                :lift="21"
                @ready="portraits[id] = true"
              />
            </span>
            <span class="flower-glade__name">
              <img v-if="g.wish === id" :src="check" alt="" />
              {{ t(`glade.${id}`) }}
            </span>
          </button>
        </div>
      </div>
      <section class="flower-glade__body">
        <div class="flower-glade__caption" aria-live="polite">
          <template v-if="g.wish">
            <h3>{{ t('glade.goal') }} · {{ t(`glade.${g.wish}`) }}</h3>
            <p>{{ power(g.wish) }}</p>
          </template>
          <template v-else>
            <h3>{{ t('glade.prompt') }}</h3>
            <p>{{ t('glade.drawInfo') }}</p>
          </template>
        </div>
        <button class="flower-glade__odds" @click="switchTo('rules')">
          <span>{{ t('glade.current') }}</span>
          <span class="flower-glade__rates">
            <b v-for="tier in grades" :key="tier">{{ tier }}★ · {{ rates[tier] }}%</b>
          </span>
        </button>
        <button class="flower-glade__pity" @click="switchTo('rules')">
          <span>{{ g.guaranteed ? guaranteedText : t('glade.condition') }}</span>
          <span>{{ t('glade.next', { star: 5, n: chance.legendary }) }}</span>
        </button>
        <div class="flower-glade__actions">
          <GameButton plain class="flower-glade__mine" @click="switchTo('mine')">
            {{ t('glade.mine') }}
            <small>{{ owned.length }}/{{ GUESTS.length }}</small>
          </GameButton>
          <GameButton
            v-if="g.tickets > 0"
            primary
            class="flower-glade__summon"
            :disabled="error || !g.wish"
            @click="action"
          >
            {{ t('glade.summon') }}
            <span>
              1
              <img :src="ticket" alt="" />
            </span>
          </GameButton>
          <GameButton
            v-else-if="g.amber >= rules.price"
            primary
            class="flower-glade__buy"
            :disabled="error"
            @click="action"
          >
            {{ t('glade.buy') }}
            <span>
              {{ rules.price }}
              <img :src="amber" alt="" />
            </span>
          </GameButton>
          <GameButton v-else primary @click="switchTo('rules')">{{ t('glade.earn') }}</GameButton>
        </div>
      </section>
    </template>
    <template v-else-if="page === 'home' && prize">
      <canvas v-if="celebrating" ref="confetti" class="flower-glade__confetti" aria-hidden="true"></canvas>
      <div
        ref="scene"
        class="flower-glade__scene"
        :class="['flower-glade__scene--' + STARS[prize.kind], { 'flower-glade__scene--busy': busy }]"
      >
        <div
          v-if="legend"
          class="flower-glade__sun"
          :class="{ 'flower-glade__sun--luna': legend === 'luna' }"
          aria-hidden="true"
        ></div>
        <div class="flower-glade__aura"></div>
        <div class="flower-glade__bloom">
          <img v-if="!flowerReady" :src="flower" alt="" />
          <SpineArt
            :key="g.total + String(skipped)"
            :load="loadBloom"
            :page="gladePage"
            :intro="busy ? 'bloom' : undefined"
            :unit="620"
            @ready="flowerReady = true"
          />
        </div>
        <div v-if="phase !== 'opening'" class="flower-glade__bee">
          <img v-if="!beeReady" :src="portrait(prize.kind)" alt="" />
          <SpineArt
            :key="prize.kind + g.total + String(skipped)"
            :load="loadVisitors"
            :page="gladePage"
            :skin="prize.kind"
            :intro="phase === 'arrival' ? (legend ? 'legendary' : 'summon') : undefined"
            tap="happy"
            :unit="555"
            :lift="22"
            @ready="beeReady = true"
          />
        </div>
        <div v-if="!busy || legend" class="flower-glade__stars" :aria-label="String(STARS[prize.kind]) + '★'">
          <img v-for="i in STARS[prize.kind]" :key="i" :src="star" alt="" :style="{ '--i': i }" />
        </div>
      </div>

      <section class="flower-glade__body flower-glade__reward" aria-live="polite">
        <template v-if="busy && !legend">
          <div class="flower-glade__expect">
            <img v-for="i in 3" :key="i" :src="star" alt="" :style="{ '--i': i }" />
          </div>
        </template>
        <template v-else>
          <span class="flower-glade__rarity" :class="'flower-glade__rarity--' + STARS[prize.kind]">
            {{ t(`glade.${rarity[STARS[prize.kind]]}`) }}
          </span>
          <div class="flower-glade__caption">
            <h3>
              {{ t(`glade.${prize.kind}`) }}
              <small :class="{ 'flower-glade__max': nextAmber }">{{ levelLabel(prize.level) }}</small>
            </h3>
            <p>{{ power(prize.kind) }}</p>
          </div>
          <div class="flower-glade__receipt" :class="{ 'flower-glade__receipt--amber': prize.refund }">
            <img :src="prize.refund ? amber : prize.previous ? pollen : check" alt="" />
            {{ receipt }}
          </div>
          <p v-if="prize.refund" class="flower-glade__amber-note">
            {{ t('glade.amberBalance', { a: prize.amberAfter - prize.refund, b: prize.amberAfter }) }}
          </p>
          <p v-else-if="nextAmber" class="flower-glade__amber-note">
            {{ t('glade.futureAmber', { n: nextAmber }) }}
          </p>
          <p v-if="STARS[prize.kind] === 5 && prize.kind !== prize.wish" class="flower-glade__promise">
            {{ guaranteedText }}
          </p>
        </template>
        <div class="flower-glade__actions">
          <GameButton v-if="busy" class="flower-glade__skip" @click="finishDraw(true)">
            {{ t('glade.skip') }}
          </GameButton>
          <slot v-else name="prizeActions">
            <GameButton primary class="flower-glade__choose" @click="house(prize.kind)">
              {{ t('glade.hives') }}
            </GameButton>
            <GameButton build class="flower-glade__done" @click="back">{{ t('glade.backToGlade') }}</GameButton>
          </slot>
        </div>
      </section>
    </template>
    <section v-else-if="page === 'mine'" class="flower-glade__homes">
      <p v-if="!owned.length">{{ t('glade.empty') }}</p>
      <button
        v-for="id in owned"
        :key="id"
        class="flower-glade__site flower-glade__member"
        :class="{ 'flower-glade__site--chosen': homeOf(id)?.id === target }"
        @click="house(id)"
      >
        <img :src="portrait(id)" alt="" />
        <span>
          <b>{{ t(`glade.${id}`) }} · {{ STARS[id] }}★</b>
          <small>{{ power(id) }}</small>
          <small>
            {{ levelLabel(g.collection[id]!) }} ·
            {{ homeOf(id) ? t('glade.here', { n: homeOf(id)!.index }) : t('glade.hives') }}
          </small>
        </span>
        <strong aria-hidden="true">›</strong>
      </button>
      <GameButton build wide class="flower-glade__done" @click="back">{{ t('glade.backToGlade') }}</GameButton>
    </section>
    <section v-else-if="page === 'rules'" class="flower-glade__rules">
      <h3>{{ t('glade.odds') }}</h3>
      <div class="flower-glade__rates">
        <b
          v-for="(rate, i) in [100 - rules.epicChance - rules.legendaryChance, rules.epicChance, rules.legendaryChance]"
          :key="i"
        >
          {{ i + 3 }}★ · {{ rate }}%
        </b>
      </div>
      <!-- правила короткими строками с числами: абзацы никто не читал -->
      <div class="flower-glade__rate">
        <span>{{ t('glade.pityEpic') }}</span>
        <b>
          ≤ {{ chance.epic }}
          <img :src="ticket" alt="" />
        </b>
      </div>
      <div class="flower-glade__rate">
        <span>{{ t('glade.pityLegend') }}</span>
        <b>
          ≤ {{ chance.legendary }}
          <img :src="ticket" alt="" />
        </b>
      </div>
      <div class="flower-glade__rate" :class="{ 'flower-glade__rate--sure': g.guaranteed }">
        <span>{{ t('glade.targetChance') }}</span>
        <b>{{ formatNumber(g.guaranteed ? 1 : 0.5, { style: 'percent' }) }}</b>
      </div>
      <p>{{ t('glade.dupShort', { max: rules.maxLevel }) }}</p>
      <div class="flower-glade__rates flower-glade__refunds">
        <b v-for="tier in grades" :key="tier">
          {{ tier }}★
          <span>
            +{{ rules.refund[tier] }}
            <img :src="amber" alt="" />
          </span>
        </b>
      </div>
      <h3>{{ t('glade.earn') }}</h3>
      <div v-for="[label, n, img] in payout" :key="label" class="flower-glade__rate">
        <span>
          {{ t(label === 'ticketBatch' ? 'glade.ticket' : `glade.${label}`) }}
          <small v-if="label === 'orders' || label === 'ticketBatch'">
            ({{ orderProgress(label === 'orders' ? rules.orderBatch : rules.ticketBatch) }})
          </small>
        </span>
        <b>
          +{{ n }}
          <img :src="img" alt="" />
        </b>
      </div>
      <p>{{ t('glade.price') }}</p>
      <GameButton build wide @click="back()">{{ t('glade.back') }}</GameButton>
    </section>
    <section v-else class="flower-glade__homes">
      <div class="flower-glade__guest">
        <img :src="portrait(featured)" alt="" />
        <div>
          <h3>{{ t(`glade.${featured}`) }}</h3>
          <p>{{ power(featured) }}</p>
        </div>
      </div>
      <p>{{ t('glade.one') }} {{ t('glade.worker') }}</p>
      <p v-if="!sites.length">{{ t('glade.none') }}</p>
      <button
        v-for="s in sites"
        :key="s.site"
        class="flower-glade__site"
        :class="{ 'flower-glade__site--chosen': s.id === target }"
        :disabled="error || (!s.available && s.kind !== featured)"
        @click="assign(s.site, s.kind === featured)"
      >
        <img :src="s.kind ? portrait(s.kind) : hive" alt="" />
        <span>
          <b>{{ t('glade.hive', { n: s.index }) }} · {{ t(`hive.varieties.${s.variety}.name`) }}</b>
          <small>{{ !s.available ? t('glade.needs') : s.kind ? t(`glade.${s.kind}`) : t('glade.available') }}</small>
        </span>
        <strong>{{ s.kind === featured ? t('glade.remove') : home ? t('glade.move') : t('glade.join') }}</strong>
      </button>
      <GameButton build wide @click="back()">{{ t('glade.back') }}</GameButton>
    </section>
  </dialog>
</template>
<style lang="scss" src="./styles/component.scss"></style>
