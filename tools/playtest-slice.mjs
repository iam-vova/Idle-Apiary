// Reproducible virtual-time checks, not a replacement for human playtesting.
import { createServer } from 'vite'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'silent', appType: 'custom' })
try {
  const farm = await server.ssrLoadModule('/src/game/slice/homestead.ts')
  const { createSliceSession } = await server.ssrLoadModule('/src/services/slice-session.ts')
  const commands = await server.ssrLoadModule('/src/game/commands/commands.ts')
  const { checkInvariants } = await server.ssrLoadModule('/src/game/systems/invariants.ts')
  const result = []
  for (const mode of ['start', 'invest', 'automated']) {
    const state = createSliceSession(0, mode === 'automated')
    if (mode !== 'automated') state.coins = 140
    const s = farm.createHomestead(state)
    let now = 0
    const tick = () => { now += 50; farm.advanceHomestead(s, now) }
    if (mode === 'automated') s.board = true
    else { farm.buildBoard(s); while (!s.board && now < 120_000) tick() }
    const rows = []
    for (const id of [101, 102, 103]) {
      while (s.phase !== 'idle' && now < 600_000) tick()
      if (mode === 'invest' && id === 102) {
        commands.purchaseBee(state, state.hives[0].id); commands.purchaseBee(state, state.hives[0].id)
        if (!farm.requestBuild(s, 'flower', 'g0:f2')) throw new Error('Growth purchase unavailable')
      }
      farm.inspectBoard(s)
      if (!farm.takeOrder(s, id)) throw new Error(`Cannot take ${id}`)
      const started = now, shipped = state.stats.ordersShipped, phases = {}
      const produced = state.stats.honeyProduced
      while (state.stats.ordersShipped === shipped && now - started < 180_000) {
        phases[s.phase] = (phases[s.phase] ?? 0) + .05; tick()
      }
      if (state.stats.ordersShipped !== shipped + 1) throw new Error(`Order ${id} stuck`)
      const errors = checkInvariants(state); if (errors.length) throw new Error(errors.join('; '))
      rows.push({ id, seconds: (now - started) / 1000, phases: Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, +v.toFixed(2)])), produced: state.stats.honeyProduced - produced, coins: state.coins, bees: state.bees.length, beds: state.flowers.length })
    }
    result.push({ mode, orders: rows })
  }
  console.log(JSON.stringify(result, null, 2))
} finally { await server.close() }
