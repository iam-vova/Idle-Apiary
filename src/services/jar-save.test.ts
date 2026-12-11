import { describe, expect, it } from 'vitest'
import { harvestHive } from '../game/commands/commands'
import { advanceBlenderProduction } from './blender-production'
import { JAR_RULES, createJarProduction, setJarShare, useJarEconomy } from './jar-production'
import { decodeJar, encodeJar } from './jar-save'

describe('Сохранение «Большой банки»', () => {
  it('банка, доля и хозяйство переживают сохранение', () => {
    const restore = useJarEconomy()
    const s = createJarProduction()
    setJarShare(s, 0.5)
    for (let i = 0; i < 300; i++) advanceBlenderProduction(s, 1000)
    harvestHive(s.game, s.game.hives[0]!.id) // лавки ещё нет — мёд собирается вручную
    const back = decodeJar(encodeJar(s))
    restore()
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.session.game.jar).toEqual(s.game.jar)
    expect(back.data.session.game.jar!.filled).toBeGreaterThan(0)
    expect(back.data.session.game.hives.length).toBe(1)
    expect(back.data.session.elapsedMs).toBe(s.elapsedMs)
  })
  it('сохранение кампании не читается как банка', () => {
    expect(decodeJar(JSON.stringify({ version: 5, core: {} })).ok).toBe(false)
  })
  it('сохранение прежней версии (другая цена мёда, лишние поля) загружается по нынешним правилам', () => {
    const restore = useJarEconomy()
    const raw = JSON.parse(encodeJar(createJarProduction()))
    restore()
    Object.assign(raw.core.state.jar, { price: 2, sold: 3, filled: 5000 })
    const back = decodeJar(JSON.stringify(raw))
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.data.session.game.jar).toMatchObject({ price: JAR_RULES.price, filled: JAR_RULES.target })
    expect(back.data.session.game.jar).not.toHaveProperty('sold')
  })
})
