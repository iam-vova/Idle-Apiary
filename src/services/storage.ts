import * as save from '../game/save/save'

/** localStorage может быть недоступен (приватный режим, iframe) — тогда играем с хранилищем в памяти. */
export function safeStorage(): save.KeyValueStore & { volatile?: boolean } {
  try {
    const store = localStorage
    // A full quota may still allow reading the existing save. Report write failure later.
    store.getItem('__apiary_probe__')
    return store
  } catch {
    const memory = new Map<string, string>()
    return {
      volatile: true,
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => void memory.set(k, v),
      removeItem: (k) => void memory.delete(k),
    }
  }
}

export interface SnapshotCodec<T> {
  decode(raw: string | null): { ok: true; data: T } | { ok: false; reason: string; future?: boolean }
}
export type PersistenceStatus = 'ready' | 'saved' | 'memory' | 'blocked' | 'conflict' | 'error'
/** Versioned sidecar saves share the storage gateway, without overwriting legacy v9 keys. */
export function createSnapshotPersistence<T>(
  keys: { main: string; backup: string },
  codec: SnapshotCodec<T>,
  store: save.KeyValueStore & { volatile?: boolean } = safeStorage(),
) {
  let status: PersistenceStatus = store.volatile ? 'memory' : 'ready'
  let seen: string | null = null,
    backup: string | null = null
  try {
    seen = store.getItem(keys.main)
    backup = store.getItem(keys.backup)
  } catch {
    status = 'error'
  }
  const main = codec.decode(seen),
    reserve = codec.decode(backup)
  const future = (!main.ok && main.future) || (!reserve.ok && reserve.future)
  const loaded =
    !future && main.ok
      ? { source: 'main' as const, data: main.data }
      : !future && reserve.ok
        ? { source: 'backup' as const, data: reserve.data }
        : null
  if (future || (!loaded && (seen !== null || backup !== null))) status = 'blocked'
  // причина в консоли: без неё «Сохранение не прочитано» не разобрать
  if (status === 'blocked')
    console.warn('Сохранение не прочитано:', keys.main, {
      main: main.ok ? 'ok' : main.reason,
      backup: reserve.ok ? 'ok' : reserve.reason,
    })
  function persist(raw: string): boolean {
    if (['blocked', 'conflict'].includes(status)) return false
    // Never rotate an invalid snapshot over a recoverable backup.
    if (!codec.decode(raw).ok) {
      status = 'error'
      return false
    }
    try {
      if (store.getItem(keys.main) !== seen) {
        status = 'conflict'
        return false
      }
      if (seen && codec.decode(seen).ok) store.setItem(keys.backup, seen)
      store.setItem(keys.main, raw)
      seen = raw
      status = store.volatile ? 'memory' : 'saved'
      return true
    } catch {
      status = 'error'
      return false
    }
  }
  return {
    loaded,
    persist,
    get status() {
      return status
    },
  }
}
