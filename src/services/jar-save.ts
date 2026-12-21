import { CURRENT_VERSION, parse, serialize } from '../game/save/save'
import { createHomestead, type Homestead, type Task } from '../game/slice/homestead'
import { actor, point } from './blender-save'
import { createBlenderWorld } from './blender-world'
import type { BlenderProduction } from './blender-production'
import { JAR_CONFIG, JAR_RULES, STATUE_CONFIG, goalRules, type GoalScenario } from './jar-production'
import { JAR_REWARDS } from '../game/slice/jar'
import { STATUE_PARTS, STATUE_RULES } from '../game/slice/statue'
import type { GameState } from '../game/model/state'

/** Сохранение сценария «Большая банка»: ядро (с банкой), часы сессии и состояние пасечника. Заказов и заданий нет. */
export const JAR_SAVE_VERSION = 1
type Runtime = Omit<Homestead, 'game' | 'world' | 'variety' | 'config'>
const runtime = ({ game: _game, world: _world, variety: _variety, config: _config, ...rest }: Homestead): Runtime =>
  rest
const object = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v)
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const integer = (v: unknown): v is number => number(v) && Number.isSafeInteger(v)

export function encodeJar(session: BlenderProduction, scenario: GoalScenario = 'jar'): string {
  return JSON.stringify({
    version: JAR_SAVE_VERSION,
    scenario,
    core: JSON.parse(serialize({ state: session.game, hintsDone: [] })),
    elapsedMs: session.elapsedMs,
    homestead: runtime(session.homestead),
  })
}

/** future — запись новее этой версии игры: хранилище её не перезаписывает, даже если загрузилась резервная. */
export type JarParse =
  { ok: true; data: { session: BlenderProduction } } | { ok: false; reason: string; future?: boolean }
/** Состояние «Воскового шедевра»: этапы, воск, мастерская 0…5, детали без повторов; соты и направления ульев. */
function validStatue(game: GameState) {
  const s = game.statue
  const ids = STATUE_PARTS.map((p) => p.id) as string[]
  // пылинка ниже нуля от округления (старые сохранения) — допустима, при загрузке обнуляется
  const amount = (v: unknown) => number(v) && v >= -1e-6
  return (
    object(s) &&
    typeof s.pedestal === 'boolean' &&
    typeof s.revealed === 'boolean' &&
    Number.isInteger(s.workshop) &&
    s.workshop >= 0 &&
    s.workshop <= STATUE_RULES.workshop.length &&
    amount(s.raw) &&
    amount(s.wax) &&
    (s.bars === undefined || (Number.isInteger(s.bars) && s.bars >= 0)) &&
    (s.cast == null || amount(s.cast)) &&
    Array.isArray(s.parts) &&
    s.parts.every((p) => ids.includes(p)) &&
    new Set(s.parts).size === s.parts.length &&
    (s.craft === null || (object(s.craft) && ids.includes(s.craft.part) && amount(s.craft.progress))) &&
    game.hives.every((h) => (h.wax === undefined || amount(h.wax)) && [undefined, 'honey', 'wax'].includes(h.spec))
  )
}

