import { computed, shallowRef, ref, watch, type Ref } from 'vue'
import { gladeStorage, drawNumbers } from '../services/glade'
import {
  chooseLegend,
  buyTicket,
  summon,
  bindGlade,
  moveGuest,
  gladeRewards,
  freeWorker,
} from '../game/commands/commands'
import type { Legend, Glade, Guest, Story, Milestones } from '../game/model/glade'
import { slotOf } from '../game/world/slots'
import type { GameState } from '../game/model/state'
import type { Prize } from '../game/commands/commands'

export function useGlade(
  game: GameState,
  story: Story,
  revision: Ref<number>,
  restored: boolean,
  save = gladeStorage(),
) {
  const profile = shallowRef(save.initial),
    error = ref(save.blocked)
  const prize = shallowRef<Prize | null>(null)
  const opened = ref(false),
    target = ref<number | null>(null)
  let restart = !restored
  function commit(next: Glade) {
    if (save.blocked || !save.write(next)) {
      error.value = true
      return false
    }
    error.value = false
    profile.value = next
    bindGlade(next, game, story)
    return true
  }
  function reward(m: Milestones, achievements: string[]) {
    if (save.blocked) return
    const next = gladeRewards(profile.value, story, m, achievements, restart)
    if (next !== profile.value && commit(next)) restart = false
  }
  const sites = computed(() => {
    void revision.value
    return game.hives.map((h, index) => {
      const site = slotOf(h)?.id ?? ''
      return {
        site,
        index: index + 1,
        id: h.id,
        variety: h.variety,
        kind: profile.value.homes[story][site],
        available: !!site && !!freeWorker(game, h),
      }
    })
  })
  watch(
    () => {
      void revision.value
      return [game.bees.length, game.rareBees?.length, game.hives.length].join('/')
    },
    () => bindGlade(profile.value, game, story),
    { immediate: true, flush: 'sync' },
  )
  function open(id?: number) {
    target.value = id ?? null
    prize.value = null
    opened.value = true
  }
  function choose(kind: Legend) {
    const result = chooseLegend(profile.value, kind)
    return result.ok && (result.profile === profile.value || commit(result.profile))
  }
  function draw() {
    const result = summon(profile.value, ...drawNumbers())
    if (!result.ok || !commit(result.profile)) return
    prize.value = result.prize
  }
  function move(site: string, id: Guest | null) {
    const result = moveGuest(profile.value, game, story, site, id)
    return result.ok && commit(result.profile)
  }
  function buy() {
    const result = buyTicket(profile.value)
    return result.ok && commit(result.profile)
  }
  return { profile, opened, target, open, reward, prize, sites, choose, draw, move, buy, error }
}
