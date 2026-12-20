import { describe, expect, it, vi } from 'vitest'
import {
  createBlenderProduction,
  advanceBlenderProduction,
  buildBlenderHive,
  purchaseBlenderUpgrade,
} from './blender-production'
import {
  FARM_SAVE_VERSION,
  decodeFarm,
  encodeFarm,
  savedQuestIndex,
  savedQuestProgress,
  type FarmProgress,
} from './blender-save'
import { buildBoard, takeOrder, declineOrder, SLICE_RULES, upgradeBoard } from '../game/slice/homestead'
import { createSnapshotPersistence, safeStorage } from './storage'
import { BLENDER_QUESTS, chapterStart } from '../view-models/blender-quests'
import { checkInvariants } from '../game/systems/invariants'
import { harvestHive } from '../game/commands/commands'

const progress: FarmProgress = { questIndex: 4, largestOrder: 0, guideHidden: true, playing: false }
const restore = (session: ReturnType<typeof createBlenderProduction>) => {
  const result = decodeFarm(encodeFarm(session, progress))
  if (!result.ok) throw new Error(result.reason)
  return result.data
}
function store() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v)
    },
    removeItem: (k: string) => {
      data.delete(k)
    },
  }
}
const keys = { main: 'idle-apiary.farm.save', backup: 'idle-apiary.farm.save.backup' }

/** Ключи сохранения прежней версии игры: новая запись не должна их трогать. */
const SAVE_KEY = 'idle-apiary.save',
  BACKUP_KEY = 'idle-apiary.save.backup'

