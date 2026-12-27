/**
 * Облачные сохранения CrazyGames (Data Module). Игра по-прежнему пишет прогресс в localStorage; здесь — зеркало:
 * все ключи `idle-apiary.*` одним пакетом уходят в модуль данных площадки, а при запуске пакет из облака
 * возвращается в localStorage, если он новее местного (другое устройство, очищенный браузер).
 *
 * Пакет — один ключ облака: { at, items }. `at` — время последнего изменения; такое же время хранится и локально,
 * поэтому сохранение, сделанное прямо перед перезагрузкой (сброс, смена истории), не затирается более старым
 * облачным, которое площадка ещё не успела обновить.
 */
export interface CloudData {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const PREFIX = 'idle-apiary.'
/** Ключ пакета в облаке. */
export const CLOUD_KEY = 'buzzwood-save'
/** Когда менялись местные сохранения (мс): сравнивается со временем пакета в облаке. */
const LOCAL_AT = 'idle-apiary.cloud-at'

interface Bundle {
  at: number
  items: Record<string, string>
}

const ours = (key: string) => key.startsWith(PREFIX) && key !== LOCAL_AT

function localItems(store: Storage) {
  const items: Record<string, string> = {}
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (key && ours(key)) items[key] = store.getItem(key) ?? ''
  }
  return items
}

function readBundle(data: CloudData): Bundle | null {
  try {
    const raw = data.getItem(CLOUD_KEY)
    if (!raw) return null
    const bundle = JSON.parse(raw) as Bundle
    return typeof bundle?.at === 'number' && bundle.items && typeof bundle.items === 'object' ? bundle : null
  } catch {
    return null
  }
}

/**
 * Свести облако и браузер при запуске (до чтения сохранений игрой): облако новее — его ключи заменяют местные;
 * иначе местные уходят в облако (в том числе первый раз — перенос прогресса из браузера).
 * Возвращает, откуда взят прогресс.
 */
export function syncCloud(
  data: CloudData,
  store: Storage = localStorage,
  reload: () => void = () => location.reload(),
): 'cloud' | 'local' {
  const cloud = readBundle(data)
  const localAt = Number(store.getItem(LOCAL_AT) ?? 0) || 0
  if (cloud && cloud.at > localAt) {
    for (const key of Object.keys(localItems(store))) if (!(key in cloud.items)) store.removeItem(key)
    for (const [key, value] of Object.entries(cloud.items)) store.setItem(key, value)
    store.setItem(LOCAL_AT, String(cloud.at))
    // Облако ответило, когда игра уже прочитала сохранения: она держит в памяти старое и затёрла бы облачное
    // (достижения, рекорды, ферму). Запись ключей игры замирает, страница перезапускается уже с облачным прогрессом.
    if (gameStarted) {
      freeze(store)
      reload()
    }
    return 'cloud'
  }
  upload(data, store, localAt || Date.now())
  return 'local'
}

let gameStarted = false
/** Игра смонтирована и прочитала сохранения: облако, пришедшее позже, применяется перезапуском страницы. */
export function markGameStarted(started = true) {
  gameStarted = started
}

let frozen = false
/** До перезагрузки ключи игры не меняются: в браузере уже лежит прогресс из облака. */
function freeze(store: Storage) {
  if (frozen) return
  frozen = true
  const proto = Object.getPrototypeOf(store) as Storage
  const setItem = proto.setItem,
    removeItem = proto.removeItem
  proto.setItem = function (this: Storage, key: string, value: string) {
    if (this !== store || !ours(key)) setItem.call(this, key, value)
  }
  proto.removeItem = function (this: Storage, key: string) {
    if (this !== store || !ours(key)) removeItem.call(this, key)
  }
}

function upload(data: CloudData, store: Storage, at: number) {
  try {
    data.setItem(CLOUD_KEY, JSON.stringify({ at, items: localItems(store) } satisfies Bundle))
  } catch {
    // модуль выключен или переполнен — прогресс остаётся в браузере
  }
}

let mirroring = false
/**
 * Дальше каждое изменение ключей игры в localStorage сразу повторяется в облаке (площадка сама откладывает
 * отправку). Вызывается один раз, после syncCloud.
 */
export function mirrorToCloud(data: CloudData, store: Storage = localStorage) {
  if (mirroring || frozen) return
  mirroring = true
  const proto = Object.getPrototypeOf(store) as Storage
  const setItem = proto.setItem,
    removeItem = proto.removeItem
  const changed = (self: Storage, key: string) => {
    if (self !== store || !ours(key)) return
    const at = Date.now()
    setItem.call(store, LOCAL_AT, String(at))
    upload(data, store, at)
  }
  proto.setItem = function (this: Storage, key: string, value: string) {
    setItem.call(this, key, value)
    changed(this, key)
  }
  proto.removeItem = function (this: Storage, key: string) {
    removeItem.call(this, key)
    changed(this, key)
  }
}
