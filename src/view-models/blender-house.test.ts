import { describe, expect, it } from 'vitest'
import { createSliceSession } from '../services/slice-session'
import { createHomestead } from '../game/slice/homestead'
import { houseJournal } from './blender-house'

const fresh = () => createHomestead(createSliceSession(0))

describe('журнал дома', () => {
  it('в начале игры заказов и записей нет, итоги нулевые', () => {
    const j = houseJournal(fresh())
    expect(j.receipts).toEqual([])
    expect(j.stats.map((r) => r.label)).toEqual([
      'Мёда собрано',
      'Заказов выполнено',
      'Монет заработано',
      'Цветников полито',
    ])
    expect(j.stats[0]?.value).toBe('0 банок')
  })
  it('квитанции: склонение банок и время выполнения', () => {
    const s = fresh()
    const receipt = (id: number, amount: number, seconds: number) => ({
      id,
      customer: `Покупатель ${id}`,
      amount,
      reward: 10,
      seconds,
      produced: 0,
      durations: {},
    })
    s.receipts.push(receipt(1, 1, 42), receipt(2, 3, 119.6), receipt(3, 12, 600), receipt(4, 21, 61))
    s.history.unshift('Построена доска объявлений')
    const j = houseJournal(s)
    expect(j.receipts.map((r) => r.text)).toEqual([
      '1 банка · за 42 с',
      '3 банки · за 2 мин 0 с',
      '12 банок · за 10 мин 0 с',
      '21 банка · за 1 мин 1 с',
    ])
    expect(j.receipts[0]).toMatchObject({ id: 1, title: 'Покупатель 1', reward: 10 })
    expect(j.history[0]).toBe('Построена доска объявлений')
  })
})