describe('farm save and restore', () => {
  it('reads a save made when the quest list was longer: quest and rewards stop at the end of the list', () => {
    const length = BLENDER_QUESTS.length
    const result = decodeFarm(
      encodeFarm(createBlenderProduction(), { ...progress, questIndex: length + 1, rewardsClaimed: length + 1 }),
    )
    expect(result).toMatchObject({ ok: true, data: { progress: { questIndex: length, rewardsClaimed: length } } })
  })

  it('preserves buildings, crew, upgrades, water, active flights, fractional clocks and quests without advancing closed time', () => {
    const s = createBlenderProduction()
    s.game.coins = 1000
    buildBlenderHive(s)
    purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: s.game.hives[1]!.id })
    purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: s.game.hives[0]!.id })
    purchaseBlenderUpgrade(s, { kind: 'bed', bedId: s.game.flowers[0]!.id })
    purchaseBlenderUpgrade(s, { kind: 'water', bedId: s.game.flowers[0]!.id })
    advanceBlenderProduction(s, 12345.67)
    const loaded = restore(s)
    expect(loaded.session).toEqual(s)
    expect(loaded.session.homestead.game).toBe(loaded.session.game)
    expect(loaded.progress).toEqual({ ...progress, rewardsClaimed: progress.questIndex }) // старое сохранение: все награды уже выданы
    advanceBlenderProduction(s, 17654.33)
    advanceBlenderProduction(loaded.session, 17654.33)
    expect(loaded.session).toEqual(s)
    expect(checkInvariants(loaded.session.game)).toEqual([])
  })
  it('restores a built board without charging it again', () => {
    const s = createBlenderProduction()
    const before = s.game.coins
    expect(buildBoard(s.homestead)).toBe(true)
    expect(s.game.coins).toBe(before - SLICE_RULES.boardPrice)
    const paid = restore(s).session
    advanceBlenderProduction(paid, 60_000)
    expect(paid.game.coins).toBe(before - SLICE_RULES.boardPrice)
    expect(buildBoard(paid.homestead)).toBe(false)
  })
  it('restores every delivery phase with reserved honey and no second payment, then permits cancellation and another order', () => {
    const s = createBlenderProduction()
    s.homestead.board = true
    expect(takeOrder(s.homestead, 101)).toBe(true)
    const phases = new Map<string, ReturnType<typeof createBlenderProduction>>()
    for (let i = 0; i < 2000 && s.game.stats.ordersShipped === 0; i++) {
      if (!phases.has(s.homestead.phase)) {
        // Пасечник упаковал заказ у доски и ждёт там — уводим его домой, чтобы фаза «ждёт» была видна.
        if (s.homestead.phase === 'arriving') s.homestead.keeper.point = { ...s.homestead.world.landmarks.home }
        phases.set(s.homestead.phase, restore(s).session)
      }
      // лавки нет: мёд для заказа игрок собирает сам
      if (s.homestead.phase === 'gathering') for (const h of s.game.hives) if (h.honey > 0) harvestHive(s.game, h.id)
      advanceBlenderProduction(s, 50)
    }
    expect([...phases.keys()]).toEqual(
      expect.arrayContaining(['gathering', 'packing', 'arriving', 'waiting', 'handover']),
    )
    expect(s.game.stats.ordersShipped).toBe(1)
    for (const saved of phases.values()) {
      const uninterrupted = structuredClone(saved)
      // до сбора заказа игрок ещё собирает мёд сам — одинаково у обеих копий
      for (const x of [saved, uninterrupted])
        while (x.elapsedMs < s.elapsedMs) {
          if (x.homestead.phase === 'gathering')
            for (const h of x.game.hives) if (h.honey > 0) harvestHive(x.game, h.id)
          advanceBlenderProduction(x, Math.min(50, s.elapsedMs - x.elapsedMs))
        }
      expect(saved).toEqual(uninterrupted)
      expect(saved.game.stats.ordersShipped).toBe(1)
      const reloaded = restore(saved).session,
        coins = reloaded.game.coins
      advanceBlenderProduction(reloaded, 60_000)
      expect(reloaded.game.coins).toBe(coins)
      expect(reloaded.game.stats.ordersShipped).toBe(1)
      expect(reloaded.homestead.receipts).toHaveLength(1)
      expect(checkInvariants(reloaded.game)).toEqual([])
    }
    const cancelled = phases.get('gathering')!
    // Use a fresh accepted order, not a phase that has already been advanced above.
    expect(takeOrder(cancelled.homestead, cancelled.game.orders.offers[0]!.id)).toBe(true)
    expect(declineOrder(cancelled.homestead)).toBe(true)
    expect(restore(cancelled).session.homestead.phase).toBe('idle')
  })
  it('normalizes completed pop-up clocks and preserves the last paid large order', () => {
    expect(savedQuestIndex({ index: 4, phase: 'done', until: 99999 })).toBe(5)
    expect(savedQuestProgress({ index: 4, phase: 'done', until: 99999 }, progress)).toMatchObject({
      questIndex: 5,
      guideHidden: false,
    })
    expect(savedQuestProgress({ index: 4, phase: 'active', until: 0 }, progress)).toMatchObject({
      questIndex: 4,
      guideHidden: true,
    })
    expect(savedQuestIndex({ index: 4, phase: 'gap', until: 99999 })).toBe(5)
    expect(savedQuestIndex({ index: 18, phase: 'finished', until: 0 })).toBe(18)
    const s = createBlenderProduction()
    const raw = encodeFarm(s, { ...progress, questIndex: 18, largestOrder: 9 })
    const result = decodeFarm(raw)
    expect(result.ok && result.data.progress).toMatchObject({ questIndex: 18, largestOrder: 9 })
  })
  it('rejects invalid links, delivery phases, coins, clocks and unknown versions without repairing the source', () => {
    const raw = JSON.parse(encodeFarm(createBlenderProduction(), progress))
    const bad = [
      (x: any) => {
        x.core.state.bees[0].hiveId = 999
      },
      (x: any) => {
        x.homestead.phase = 'handover'
      },
      (x: any) => {
        x.homestead.queue = [{ kind: 'board', label: 'board', point: { x: 0, y: 0 }, cost: 145, work: 2 }]
      },
      (x: any) => {
        x.elapsedMs = 999999
      },
      (x: any) => {
        x.progress.questIndex = 100
      },
      (x: any) => {
        x.core.state.coins = -1
      },
      (x: any) => {
        x.homestead.keeper.path = [null]
      },
    ]
    for (const mutate of bad) {
      const copy = structuredClone(raw)
      mutate(copy)
      expect(decodeFarm(JSON.stringify(copy)).ok).toBe(false)
    }
    expect(decodeFarm(JSON.stringify({ ...raw, version: FARM_SAVE_VERSION + 1 }))).toMatchObject({
      ok: false,
      future: true,
    })
    expect(decodeFarm('[]').ok).toBe(false)
    expect(decodeFarm('{').ok).toBe(false)
  })
})

