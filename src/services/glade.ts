import { GLADE_RULES as r } from '../game/model/config'
import { isLegend, guestKind, startGlade, type Glade, type Story } from '../game/model/glade'
import { findSlot } from '../game/world/slots'
import { createSnapshotPersistence, safeStorage } from './storage'
const stories: Story[] = ['apiary', 'jar', 'statue']
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const count = (x: unknown): x is number => typeof x === 'number' && x >= 0 && Number.isSafeInteger(x)
const invalid = { ok: false as const, reason: 'Invalid glade data' }
export function decodeGlade(raw: string | null) {
  if (!raw) return invalid
  try {
    const d: unknown = JSON.parse(raw)
    if (!record(d)) return invalid
    if (count(d.version) && d.version > 2) return { ...invalid, future: true }
    if (
      (d.version !== 1 && d.version !== 2) ||
      (d.version === 2 && d.wish !== null && !isLegend(d.wish)) ||
      !count(d.tickets) ||
      !count(d.amber) ||
      !count(d.total) ||
      !count(d.orders) ||
      !count(d.sinceEpic) ||
      d.sinceEpic >= r.epic ||
      !count(d.sinceLegend) ||
      d.sinceLegend >= (d.first ? r.first : r.legendary) ||
      typeof d.first !== 'boolean' ||
      typeof d.guaranteed !== 'boolean' ||
      !record(d.homes) ||
      !record(d.collection) ||
      !record(d.marks) ||
      !Array.isArray(d.awards) ||
      d.awards.some((v) => typeof v !== 'string')
    )
      return invalid
    for (const [id, level] of Object.entries(d.collection))
      if (!guestKind(id) || !count(level) || !level || level > r.maxLevel) return invalid
    for (const story of stories) {
      const m = d.marks[story],
        sites = d.homes[story]
      if (
        !record(m) ||
        !count(m.steps) ||
        m.steps > (story === 'apiary' ? 6 : 4) ||
        !count(m.orders) ||
        typeof m.finished !== 'boolean' ||
        !record(sites)
      )
        return invalid
      for (const [key, id] of Object.entries(sites))
        if (findSlot(key)?.kind !== 'hive' || !guestKind(id) || !d.collection[id]) return invalid
      if (new Set(Object.values(sites)).size !== Object.keys(sites).length) return invalid
    }
    // В первом формате гарант был привязан к королеве. Сохраняем уже заработанный гарант.
    const migrated = d.version === 1 ? { ...d, version: 2, wish: d.guaranteed ? 'queen' : null } : d
    return { ok: true as const, data: migrated as unknown as Glade }
  } catch {
    return invalid
  }
}
export function gladeStorage(store = safeStorage()) {
  const main = 'idle-apiary.glade'
  const save = createSnapshotPersistence<Glade>({ main, backup: main + '.backup' }, { decode: decodeGlade }, store)
  return {
    initial: save.loaded?.data ?? startGlade(),
    get blocked() {
      return save.status === 'conflict' || save.status === 'blocked' || !!store.volatile
    },
    write: (next: Glade) => !store.volatile && save.persist(JSON.stringify(next)),
  }
}
export function drawNumbers() {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2))
  return [a! / 4294967296, b! / 4294967296] as const
}
