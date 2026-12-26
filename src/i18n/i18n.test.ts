import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  formatNumber,
  getLocale,
  LOCALES,
  loadLocale,
  messageKeys,
  onLocaleChange,
  resolveLocale,
  setLocale,
  setReadTracker,
  t,
} from '.'

beforeEach(async () => {
  await setLocale('ru')
})

afterEach(() => {
  setReadTracker(undefined)
})

describe('i18n', () => {
  it('переводит ключи и подставляет параметры', () => {
    expect(t('settings.title')).toBe('Настройки')
    expect(t('settings.restartConfirm', { story: 'Луг' })).toContain('«Луг»')
    setLocale('en')
    expect(t('settings.title')).toBe('Settings')
    expect(t('settings.enableNamed', { name: 'Music' })).toBe('Turn on: Music')
  })

  it('склоняет по-русски', () => {
    expect(t('units.jars', { count: 1 })).toBe('1 банка')
    expect(t('units.jars', { count: 2 })).toBe('2 банки')
    expect(t('units.jars', { count: 5 })).toBe('5 банок')
    expect(t('units.jars', { count: 11 })).toBe('11 банок')
    expect(t('units.jars', { count: 21 })).toBe('21 банка')
    expect(t('units.jars', { count: 1.5 })).toBe('1,5 банки')
  })

  it('склоняет по-английски', () => {
    setLocale('en')
    expect(t('units.jars', { count: 1 })).toBe('1 jar')
    expect(t('units.jars', { count: 0 })).toBe('0 jars')
    expect(t('units.jars', { count: 1200 })).toBe('1,200 jars')
  })

  it('склоняет по-польски', async () => {
    await setLocale('pl')
    expect(t('units.jars', { count: 1 })).toBe('1 słoik')
    expect(t('units.jars', { count: 3 })).toBe('3 słoiki')
    expect(t('units.jars', { count: 5 })).toBe('5 słoików')
    expect(t('units.jars', { count: 22 })).toBe('22 słoiki')
  })

  it('форматирует числа по языку', () => {
    expect(formatNumber(12345.6, { maximumFractionDigits: 1 }).replace(/\s/g, ' ')).toBe('12 345,6')
    setLocale('en')
    expect(formatNumber(12345.6, { maximumFractionDigits: 1 })).toBe('12,345.6')
  })

  it('выбирает язык из кандидатов', () => {
    expect(resolveLocale(['ru-RU', 'en'])).toBe('ru')
    expect(resolveLocale(['de-DE', 'en_GB'])).toBe('de')
    expect(resolveLocale(['pt-BR', 'en'])).toBe('pt')
    expect(resolveLocale(['ja', 'ko'])).toBe('en')
    expect(resolveLocale(['ja', 'fr'])).toBe('fr')
    expect(resolveLocale([undefined, null, ' RU '])).toBe('ru')
    expect(resolveLocale([])).toBe('en')
  })

  it('возвращает ключ для неизвестного сообщения', () => {
    expect(t('nope.missing' as never)).toBe('nope.missing')
  })

  it('оповещает о смене языка и отмечает чтение', () => {
    const seen: string[] = []
    let reads = 0
    const off = onLocaleChange((locale) => seen.push(locale))
    setReadTracker(() => reads++)
    setLocale('en')
    setLocale('en')
    off()
    setLocale('ru')
    expect(seen).toEqual(['en'])
    getLocale()
    expect(reads).toBeGreaterThan(0)
  })

  it('словари содержат одинаковые ключи', async () => {
    await Promise.all(LOCALES.map(loadLocale))
    for (const locale of LOCALES) expect(messageKeys(locale), locale).toEqual(messageKeys('ru'))
  })

  it('язык, который ещё грузится, применяется после загрузки; выбранный позже — главнее', async () => {
    const slow = setLocale('tr')
    await setLocale('en')
    await slow
    expect(getLocale()).toBe('en')
    await setLocale('de')
    expect(t('settings.title')).not.toBe('Настройки')
  })
})
