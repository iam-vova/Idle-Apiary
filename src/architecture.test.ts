import { describe, expect, it } from 'vitest'

// Границы слоёв (README «Архитектура»). Направление зависимостей одно:
//   game  ←  rendering, ui, audio  ←  app, App.vue
// game — чистая детерминированная симуляция: без браузера, Vue, Pixi, часов и случайности.
// rendering только читает state и не знает об интерфейсе; ui (чистые функции) не знает о рендере.

const sources = import.meta.glob<string>(['./**/*.ts', './**/*.vue', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true })
const files = Object.entries(sources).map(([path, text]) => ({ path: path.slice(2), text }))
const importsOf = (text: string) => [...text.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]!)
const layer = (dir: string) => files.filter((f) => f.path.startsWith(dir + '/'))
/** Код без комментариев — чтобы «без Math.random» в комментарии не считалось вызовом. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')

describe('границы слоёв', () => {
  it('game импортирует только game', () => {
    for (const f of layer('game')) {
      for (const from of importsOf(f.text)) expect(from.startsWith('./'), `${f.path} → ${from}`).toBe(true)
    }
  })

  it('game детерминирован: нет часов, случайности и браузера', () => {
    for (const f of layer('game')) {
      expect(code(f.text), f.path).not.toMatch(/\b(Date\.now|Math\.random|performance\.now|window|document|localStorage)\b/)
    }
  })

  it('rendering не знает об интерфейсе, звуке и Vue', () => {
    for (const f of layer('rendering')) {
      for (const from of importsOf(f.text)) expect(from, f.path).not.toMatch(/^(\.\.\/(ui|app|audio)\/|vue$)/)
    }
  })

  it('ui-функции не знают о рендере и Pixi', () => {
    for (const f of layer('ui').filter((f) => f.path.endsWith('.ts'))) {
      for (const from of importsOf(f.text)) expect(from, f.path).not.toMatch(/^(\.\.\/(rendering|app)\/|pixi\.js$)/)
    }
  })

  it('audio самостоятелен', () => {
    for (const f of layer('audio')) {
      for (const from of importsOf(f.text)) expect(from.startsWith('./'), `${f.path} → ${from}`).toBe(true)
    }
  })

  it('проверка что-то проверяет', () => {
    expect(layer('game').length).toBeGreaterThan(10)
    expect(layer('rendering').length).toBeGreaterThan(5)
  })
})
