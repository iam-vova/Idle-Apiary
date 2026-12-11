import { parse, serialize } from '../game/save/save'
import { createHomestead, type Homestead } from '../game/slice/homestead'
import { createBlenderWorld } from './blender-world'
import type { BlenderProduction } from './blender-production'
import { JAR_RULES } from './jar-production'

/** Сохранение сценария «Большая банка»: ядро (с банкой), часы сессии и состояние пасечника. Заказов и заданий нет. */
export const JAR_SAVE_VERSION = 1
type Runtime = Omit<Homestead, 'game' | 'world' | 'variety'>
const runtime = ({ game: _game, world: _world, variety: _variety, ...rest }: Homestead): Runtime => rest
const object = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v)
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

export function encodeJar(session: BlenderProduction): string {
  return JSON.stringify({
    version: JAR_SAVE_VERSION,
    scenario: 'jar',
    core: JSON.parse(serialize({ state: session.game, hintsDone: [] })),
    elapsedMs: session.elapsedMs,
    homestead: runtime(session.trade),
  })
}

export type JarParse = { ok: true; data: { session: BlenderProduction } } | { ok: false; reason: string }
export function decodeJar(raw: string | null): JarParse {
  if (!raw) return { ok: false, reason: 'empty' }
  try {
    const v: unknown = JSON.parse(raw)
    if (!object(v) || v.version !== JAR_SAVE_VERSION || v.scenario !== 'jar' || !number(v.elapsedMs))
      return { ok: false, reason: 'bad envelope' }
    const core = parse(JSON.stringify(v.core))
    if (!core.ok) return { ok: false, reason: core.reason }
    const game = core.data.state
    const jar = game.jar
    if (
      !object(jar) ||
      !number(jar.filled) ||
      jar.filled < 0 ||
      !(JAR_RULES.shares as readonly number[]).includes(jar.share) ||
      !number(jar.carry) ||
      jar.carry >= 1 + 1e-6
    )
      return { ok: false, reason: 'bad jar' }
    // Цена и объём банки — правила сценария, а не прогресс: сохранения прежних версий (другая цена, лишние поля,
    // банка больше нынешней) загружаются по нынешним правилам, налитое сверх объёма — полная банка.
    jar.price = JAR_RULES.price
    jar.filled = Math.min(jar.filled, JAR_RULES.target)
    delete (jar as { sold?: number }).sold
    if (game.hives.some((h) => h.variety !== 'clover') || game.flowers.some((f) => f.variety !== 'clover'))
      return { ok: false, reason: 'bad layout' }
    const h = v.homestead
    if (!object(h) || !object(h.keeper) || !Array.isArray(h.queue)) return { ok: false, reason: 'bad homestead' }
    const trade = createHomestead(game, createBlenderWorld(), 'clover')
    for (const key of Object.keys(runtime(trade)) as (keyof Runtime)[]) if (key in h) (trade as any)[key] = h[key]
    return { ok: true, data: { session: { game, trade, elapsedMs: v.elapsedMs } } }
  } catch {
    return { ok: false, reason: 'not JSON' }
  }
}
