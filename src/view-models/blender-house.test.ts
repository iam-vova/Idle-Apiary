import { describe, expect, it } from 'vitest'
import { createSliceSession } from '../services/slice-session'
import { createHomestead } from '../game/slice/homestead'
import { houseJournal } from './blender-house'

const fresh = () => createHomestead(createSliceSession(0))

describe('итоги дома', () => {
  it('в начале игры итоги нулевые', () => {
    const j = houseJournal(fresh())
    expect(j.stats.map((r) => r.label)).toEqual([
      'Мёда произведено',
      'Заказов выполнено',
      'Монет заработано',
      'Время на пасеке',
    ])
    expect(j.stats[0]?.value).toBe('0 банок')
  })
  it('склонение банок и часы во времени', () => {
    const s = fresh()
    s.game.stats.honeyProduced = 21.7
    s.game.time = 3900
    const j = houseJournal(s)
    expect(j.stats[0]?.value).toBe('21 банка')
    expect(j.stats[3]?.value).toBe('1 ч 5 мин')
  })
  it('в «Большой банке» вместо заказов — сколько мёда в банке', () => {
    const s = fresh()
    s.game.jar = { filled: 241.6, share: 0.25, carry: 0, price: 1 } as NonNullable<typeof s.game.jar>
    expect(houseJournal(s).stats[1]).toMatchObject({
      label: 'Мёда в банке',
      value: expect.stringMatching(/^241 \/ 1\s200$/),
    })
  })
})