export function decodeJar(raw: string | null, scenario: GoalScenario = 'jar'): JarParse {
  if (!raw) return { ok: false, reason: 'empty' }
  try {
    const v: unknown = JSON.parse(raw)
    if (!object(v)) return { ok: false, reason: 'not an object' }
    if (
      (number(v.version) && v.version > JAR_SAVE_VERSION) ||
      (object(v.core) && number(v.core.version) && v.core.version > CURRENT_VERSION)
    )
      return { ok: false, reason: 'newer version', future: true }
    if (v.version !== JAR_SAVE_VERSION || v.scenario !== scenario || !number(v.elapsedMs))
      return { ok: false, reason: 'bad envelope' }
    const core = parse(JSON.stringify(v.core))
    if (!core.ok) return { ok: false, reason: core.reason }
    const game = core.data.state
    const jar = game.jar
    if (
      !object(jar) ||
      !number(jar.filled) ||
      jar.filled < 0 ||
      (scenario === 'statue'
        ? jar.wax !== true || jar.share !== 0
        : jar.wax !== undefined || !(JAR_RULES.shares as readonly number[]).includes(jar.share)) ||
      !number(jar.carry) ||
      jar.carry >= 1 + 1e-6
    )
      return { ok: false, reason: 'bad jar' }
    if (scenario === 'statue' ? !validStatue(game) : game.statue !== undefined)
      return { ok: false, reason: 'bad statue' }
    // Направлений ульев больше нет; брусков в старых сохранениях не было — воск остаётся и отольётся сам.
    for (const h of game.hives) delete h.spec
    if (game.statue) {
      game.statue.raw = Math.max(0, game.statue.raw)
      game.statue.wax = Math.max(0, game.statue.wax)
      if (game.statue.cast != null) game.statue.cast = Math.max(0, game.statue.cast)
      game.statue.bars ??= 0
      game.statue.cast ??= null
    }
    // Цена и объём банки — правила сценария, а не прогресс: сохранения прежних версий (другая цена, лишние поля,
    // банка больше нынешней) загружаются по нынешним правилам, налитое сверх объёма — полная банка.
    const rules = goalRules(jar)
    jar.price = rules.price
    jar.filled = Math.min(jar.filled, rules.target)
    delete (jar as { sold?: number }).sold
    // Награды банки появились позже: пройденные до них отметки считаются выданными (без задним числом подарков).
    if (scenario === 'jar' && !integer(jar.rewarded))
      jar.rewarded = JAR_REWARDS.filter((r) => jar.filled >= r.at * rules.target).length
    if (game.hives.some((h) => h.variety !== 'clover') || game.flowers.some((f) => f.variety !== 'clover'))
      return { ok: false, reason: 'bad layout' }
    // Пасечник и его очередь проверяются до того, как запись принята: битая запись должна уступить резервной,
    // а не уронить симуляцию на первом тике. В банке нет доски, заказов и покупателей.
    const h = v.homestead
    if (!object(h) || !actor(h.keeper) || h.buyer !== null || h.phase !== 'idle' || h.run !== null)
      return { ok: false, reason: 'bad homestead' }
    const task = (t: unknown): t is Task =>
      object(t) &&
      ['visit', 'harvest', 'water', 'rest'].includes(t.kind) &&
      typeof t.label === 'string' &&
      point(t.point) &&
      t.cost === 0 &&
      number(t.work) &&
      t.work > 0 &&
      t.work <= 10 &&
      t.slot === undefined &&
      t.building === undefined &&
      t.orderId === undefined &&
      (t.id === undefined || integer(t.id)) &&
      (t.kind !== 'harvest' || game.hives.some((x) => x.id === t.id)) &&
      (t.kind !== 'water' || game.flowers.some((x) => x.id === t.id))
    if (
      !Array.isArray(h.queue) ||
      h.queue.length > 32 ||
      !h.queue.every(task) ||
      !(h.current === null || task(h.current)) ||
      !number(h.working) ||
      (h.current ? h.working > h.current.work : h.working !== 0)
    )
      return { ok: false, reason: 'bad task queue' }
    if (
      !number(h.lastAt) ||
      Math.abs(h.lastAt - v.elapsedMs) > 0.001 ||
      !number(h.accumulator) ||
      h.accumulator >= 50 ||
      !number(h.clockMs) ||
      Math.abs(h.clockMs + h.accumulator - v.elapsedMs) > 0.001 ||
      !Array.isArray(h.history) ||
      h.history.length > 5 ||
      !h.history.every((x: unknown) => typeof x === 'string') ||
      !(h.deliveryPoint === null || point(h.deliveryPoint)) ||
      !Array.isArray(h.departing) ||
      h.departing.length > 0 ||
      !Array.isArray(h.receipts) ||
      h.receipts.length > 0
    )
      return { ok: false, reason: 'bad task clock' }
    const homestead = createHomestead(
      game,
      createBlenderWorld(),
      'clover',
      scenario === 'statue' ? STATUE_CONFIG : JAR_CONFIG,
    )
    for (const key of Object.keys(runtime(homestead)) as (keyof Runtime)[])
      if (key in h) (homestead as any)[key] = h[key]
    return { ok: true, data: { session: { game, homestead, elapsedMs: v.elapsedMs } } }
  } catch {
    return { ok: false, reason: 'not JSON' }
  }
}
