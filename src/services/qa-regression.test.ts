/** Регрессии по отчёту QA 21.12: сохранение «Воскового шедевра» после отливки (QA-01), события SDK при позднем старте (QA-04). */
import { test, expect, vi } from 'vitest'
import { createJarProduction } from './jar-production'
import { encodeJar, decodeJar } from './jar-save'
import { statueBotTick } from './goal-bot'
import { createSnapshotPersistence } from './storage'
import { advanceBlenderProduction } from './blender-production'
test('QA-01 | a four-comb batch at level 3 should survive a normal save and load', () => {
  const s = createJarProduction('statue'),
    st = s.game.statue!
  Object.assign(st, { pedestal: true, workshop: 3, raw: 4 })
  advanceBlenderProduction(s, 20000)
  expect(st.bars).toBe(1)
  const data = decodeJar(encodeJar(s, 'statue'), 'statue')
  expect(data.ok, JSON.stringify({ wax: st.wax, bars: st.bars, error: data.ok ? null : data.reason })).toBe(true)
})
test('QA-01 | natural progression should retain every 15-second checkpoint', () => {
  const s = createJarProduction('statue'),
    db = new Map<string, string>()
  const store = {
    getItem: (k: string) => db.get(k) ?? null,
    setItem: (k: string, v: string) => void db.set(k, v),
    removeItem: (k: string) => void db.delete(k),
  }
  const open = () =>
    createSnapshotPersistence({ main: 'primary', backup: 'backup' }, { decode: (r) => decodeJar(r, 'statue') }, store)
  const p = open()
  for (let t = 0; t < 1140; t++) {
    statueBotTick(s, t)
    if ((t + 1) % 15 !== 0) continue
    p.persist(encodeJar(s, 'statue'))
    const old = open().loaded!.data.session
    expect([old.elapsedMs, old.game.coins], JSON.stringify({ wax: s.game.statue!.wax, status: p.status })).toEqual([
      s.elapsedMs,
      s.game.coins,
    ])
  }
})
test('QA-04 | late SDK should observe loading before gameplay', async () => {
  vi.resetModules()
  let script: { onload: () => void } | undefined
  const calls: string[] = []
  vi.stubGlobal('location', { search: '?crazygames' })
  vi.stubGlobal('document', {
    createElement: () => ({}),
    head: { append: (s: { onload: () => void }) => (script = s) },
  })
  vi.stubGlobal('window', {
    CrazyGames: {
      SDK: {
        init: async () => {},
        environment: 'local',
        game: Object.fromEntries(
          ['loadingStart', 'loadingStop', 'gameplayStart', 'gameplayStop'].map((k) => [k, () => calls.push(k)]),
        ),
      },
    },
  })
  try {
    const sdk = await import('./crazygames')
    sdk.crazyLoading(true)
    sdk.crazyLoading(false)
    sdk.crazyGameplay(true)
    script!.onload()
    await sdk.initCrazyGames()
    await Promise.resolve()
    expect(calls).toEqual(['loadingStart', 'loadingStop', 'gameplayStart'])
  } finally {
    vi.unstubAllGlobals()
    vi.resetModules()
  }
})
test('CrazyGames muteAudio: настройка площадки глушит звук и следит за изменением', async () => {
  vi.resetModules()
  let script: { onload: () => void } | undefined
  let listener: ((s: { muteAudio?: boolean }) => void) | undefined
  vi.stubGlobal('location', { search: '?crazygames' })
  vi.stubGlobal('document', {
    createElement: () => ({}),
    head: { append: (s: { onload: () => void }) => (script = s) },
  })
  vi.stubGlobal('window', {
    CrazyGames: {
      SDK: {
        init: async () => {},
        environment: 'local',
        game: {
          settings: { muteAudio: true },
          addSettingsChangeListener: (l: typeof listener) => (listener = l),
          loadingStart() {},
          loadingStop() {},
          gameplayStart() {},
          gameplayStop() {},
        },
      },
    },
  })
  try {
    const sdk = await import('./crazygames')
    const audio = await import('../audio/sfx')
    const ready = sdk.initCrazyGames()
    script!.onload()
    await ready
    expect(audio.isPlatformMuted()).toBe(true)
    listener!({ muteAudio: false })
    expect(audio.isPlatformMuted()).toBe(false)
  } finally {
    vi.unstubAllGlobals()
    vi.resetModules()
  }
})
