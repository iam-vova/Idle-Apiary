// Reproducible virtual-time checks, not a replacement for human playtesting.
import { createServer } from 'vite'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'silent', appType: 'custom' })
try {
  const farm = await server.ssrLoadModule('/src/game/slice/homestead.ts')
  const { createSliceSession } = await server.ssrLoadModule('/src/services/slice-session.ts')
  const commands = await server.ssrLoadModule('/src/game/commands/commands.ts')
  const { checkInvariants } = await server.ssrLoadModule('/src/game/systems/invariants.ts')
  const { freeSlots } = await server.ssrLoadModule('/src/game/world/slots.ts')
  const result = []
  for (const mode of ['start', 'invest', 'automated']) {
    const state = createSliceSession(0, mode === 'automated')
    if (mode !== 'automated') state.coins = 140
    const s = farm.createHomestead(state)
    let now = 0
    // без лавки мёд из ульев собирает игрок: раз в 5 с, как в контрольном прогоне QA
    const tick = () => {
      now += 50
      farm.advanceHomestead(s, now)
      if (!state.shop && now % 5000 === 0) for (const h of state.hives) commands.harvestHive(state, h.id)
    }
    if (mode === 'automated') s.board = true
    else { farm.buildBoard(s); while (!s.board && now < 120_000) tick() }
    const rows = []
    for (const id of [101, 102, 103]) {
      while (s.phase !== 'idle' && now < 1_200_000) tick()
      if (mode === 'invest' && id === 102) {
        commands.purchaseBee(state, state.hives[0].id); commands.purchaseBee(state, state.hives[0].id)
        // первое свободное место для цветника (места открываются по главам, жёсткий id устарел)
        const slot = freeSlots(state, 'flower')[0]?.id
        // нет места или монет — заказ идёт без роста (рост здесь не цель проверки)
        if (slot) farm.requestBuild(s, 'flower', slot)
      }
      farm.inspectBoard(s)
      if (!farm.takeOrder(s, id)) throw new Error(`Cannot take ${id}`)
      const started = now, shipped = state.stats.ordersShipped, phases = {}
      const produced = state.stats.honeyProduced
      while (state.stats.ordersShipped === shipped && now - started < 360_000) {
        phases[s.phase] = (phases[s.phase] ?? 0) + .05; tick()
      }
      if (state.stats.ordersShipped !== shipped + 1) throw new Error(`Order ${id} stuck: ${mode} ${JSON.stringify({ active: state.orders.active, hives: state.hives.map((h) => [h.variety, h.honey]), phase: s.phase, shop: !!state.shop, coins: state.coins })}`)
      const errors = checkInvariants(state); if (errors.length) throw new Error(errors.join('; '))
      rows.push({ id, seconds: (now - started) / 1000, phases: Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, +v.toFixed(2)])), produced: state.stats.honeyProduced - produced, coins: state.coins, bees: state.bees.length, beds: state.flowers.length })
    }
    result.push({ mode, orders: rows })
  }
  console.log(JSON.stringify(result, null, 2))
} finally { await server.close() }
