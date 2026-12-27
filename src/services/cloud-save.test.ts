import { describe, expect, it } from 'vitest'
import { CLOUD_KEY, markGameStarted, mirrorToCloud, syncCloud, type CloudData } from './cloud-save'

/** Хранилище как localStorage: методы на прототипе (их подменяет mirrorToCloud). */
class FakeStorage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.map.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v))
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
  clear() {
    this.map.clear()
  }
}
const cloud = (): CloudData & { map: Map<string, string> } => {
  const map = new Map<string, string>()
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) }
}
const bundle = (data: CloudData) =>
  JSON.parse(data.getItem(CLOUD_KEY)!) as { at: number; items: Record<string, string> }

describe('Облачные сохранения CrazyGames', () => {
  it('первый запуск: прогресс из браузера уходит в облако, чужие ключи — нет', () => {
    const store = new FakeStorage() as unknown as Storage,
      data = cloud()
    store.setItem('idle-apiary.farm.save', 'A')
    store.setItem('other', 'x')
    expect(syncCloud(data, store)).toBe('local')
    expect(bundle(data).items).toEqual({ 'idle-apiary.farm.save': 'A' })
  })

  it('облако новее (другое устройство): его прогресс заменяет местный', () => {
    const store = new FakeStorage() as unknown as Storage,
      data = cloud()
    store.setItem('idle-apiary.farm.save', 'old')
    store.setItem('idle-apiary.mini.apiary', 'stale')
    store.setItem('idle-apiary.cloud-at', '100')
    data.setItem(CLOUD_KEY, JSON.stringify({ at: 200, items: { 'idle-apiary.farm.save': 'new' } }))
    expect(syncCloud(data, store)).toBe('cloud')
    expect(store.getItem('idle-apiary.farm.save')).toBe('new')
    expect(store.getItem('idle-apiary.mini.apiary')).toBeNull()
  })

  it('браузер новее (облако не успело обновиться перед перезагрузкой): остаётся местный и уходит в облако', () => {
    const store = new FakeStorage() as unknown as Storage,
      data = cloud()
    store.setItem('idle-apiary.cloud-at', '300')
    data.setItem(CLOUD_KEY, JSON.stringify({ at: 200, items: { 'idle-apiary.farm.save': 'before reset' } }))
    expect(syncCloud(data, store)).toBe('local')
    expect(store.getItem('idle-apiary.farm.save')).toBeNull()
    expect(bundle(data)).toEqual({ at: 300, items: {} })
  })

  it('дальше каждое сохранение и удаление повторяется в облаке', () => {
    const store = new FakeStorage() as unknown as Storage,
      data = cloud()
    syncCloud(data, store)
    mirrorToCloud(data, store)
    store.setItem('idle-apiary.jar.save', 'J')
    expect(bundle(data).items).toEqual({ 'idle-apiary.jar.save': 'J' })
    store.removeItem('idle-apiary.jar.save')
    expect(bundle(data).items).toEqual({})
    const before = data.getItem(CLOUD_KEY)
    store.setItem('other', 'x')
    expect(data.getItem(CLOUD_KEY)).toBe(before)
  })

  it('облако ответило после запуска игры: перезапуск, а до него игра не затирает облачный прогресс', () => {
    class Late extends FakeStorage {}
    const store = new Late() as unknown as Storage,
      data = cloud()
    store.setItem('idle-apiary.achievements', '{"cats":0}')
    data.setItem(CLOUD_KEY, JSON.stringify({ at: 5, items: { 'idle-apiary.achievements': '{"cats":7}' } }))
    let reloads = 0
    markGameStarted()
    try {
      expect(syncCloud(data, store, () => reloads++)).toBe('cloud')
    } finally {
      markGameStarted(false)
    }
    expect(reloads).toBe(1)
    store.setItem('idle-apiary.achievements', '{"cats":0}') // запоздалая запись старого состояния из памяти
    store.setItem('other', 'x')
    expect(store.getItem('idle-apiary.achievements')).toBe('{"cats":7}')
    expect(store.getItem('other')).toBe('x')
  })
})
