import { expect, it } from 'vitest'
import { checkInvariants } from '../game/systems/invariants'
import { catchUp } from '../game/systems/clock'
import { createSliceSession } from './slice-session'

it.each([false, true])('проверочный сценарий developed=%s имеет корректное независимое состояние', (developed) => {
  const a = createSliceSession(1000, developed),
    b = createSliceSession(1000, developed)
  expect(checkInvariants(a)).toEqual([])
  catchUp(a, 61_000)
  expect(checkInvariants(a)).toEqual([])
  expect(b.time).toBe(0)
  expect(a).not.toEqual(b)
})
