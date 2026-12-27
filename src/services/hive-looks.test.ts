import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findSlot } from '../game/world/slots'
import { BEE_SKIN, BOOK_BEES } from '../view-models/bee-book'
import { availableLooks, chooseLook, hiveLook } from '../view-models/hive-looks'
import { loadHiveLooks, saveHiveLooks } from './hive-looks'

const hive = { ...findSlot('g1:h1')!, id: 20, variety: 'lavender' as const }
const available = availableLooks(['common', 'golden', 'lavender', 'festive'])

describe('облики обычных пчёл', () => {
  it('по сорту только после открытия, на клевере остаётся лесная', () => {
    expect(hiveLook(hive, {}, ['common']).kind).toBe('common')
    expect(hiveLook(hive, {}, available).kind).toBe('lavender')
    expect(hiveLook({ ...hive, variety: 'buckwheat' }, {}, ['buckwheat']).kind).toBe('buckwheat')
    expect(hiveLook({ ...hive, variety: 'clover' }, {}, available).kind).toBe('common')
  })
  it('все восемь видов выбираются вручную и не меняют данные самого улья', () => {
    const kinds = availableLooks(BOOK_BEES.filter((k) => k !== null))
    expect(kinds).toHaveLength(8)
    expect(BEE_SKIN.festive).toBe('festival')
    const before = { ...hive }
    for (const kind of kinds) {
      const choices = chooseLook({}, hive, kind, kinds)
      expect(hiveLook(hive, choices, kinds).kind).toBe(kind)
    }
    expect(hive).toEqual(before)
  })
  it('закрытый вид и постороннее место не записываются, старый закрытый облик не применяется', () => {
    const choices = { 'g1:h1': 'dew' } as const
    expect(chooseLook(choices, hive, 'dew', available)).toBe(choices)
    expect(chooseLook(choices, { ...hive, x: 450 }, 'common', available)).toBe(choices)
    expect(hiveLook(hive, choices, available)).toMatchObject({ choice: null, kind: 'lavender' })
  })
})

describe('запоминание облика', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  it('выбор сохраняется на месте улья, отдельно для каждой истории, его можно снять', () => {
    const choices = chooseLook({}, hive, 'golden', available)
    saveHiveLooks('apiary', choices)
    saveHiveLooks('statue', chooseLook({}, hive, 'festive', available))
    const restored = loadHiveLooks('apiary')
    expect(hiveLook({ ...hive, id: 321 }, restored, available).kind).toBe('golden')
    expect(hiveLook({ ...hive, ...findSlot('g0:h1')!, id: hive.id, variety: 'clover' }, restored, available).kind).toBe(
      'common',
    )
    expect(loadHiveLooks('jar')).toEqual({})
    expect(loadHiveLooks('statue')).toEqual({ 'g1:h1': 'festive' })
    const reset = chooseLook(restored, hive, null, available)
    saveHiveLooks('apiary', reset)
    expect(hiveLook(hive, loadHiveLooks('apiary'), available)).toMatchObject({ kind: 'lavender', choice: null })
  })
  it('пропускает повреждённые данные и неизвестные записи', () => {
    const key = 'idle-apiary.hive-looks.jar'
    store.set(key, '{')
    expect(loadHiveLooks('jar')).toEqual({})
    store.set(key, JSON.stringify({ 'g0:f1': 'wax', 'g1:h1': 'future', 'g2:h1': null, 'g0:h2': 'golden' }))
    expect(loadHiveLooks('jar')).toEqual({ 'g0:h2': 'golden' })
  })
})
