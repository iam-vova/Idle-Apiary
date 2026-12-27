import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOUD_KEY, syncCloud } from './cloud-save'
import { yandexCloud } from './yandex-games'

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
}

const player = () => {
  const calls: { data: Record<string, unknown>; flush?: boolean }[] = []
  return {
    calls,
    getData: async () => ({}),
    setData: async (data: Record<string, unknown>, flush?: boolean) => void calls.push({ data, flush }),
  }
}

describe('Облачные сохранения Яндекс Игр', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('пакет из облака игрока попадает в браузер, если он новее', () => {
    const store = new FakeStorage() as unknown as Storage
    store.setItem('idle-apiary.farm.save', 'old')
    const cloud = yandexCloud(player(), {
      [CLOUD_KEY]: JSON.stringify({ at: Date.now() + 1000, items: { 'idle-apiary.farm.save': 'new' } }),
    })
    expect(syncCloud(cloud, store)).toBe('cloud')
    expect(store.getItem('idle-apiary.farm.save')).toBe('new')
  })

  it('запись копится и уходит не чаще раза в 5 секунд', () => {
    const p = player(),
      cloud = yandexCloud(p, {})
    cloud.setItem(CLOUD_KEY, 'a')
    cloud.setItem(CLOUD_KEY, 'b')
    expect(p.calls).toHaveLength(0)
    vi.advanceTimersByTime(0)
    expect(p.calls).toEqual([{ data: { [CLOUD_KEY]: 'b' }, flush: false }])
    cloud.setItem(CLOUD_KEY, 'c')
    vi.advanceTimersByTime(4000)
    expect(p.calls).toHaveLength(1)
    vi.advanceTimersByTime(1000)
    expect(p.calls.at(-1)?.data).toEqual({ [CLOUD_KEY]: 'c' })
    expect(cloud.getItem(CLOUD_KEY)).toBe('c')
  })
})
