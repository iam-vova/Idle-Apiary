import { checkInvariants } from './invariants'
import type { GameState } from './model'

// Сохранение по ТЗ 9.1: JSON в localStorage, основная запись + резервная копия предыдущей.
// Время не трогаем: lastUpdatedAt лежит в сохранении, догоняет обычный catchUp — без двойного учёта.

export const SAVE_KEY = 'idle-apiary.save'
export const BACKUP_KEY = 'idle-apiary.save.backup'
export const CURRENT_VERSION = 3

/** Всё, что сохраняется: игра и прогресс подсказок первого входа. */
export interface SaveData {
  state: GameState
  hintsDone: string[]
}

/** Подмножество Storage — тесты подставляют свою реализацию. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Миграции «версия N → N+1». Каждая получает весь файл сохранения и возвращает его в формате N+1. */
const MIGRATIONS: Record<number, (raw: Record<string, any>) => Record<string, unknown>> = {
  // v2: полив цветников
  1: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    if (Array.isArray(state.flowers)) for (const f of state.flowers) if (isObject(f)) f.water ??= 0
    if (isObject(state.stats)) state.stats.flowersWatered ??= 0
    state.saveVersion = 2
    return raw
  },
  // v3: надставки улья
  2: (raw) => {
    if (!isObject(raw.state)) return raw
    const state = raw.state
    if (Array.isArray(state.hives)) for (const h of state.hives) if (isObject(h)) h.level ??= 1
    state.saveVersion = 3
    return raw
  },
}

export function serialize(data: SaveData): string {
  return JSON.stringify({ version: CURRENT_VERSION, ...data })
}

export type ParseResult = { ok: true; data: SaveData } | { ok: false; reason: string }

export function parse(raw: string | null): ParseResult {
  if (!raw) return { ok: false, reason: 'empty' }
  let json: Record<string, unknown>
  try {
    json = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'not JSON' }
  }
  if (!isObject(json) || typeof json.version !== 'number') return { ok: false, reason: 'no version' }
  if (json.version > CURRENT_VERSION) return { ok: false, reason: `newer version ${json.version}` }

  for (let v = json.version; v < CURRENT_VERSION; v++) {
    const migrate = MIGRATIONS[v]
    if (!migrate) return { ok: false, reason: `no migration from ${v}` }
    json = { ...migrate(json), version: v + 1 }
  }

  const problem = validateState(json.state)
  if (problem) return { ok: false, reason: problem }
  const hintsDone = Array.isArray(json.hintsDone) ? json.hintsDone.filter((h): h is string => typeof h === 'string') : []
  return { ok: true, data: { state: json.state as GameState, hintsDone } }
}

export type LoadResult =
  | { source: 'main' | 'backup'; data: SaveData }
  | { source: 'none'; corrupted: boolean }

/** Основная запись, при её порче — резервная. corrupted: были данные, но ни одна копия не прошла проверку. */
export function load(store: KeyValueStore): LoadResult {
  const main = read(store, SAVE_KEY)
  const parsedMain = parse(main)
  if (parsedMain.ok) return { source: 'main', data: parsedMain.data }

  const backup = read(store, BACKUP_KEY)
  const parsedBackup = parse(backup)
  if (parsedBackup.ok) return { source: 'backup', data: parsedBackup.data }

  return { source: 'none', corrupted: main !== null || backup !== null }
}

/** Пишет новую запись, предыдущую основную — в резерв. false — хранилище недоступно или переполнено. */
export function write(store: KeyValueStore, data: SaveData): boolean {
  try {
    const previous = store.getItem(SAVE_KEY)
    if (previous && parse(previous).ok) store.setItem(BACKUP_KEY, previous)
    store.setItem(SAVE_KEY, serialize(data))
    return true
  } catch {
    return false
  }
}

export function clear(store: KeyValueStore): void {
  try {
    store.removeItem(SAVE_KEY)
    store.removeItem(BACKUP_KEY)
  } catch {
    // нечего делать: при следующей загрузке всё равно будет новая игра или старая запись
  }
}

function read(store: KeyValueStore, key: string): string | null {
  try {
    return store.getItem(key)
  } catch {
    return null
  }
}

// ── проверка формы ───────────────────────────────────────────────────────────

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const hasNums = (o: Record<string, unknown>, keys: string[]) => keys.every((k) => isNum(o[k]))
const isGridObject = (o: unknown): o is Record<string, unknown> => isObject(o) && hasNums(o, ['id', 'x', 'y'])
const BEE_STATES = new Set(['Idle', 'FlyingToFlower', 'Collecting', 'Returning'])

/** null — состояние пригодно для игры; иначе — причина. Проверяет форму, затем резервы через checkInvariants. */
export function validateState(s: unknown): string | null {
  if (!isObject(s)) return 'state is not an object'
  if (s.saveVersion !== CURRENT_VERSION) return 'bad saveVersion'
  if (!hasNums(s, ['lastUpdatedAt', 'time', 'nextId', 'coins', 'purchasedBeeCount'])) return 'bad counters'
  if (!isObject(s.stats) || !hasNums(s.stats, ['nectarDelivered', 'honeyProduced', 'coinsEarned', 'flowersWatered'])) return 'bad stats'

  const { plots, hives, flowers, bees } = s
  if (!Array.isArray(plots) || !plots.every((p) => isObject(p) && typeof p.id === 'string' && hasNums(p, ['x', 'y']) && typeof p.unlocked === 'boolean')) return 'bad plots'
  if (!Array.isArray(hives) || !hives.every((h) => isGridObject(h) && hasNums(h, ['level', 'nectar', 'reservedNectar', 'honey']) && (h.processingProgress === null || isNum(h.processingProgress)))) return 'bad hives'
  if (!Array.isArray(flowers) || !flowers.every((f) => isGridObject(f) && hasNums(f, ['nectar', 'reservedNectar', 'reservedSlots', 'water']))) return 'bad flowers'
  if (!Array.isArray(bees) || !bees.every((b) => isObject(b) && hasNums(b, ['id', 'hiveId', 'progress', 'carryingNectar', 'idleCarry']) && BEE_STATES.has(b.state as string))) return 'bad bees'
  for (const key of ['extractor', 'shop'] as const) {
    if (s[key] !== null && !isGridObject(s[key])) return `bad ${key}`
  }

  const ids = [...hives, ...flowers, ...bees].map((o) => o.id as number)
  for (const key of ['extractor', 'shop'] as const) if (s[key]) ids.push((s[key] as { id: number }).id)
  if (new Set(ids).size !== ids.length || ids.some((id) => id >= (s.nextId as number))) return 'bad ids'

  const errors = checkInvariants(s as unknown as GameState)
  return errors.length ? `invariants: ${errors[0]}` : null
}
