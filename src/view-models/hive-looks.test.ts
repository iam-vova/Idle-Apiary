import { describe, expect, it } from 'vitest'
import { hiveLook } from './hive-looks'

describe('облик пчёл улья', () => {
  const hive = { id: 7, variety: 'lavender' as const }

  it('следует за сортом, если пчела сорта открыта', () => {
    expect(hiveLook(hive, ['common']).kind).toBe('common')
    expect(hiveLook(hive, ['common', 'lavender']).kind).toBe('lavender')
    expect(hiveLook({ ...hive, variety: 'buckwheat' }, ['buckwheat']).kind).toBe('buckwheat')
  })

  it('у клевера всегда лесные пчёлы, редкие не назначаются', () => {
    expect(hiveLook({ ...hive, variety: 'clover' }, ['common', 'golden', 'dew']).kind).toBe('common')
  })
})
