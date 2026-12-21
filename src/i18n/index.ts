import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { it } from './it'
import { pl } from './pl'
import { pt } from './pt'
import { ru, type MessageKey } from './ru'
import { tr } from './tr'
import { LOCALES, type Locale, type MessageTree, type MessageValue, type Params, type PluralForms } from './types'

export { LOCALES, type Locale, type MessageKey, type Params }

/** Названия языков на них самих — для переключателя. */
export const LOCALE_NAMES: Record<Locale, string> = {
  ru: 'Русский',
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  fr: 'Français',
  pt: 'Português',
  tr: 'Türkçe',
  pl: 'Polski',
  it: 'Italiano',
}

const dictionaries: Record<Locale, MessageTree> = {
  ru: ru as unknown as MessageTree,
  en: en as unknown as MessageTree,
  es: es as unknown as MessageTree,
  de: de as unknown as MessageTree,
  fr: fr as unknown as MessageTree,
  pt: pt as unknown as MessageTree,
  tr: tr as unknown as MessageTree,
  pl: pl as unknown as MessageTree,
  it: it as unknown as MessageTree,
}
const fallbacks: Record<Locale, Locale[]> = {
  ru: ['ru', 'en'],
  en: ['en', 'ru'],
  es: ['es', 'en', 'ru'],
  de: ['de', 'en', 'ru'],
  fr: ['fr', 'en', 'ru'],
  pt: ['pt', 'en', 'ru'],
  tr: ['tr', 'en', 'ru'],
  pl: ['pl', 'en', 'ru'],
  it: ['it', 'en', 'ru'],
}
const numberTags: Record<Locale, string> = {
  ru: 'ru-RU',
  en: 'en-US',
  es: 'es-ES',
  de: 'de-DE',
  fr: 'fr-FR',
  pt: 'pt-BR',
  tr: 'tr-TR',
  pl: 'pl-PL',
  it: 'it-IT',
}

let current: Locale = 'ru'
const listeners = new Set<(locale: Locale) => void>()
let readTracker: (() => void) | undefined

/** Позволяет слою UI отслеживать чтение языка (Vue подписывает реактивность). */
export function setReadTracker(fn: (() => void) | undefined) {
  readTracker = fn
}

export function getLocale(): Locale {
  readTracker?.()
  return current
}

export function setLocale(locale: Locale) {
  if (locale === current) return
  current = locale
  for (const fn of listeners) fn(locale)
}

export function onLocaleChange(fn: (locale: Locale) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Первый подходящий язык из списка кандидатов вроде navigator.languages; иначе английский. */
export function resolveLocale(candidates: readonly (string | null | undefined)[]): Locale {
  for (const candidate of candidates) {
    const lang = candidate?.trim().toLowerCase().split(/[-_]/)[0]
    const match = LOCALES.find((locale) => locale === lang)
    if (match) return match
  }
  return 'en'
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}

const formatters = new Map<string, Intl.NumberFormat>()

export function formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  const locale = getLocale()
  const id = `${locale}|${JSON.stringify(options)}`
  let formatter = formatters.get(id)
  if (!formatter) {
    formatter = new Intl.NumberFormat(numberTags[locale], options)
    formatters.set(id, formatter)
  }
  return formatter.format(value)
}

const pluralRules = new Map<Locale, Intl.PluralRules>()

function pluralForm(locale: Locale, forms: PluralForms, count: number): string {
  let rules = pluralRules.get(locale)
  if (!rules) {
    rules = new Intl.PluralRules(numberTags[locale])
    pluralRules.set(locale, rules)
  }
  const category = rules.select(count) as keyof PluralForms
  return forms[category] ?? forms.other
}

function lookup(tree: MessageTree, key: string): MessageValue | undefined {
  let node: MessageValue | MessageTree | undefined = tree
  for (const part of key.split('.')) {
    if (!node || typeof node === 'string') return undefined
    node = (node as MessageTree)[part]
  }
  if (typeof node === 'string') return node
  if (node && typeof node.other === 'string') return node as PluralForms
  return undefined
}

function interpolate(text: string, params: Params | undefined): string {
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    if (value === undefined) return match
    return typeof value === 'number' ? formatNumber(value) : value
  })
}

/** Перевод по ключу. Число `count` выбирает форму множественного числа. */
export function t(key: MessageKey, params?: Params): string {
  const locale = getLocale()
  for (const candidate of fallbacks[locale]) {
    const value = lookup(dictionaries[candidate], key)
    if (value === undefined) continue
    const text = typeof value === 'string' ? value : pluralForm(candidate, value, Number(params?.count ?? 0))
    return interpolate(text, params)
  }
  return key
}

/** Все ключи-листья словаря — для проверки полноты переводов. */
export function messageKeys(locale: Locale): string[] {
  const keys: string[] = []
  const walk = (tree: MessageTree, prefix: string) => {
    for (const [name, node] of Object.entries(tree)) {
      const path = prefix ? `${prefix}.${name}` : name
      if (typeof node === 'string' || typeof node.other === 'string') keys.push(path)
      else walk(node as MessageTree, path)
    }
  }
  walk(dictionaries[locale], '')
  return keys.sort()
}
