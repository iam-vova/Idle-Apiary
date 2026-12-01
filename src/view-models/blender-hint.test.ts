import { describe, expect, it } from 'vitest'
import { tutorialHint, type HintContext } from './blender-hint'

const ctx = (patch: Partial<HintContext>): HintContext => ({
  quest: '',
  picked: null,
  buildMenu: false,
  building: false,
  buildKind: 'hive',
  boardUnread: false,
  boardOrdered: false,
  ...patch,
})

describe('подсказка обучения', () => {
  it('без задания ничего не подсвечивает', () => {
    expect(tutorialHint(ctx({}))).toBe('')
  })

  it('стройка ведёт по шагам: кнопка → строка → место', () => {
    expect(tutorialHint(ctx({ quest: 'first-bed' }))).toBe('build')
    expect(tutorialHint(ctx({ quest: 'first-bed', buildMenu: true }))).toBe('row-flower')
    expect(tutorialHint(ctx({ quest: 'first-bed', building: true, buildKind: 'hive' }))).toBe('row-flower')
    expect(tutorialHint(ctx({ quest: 'first-bed', building: true, buildKind: 'flower' }))).toBe('site')
  })

  it('покупка в панели: сначала постройка на карте, потом кнопка', () => {
    expect(tutorialHint(ctx({ quest: 'bee' }))).toBe('map-hive')
    expect(tutorialHint(ctx({ quest: 'bee', picked: 'hive' }))).toBe('bee')
    expect(tutorialHint(ctx({ quest: 'bed-care', picked: 'hive' }))).toBe('map-flower')
  })

  it('заказ: значок над доской, если он висит', () => {
    expect(tutorialHint(ctx({ quest: 'accept', boardUnread: true }))).toBe('alert')
    expect(tutorialHint(ctx({ quest: 'accept' }))).toBe('map-board')
    expect(tutorialHint(ctx({ quest: 'accept', picked: 'board' }))).toBe('accept')
  })

  it('заказанную доску строить не зовёт', () => {
    expect(tutorialHint(ctx({ quest: 'board' }))).toBe('build')
    expect(tutorialHint(ctx({ quest: 'board', boardOrdered: true }))).toBe('')
  })

  it('во время стройки чужие подсказки молчат', () => {
    expect(tutorialHint(ctx({ quest: 'water', buildMenu: true }))).toBe('')
  })
})
