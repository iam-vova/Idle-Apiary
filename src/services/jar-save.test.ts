import { describe, expect, it } from 'vitest'
import { harvestHive } from '../game/commands/commands'
import { advanceBlenderProduction, upgradeBlenderWorkshop } from './blender-production'
import { CONFIG } from '../game/model/config'
import { buildPedestal, setHiveSpec, startPart, upgradeWorkshop } from '../game/slice/statue'
import { JAR_CONFIG, JAR_RULES, createJarProduction, setJarShare } from './jar-production'
import { decodeJar, encodeJar } from './jar-save'
import { createSnapshotPersistence } from './storage'

describe('Сохранение «Большой банки»', () => {
  it('банка, доля и хозяйство переживают сохранение', () => {
    const s = createJarProduction()
    setJarShare(s, 0.5)
    for (let i = 0; i < 300; i++) advanceBlenderProduction(s, 1000)
    harvestHive(s.game, s.game.hives[0]!.id) // лавки ещё нет — мёд собирается вручную
    const back = decodeJar(encodeJar(s))
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.session.game.jar).toEqual(s.game.jar)
    expect(back.data.session.game.jar!.filled).toBeGreaterThan(0)
    expect(back.data.session.game.hives.length).toBe(1)
    expect(back.data.session.elapsedMs).toBe(s.elapsedMs)
    expect(back.data.session.homestead.config).toBe(JAR_CONFIG)
  })
  it('статуя: соты, мастерская и детали сохраняются; сохранение отдельное от банки', () => {
    const s = createJarProduction('statue')
    s.game.coins = 10_000
    expect(buildPedestal(s.game).ok && upgradeWorkshop(s.game).ok).toBe(true)
    setHiveSpec(s.game, s.game.hives[0]!.id, 'wax')
    for (let i = 0; i < 300; i++) {
      advanceBlenderProduction(s, 1000)
      for (const h of s.game.hives) harvestHive(s.game, h.id, JAR_CONFIG)
    }
    expect(s.game.statue!.wax + s.game.statue!.raw).toBeGreaterThan(0)
    s.game.statue!.wax = 500
    expect(startPart(s.game, 'base').ok).toBe(true)
    const raw = encodeJar(s, 'statue')
    const back = decodeJar(raw, 'statue')
    expect(back.ok && back.data.session.game.statue).toEqual(s.game.statue)
    expect(back.ok && back.data.session.game.hives[0]!.spec).toBe('wax')
    expect(decodeJar(raw).ok).toBe(false)
    expect(decodeJar(encodeJar(createJarProduction()), 'statue').ok).toBe(false)
  })
  it('экономика банки — конфиг её сессии, общий CONFIG не меняется', () => {
    const s = createJarProduction()
    expect(s.homestead.config.flowerRegen).not.toBe(CONFIG.flowerRegen)
    expect(s.homestead.config.prices.beeGrowth).not.toBe(CONFIG.prices.beeGrowth)
    expect(Object.isFrozen(JAR_CONFIG)).toBe(true)
  })
  it('сохранение кампании не читается как банка', () => {
    expect(decodeJar(JSON.stringify({ version: 5, core: {} })).ok).toBe(false)
  })
  it('сохранение прежней версии (другая цена мёда, лишние поля) загружается по нынешним правилам', () => {
    const raw = JSON.parse(encodeJar(createJarProduction()))
    Object.assign(raw.core.state.jar, { price: 2, sold: 3, filled: 5000 })
    const back = decodeJar(JSON.stringify(raw))
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.session.game.jar).toMatchObject({ price: JAR_RULES.price, filled: JAR_RULES.target })
    expect(back.data.session.game.jar).not.toHaveProperty('sold')
  })
  it('битый пасечник — запись отклоняется, и загружается исправная резервная', () => {
    const good = encodeJar(createJarProduction())
    const broken = JSON.parse(good)
    delete broken.homestead.keeper.path
    const store = new Map([
      ['main', JSON.stringify(broken)],
      ['backup', good],
    ])
    const kv = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
    expect(decodeJar(JSON.stringify(broken)).ok).toBe(false)
    const p = createSnapshotPersistence({ main: 'main', backup: 'backup' }, { decode: decodeJar }, kv)
    expect(p.loaded?.source).toBe('backup')
  })
  it('запись новее этой версии игры не перезаписывается резервной', () => {
    const good = encodeJar(createJarProduction())
    const newer = { ...JSON.parse(good), version: 99 }
    expect(decodeJar(JSON.stringify(newer))).toMatchObject({ ok: false, future: true })
    const store = new Map([
      ['main', JSON.stringify(newer)],
      ['backup', good],
    ])
    const kv = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
    const p = createSnapshotPersistence({ main: 'main', backup: 'backup' }, { decode: decodeJar }, kv)
    expect(p.loaded).toBeNull()
    expect(p.persist(good)).toBe(false)
    expect(store.get('main')).toBe(JSON.stringify(newer))
  })
})

describe('Цены «Большой банки»', () => {
  it('улучшение лавки стоит по ценам банки, а не кампании', () => {
    const s = createJarProduction()
    s.game.shop = { id: 999, type: 'shop', x: 0, y: 0, level: 2 } as never
    const price = JAR_CONFIG.shopLevels[1]!.upgradePrice!
    expect(price).not.toBe(CONFIG.shopLevels[1]!.upgradePrice)
    s.game.coins = price
    expect(upgradeBlenderWorkshop(s, 'shop')).toMatchObject({ ok: true })
    expect(s.game.coins).toBe(0)
  })
})
