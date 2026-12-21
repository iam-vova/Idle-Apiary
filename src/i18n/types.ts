export type Locale = 'ru' | 'en' | 'es' | 'de' | 'fr' | 'pt' | 'tr' | 'pl' | 'it'

export const LOCALES: readonly Locale[] = ['ru', 'en', 'es', 'de', 'fr', 'pt', 'tr', 'pl', 'it']

/** Формы множественного числа по категориям Intl.PluralRules. */
export interface PluralForms {
  one: string
  few?: string
  many?: string
  other: string
}

export type MessageValue = string | PluralForms
export interface MessageTree {
  [key: string]: MessageValue | MessageTree
}

/** Строковые литералы словаря превращаются в string, чтобы перевод не обязан был совпадать дословно. */
export type Widen<T> = T extends string
  ? string
  : T extends { other: string }
    ? PluralForms
    : { [K in keyof T]: Widen<T[K]> }

type Join<A extends string, B extends string> = `${A}.${B}`

/** Пути до листьев словаря: 'settings.title', 'sample.jars'. */
export type KeyOf<T> = {
  [K in keyof T & string]: T[K] extends string ? K : T[K] extends { other: string } ? K : Join<K, KeyOf<T[K]>>
}[keyof T & string]

export type Params = Record<string, string | number>