describe('snapshot storage protection', () => {
  const valid = () => encodeFarm(createBlenderProduction(), progress)
  it('rotates a valid backup, restores it after corruption and never touches legacy keys', () => {
    const memory = store()
    memory.setItem(SAVE_KEY, 'legacy-main')
    memory.setItem(BACKUP_KEY, 'legacy-backup')
    const p = createSnapshotPersistence(keys, { decode: decodeFarm }, memory)
    expect(p.persist(valid())).toBe(true)
    expect(p.persist(valid())).toBe(true)
    const backup = memory.getItem(keys.backup)
    memory.setItem(keys.main, '{broken')
    const recovered = createSnapshotPersistence(keys, { decode: decodeFarm }, memory)
    expect(recovered.loaded?.source).toBe('backup')
    expect(recovered.persist(valid())).toBe(true)
    expect(memory.getItem(keys.backup)).toBe(backup)
    expect(memory.getItem(SAVE_KEY)).toBe('legacy-main')
    expect(memory.getItem(BACKUP_KEY)).toBe('legacy-backup')
  })
  it('protects both unreadable data and future versions instead of silently overwriting them', () => {
    for (const raw of ['{corrupt', JSON.stringify({ version: 2 })]) {
      const memory = store()
      memory.setItem(keys.main, raw)
      const p = createSnapshotPersistence(keys, { decode: decodeFarm }, memory)
      expect(p.status).toBe('blocked')
      expect(p.persist(valid())).toBe(false)
      expect(memory.getItem(keys.main)).toBe(raw)
    }
  })
  it('stops a stale tab from overwriting progress saved by another tab', () => {
    const memory = store(),
      a = createSnapshotPersistence(keys, { decode: decodeFarm }, memory),
      b = createSnapshotPersistence(keys, { decode: decodeFarm }, memory)
    expect(a.persist(valid())).toBe(true)
    expect(b.persist(valid())).toBe(false)
    expect(b.status).toBe('conflict')
  })
  it('reports unavailable storage and full-disk errors while retaining the last valid snapshot', () => {
    const memory = store(),
      p = createSnapshotPersistence(keys, { decode: decodeFarm }, { ...memory, volatile: true })
    expect(p.persist(valid())).toBe(true)
    expect(p.status).toBe('memory')
    const fail = createSnapshotPersistence(
      keys,
      { decode: decodeFarm },
      {
        ...memory,
        setItem: () => {
          throw Error('quota')
        },
      },
    )
    expect(fail.persist(valid())).toBe(false)
    expect(fail.status).toBe('error')
    expect(memory.getItem(keys.main)).toBe(valid())
  })
  it('still restores a readable save when storage quota prevents every write', () => {
    const memory = store()
    memory.setItem(keys.main, valid())
    const full = {
      ...memory,
      setItem: () => {
        throw Error('quota')
      },
    }
    vi.stubGlobal('localStorage', full)
    try {
      const p = createSnapshotPersistence(keys, { decode: decodeFarm }, safeStorage())
      expect(p.loaded?.source).toBe('main')
      expect(p.persist(valid())).toBe(false)
      expect(p.status).toBe('error')
      expect(memory.getItem(keys.main)).toBe(valid())
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('снимок на любом кадре', () => {
  it('принимается при любой фазе шага ядра: производство отстаёт от часов сессии меньше чем на шаг ядра плюс шаг очереди', () => {
    const session = createBlenderProduction(),
      progress: FarmProgress = { questIndex: 0, largestOrder: 0, guideHidden: false, playing: true }
    const refused = new Set<string>()
    for (let i = 0; i < 4000; i++) {
      advanceBlenderProduction(session, 16.7 + (i % 7))
      const result = decodeFarm(encodeFarm(session, progress))
      if (!result.ok) refused.add(result.reason)
    }
    expect([...refused]).toEqual([])
  })
})

describe('награды за задания', () => {
  it('число забранных наград сохраняется и не может превышать число засчитанных заданий', () => {
    const session = createBlenderProduction()
    const saved = decodeFarm(
      encodeFarm(session, { questIndex: 4, largestOrder: 0, guideHidden: false, playing: true, rewardsClaimed: 1 }),
    )
    expect(saved.ok && saved.data.progress.rewardsClaimed).toBe(1)
    expect(
      decodeFarm(
        encodeFarm(session, { questIndex: 4, largestOrder: 0, guideHidden: false, playing: true, rewardsClaimed: 5 }),
      ),
    ).toMatchObject({ ok: false, reason: 'bad quest progress' })
  })
})

describe('пустая поляна и старые сохранения', () => {
  it('начало игры без построек сохраняется и восстанавливается; первый улей и цветник строит игрок', () => {
    const fresh = createBlenderProduction(true)
    expect([fresh.game.hives.length, fresh.game.bees.length, fresh.game.flowers.length]).toEqual([0, 0, 0])
    const progress: FarmProgress = {
      questIndex: 0,
      largestOrder: 0,
      guideHidden: false,
      playing: true,
      rewardsClaimed: 0,
    }
    expect(decodeFarm(encodeFarm(fresh, progress)).ok).toBe(true)
    expect(buildBlenderHive(fresh).ok).toBe(true)
    expect(decodeFarm(encodeFarm(fresh, progress)).ok).toBe(true)
  })
  it('сохранение прежнего формата: задания сдвигаются на два новых первых, награды за них считаются выданными', () => {
    const settled = createBlenderProduction()
    const old = JSON.parse(
      encodeFarm(settled, { questIndex: 4, largestOrder: 0, guideHidden: false, playing: true, rewardsClaimed: 3 }),
    )
    old.version = 1
    const loaded = decodeFarm(JSON.stringify(old))
    expect(loaded.ok && loaded.data.progress).toMatchObject({ questIndex: 6, rewardsClaimed: 5 })
  })
  it('v6 → v7: игрок из фестиваля или долины начинает новую главу «Восковая мастерская»', () => {
    const old = JSON.parse(
      encodeFarm(createBlenderProduction(), {
        questIndex: chapterStart(4) + 3,
        largestOrder: 0,
        guideHidden: false,
        playing: true,
        rewardsClaimed: chapterStart(4) + 2,
      }),
    )
    old.version = 6
    const loaded = decodeFarm(JSON.stringify(old))
    expect(loaded.ok && loaded.data.progress).toMatchObject({
      questIndex: chapterStart(4),
      rewardsClaimed: chapterStart(4),
    })
  })
  it('v7 → v8: уровень доски выводится из уже открытого, очередь заказов пуста', () => {
    const encode = (s: ReturnType<typeof createBlenderProduction>) => {
      const old = JSON.parse(encodeFarm(s, progress))
      old.version = 7
      delete old.homestead.boardLevel
      delete old.homestead.queued
      const loaded = decodeFarm(JSON.stringify(old))
      if (!loaded.ok) throw new Error(loaded.reason)
      return loaded.data.session.homestead
    }
    const plain = createBlenderProduction()
    plain.homestead.board = true
    expect(encode(plain)).toMatchObject({ boardLevel: 1, queued: [] })
    const mixed = createBlenderProduction()
    mixed.game.orders.offers[0]!.wants = { lavender: 3 }
    expect(encode(mixed).boardLevel).toBe(2)
  })
})

describe('уровни доски и очередь заказов', () => {
  const queuedSession = () => {
    const s = createBlenderProduction()
    s.game.coins = 1000
    expect(buildBoard(s.homestead)).toBe(true)
    for (let i = 0; i < 3; i++) expect(upgradeBoard(s.homestead)).toBe(true)
    const [first, second] = s.game.orders.offers
    expect(takeOrder(s.homestead, first!.id)).toBe(true)
    expect(takeOrder(s.homestead, second!.id)).toBe(true)
    expect(s.homestead.queued).toHaveLength(1)
    return s
  }
  it('уровень и очередь переживают сохранение без повторной оплаты', () => {
    const s = queuedSession()
    const loaded = restore(s).session
    expect(loaded).toEqual(s)
    expect(loaded.homestead.boardLevel).toBe(4)
  })
  it('отклоняет недопустимый уровень и очередь без права на неё', () => {
    const raw = JSON.parse(encodeFarm(queuedSession(), progress))
    const broken = (edit: (h: any) => void) => {
      const copy = structuredClone(raw)
      edit(copy.homestead)
      return decodeFarm(JSON.stringify(copy))
    }
    expect(broken((h) => (h.boardLevel = 0)).ok).toBe(false)
    expect(broken((h) => (h.boardLevel = 9)).ok).toBe(false)
    expect(broken((h) => (h.boardLevel = 3))).toMatchObject({ ok: false, reason: 'bad order queue' })
    expect(broken((h) => h.queued.push(h.queued[0]))).toMatchObject({ ok: false, reason: 'bad order queue' })
    expect(broken((h) => h.queued.push({ ...h.queued[0], id: 9001 }, { ...h.queued[0], id: 9002 }))).toMatchObject({
      ok: false,
      reason: 'bad order queue',
    })
  })
})
