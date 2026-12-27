import { describe, expect, it } from 'vitest'

// Границы слоёв и порядок папок (README «Архитектура»). Направление зависимостей одно:
//   game  ←  rendering · view-models · audio  ←  services · composables  ←  ui  ←  components
// ui — общие блоки интерфейса (кнопка, значок, полоса, панель): не знают об игре и экранах.
// game — чистая детерминированная симуляция: без браузера, Vue, Pixi, часов и случайности.
// rendering только читает state и не знает об интерфейсе; view-models — чистые функции без Vue и Pixi.

const sources = import.meta.glob<string>(['./**/*.ts', './**/*.vue', './**/*.scss', '!./**/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const files = Object.entries(sources).map(([path, text]) => ({ path: path.slice(2), text }))
const layer = (dir: string) => files.filter((f) => f.path.startsWith(dir + '/'))
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')

/** Импорты файла: относительные — как пути от src (game/model/config), пакеты — как есть (vue, pixi.js). */
function importsOf(file: { path: string; text: string }): string[] {
  return [...file.text.matchAll(/^(?:import|export)[^'"]*from\s*['"]([^'"]+)['"]|^import\s*['"]([^'"]+)['"]/gm)].map(
    (m) => {
      const spec = (m[1] ?? m[2])!
      if (!spec.startsWith('.')) return spec
      const parts = file.path.split('/').slice(0, -1)
      for (const step of spec.split('/')) {
        if (step === '..') parts.pop()
        else if (step !== '.') parts.push(step)
      }
      return parts.join('/')
    },
  )
}

/** Слой может зависеть только от перечисленных папок src и пакетов. */
function onlyDependsOn(dir: string, allowed: string[]) {
  for (const f of layer(dir).filter((f) => !f.path.endsWith('.scss'))) {
    for (const target of importsOf(f)) {
      expect(
        allowed.some((a) => target === a || target.startsWith(a + '/')),
        `${f.path} → ${target}`,
      ).toBe(true)
    }
  }
}

describe('границы слоёв', () => {
  it('game — только game', () => onlyDependsOn('game', ['game']))
  it('rendering — только game', () => onlyDependsOn('rendering', ['game', 'rendering', 'assets', 'i18n']))
  it('view-models — game, без Vue и Pixi', () => onlyDependsOn('view-models', ['game', 'view-models', 'i18n']))
  it('audio самостоятелен', () => onlyDependsOn('audio', ['audio']))
  it('services не знают о компонентах', () =>
    onlyDependsOn('services', ['game', 'rendering', 'view-models', 'audio', 'assets', 'services', 'i18n']))
  it('composables не знают о компонентах', () =>
    onlyDependsOn('composables', ['game', 'view-models', 'audio', 'services', 'composables', 'vue', 'i18n']))
  it('i18n самостоятелен', () => onlyDependsOn('i18n', ['i18n']))
  it('ui не знает о компонентах и игре', () =>
    onlyDependsOn('ui', ['ui', 'view-models', 'composables', 'assets', 'i18n', 'vue']))

  it('game детерминирован: нет часов, случайности и браузера', () => {
    for (const f of layer('game')) {
      expect(code(f.text), f.path).not.toMatch(
        /\b(Date\.now|Math\.random|performance\.now|window|document|localStorage)\b/,
      )
    }
  })
})

describe('порядок папок', () => {
  it('Vue-компоненты — только в components/<Имя>/<Имя>.vue и ui/<Имя>/<Имя>.vue', () => {
    for (const f of files.filter((f) => f.path.endsWith('.vue'))) {
      expect(f.path, f.path).toMatch(/^(?:components|ui)\/([A-Z]\w+)\/\1\.vue$/)
    }
  })

  it('composables — только useXxx.ts', () => {
    for (const f of layer('composables')) expect(f.path).toMatch(/^composables\/use[A-Z]\w+\.ts$/)
  })

  it('компонент: корневой блок по имени, стили — в styles/component.scss', () => {
    for (const f of files.filter((f) => f.path.endsWith('.vue'))) {
      const [root, name] = f.path.split('/') as [string, string]
      const block = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
      const dir = `${root}/${name}/styles/`
      expect(f.text, f.path).toContain('<style lang="scss" src="./styles/component.scss"></style>')
      expect(f.text, f.path).not.toMatch(/<style(?![^>]*src=)/) // стилей внутри компонента нет
      expect(f.text, `${f.path}: корневой блок .${block}`).toMatch(new RegExp(`class="${block}[" ]`))
      expect(sources[`./${dir}${block}.scss`], `${dir}${block}.scss`).toBeDefined()
      expect(sources[`./${dir}component.scss`], `${dir}component.scss`).toMatch(new RegExp(`@use '${block}'`))
    }
  })

  it('один файл стилей — один блок: имя файла и есть блок', () => {
    for (const f of files.filter((f) => /^(?:components|ui)\/\w+\/styles\/(?!component\.scss)/.test(f.path))) {
      const block = f.path.split('/').pop()!.replace('.scss', '')
      const roots = [...code(f.text).matchAll(/^\.([a-z][a-z0-9-]*)\s*\{/gm)].map((m) => m[1])
      expect(roots, f.path).toEqual([block])
    }
  })

  it('проверка что-то проверяет', () => {
    expect(layer('game').length).toBeGreaterThan(10)
    expect(files.filter((f) => f.path.endsWith('.vue')).length).toBeGreaterThan(0)
  })
})
