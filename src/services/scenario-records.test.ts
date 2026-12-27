import { beforeEach, describe, expect, it } from 'vitest'
import { loadRecords, recordFinish } from './scenario-records'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage
})

describe('рекорды историй', () => {
  it('испорченная запись читается как пустая, годные рекорды остаются', () => {
    store.set('idle-apiary.scenarios', 'null')
    expect(loadRecords()).toEqual({})
    store.set('idle-apiary.scenarios', '{"jar":{"bestMs":"x"},"apiary":{"bestMs":60000},"other":1}')
    expect(loadRecords()).toEqual({ apiary: { bestMs: 60000 } })
    expect(recordFinish('jar', 1000)).toEqual({ apiary: { bestMs: 60000 }, jar: { bestMs: 1000 } })
  })
})
