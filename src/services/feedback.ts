import { sfx } from '../audio/sfx'
import { CONFIG } from '../game/model/config'
import type { GameEvent } from '../game/commands/events'
import type { GameState, Point } from '../game/model/state'
import type { Scene } from '../rendering/scene/scene'
import { coinCount } from './fly-coins'
import { logEvent } from './playtest'

// Отклик на события игры: звук, эффекты на поляне, сообщения, монетки в счётчик.
// Одно место для всего «сочного» — команды и тик пишут события, а не зовут звуки и эффекты сами,
// поэтому сбор лавкой и ручной сбор выглядят одинаково, а UI-обработчики остаются короткими.
// Отклик ничего не меняет в state.

export interface FeedbackDeps {
  scene: Scene
  say: (text: string, error?: boolean) => void
  /** Монетки летят в счётчик из точки страницы. */
  flyCoins: (x: number, y: number, count: number) => void
  /** Точка страницы: клетка мира или карточка интерфейса, откуда «вылетает» награда. */
  pageOf: (from: Point | 'mission' | 'orders') => Point | null
}

export function createFeedback(deps: FeedbackDeps) {
  const { scene, say } = deps
  const fly = (from: Point | 'mission' | 'orders', count: number) => {
    const p = deps.pageOf(from)
    if (p) deps.flyCoins(p.x, p.y, count)
  }

  function handle(state: GameState, e: GameEvent, now: number) {
    switch (e.type) {
      case 'honey': {
        const hive = state.hives.find((h) => h.id === e.hiveId)
        if (!hive) return
        const top = { x: hive.x + 1, y: hive.y }
        if (e.by === 'shop') { // лавка собирает часто — тихо, только цифра
          if (e.coins) scene.popup(`+${e.coins}`, top, now, 'coin')
          if (e.toOrder) scene.popup(`+${e.toOrder} в заказ`, { x: top.x, y: top.y - 0.6 }, now, 'comb')
          return
        }
        scene.honeyJar({ x: hive.x + 1.5, y: hive.y + 0.9 }, now)
        if (e.toOrder) {
          scene.popup(`+${e.toOrder} в заказ`, e.coins ? { x: top.x, y: top.y - 0.7 } : top, now, 'comb')
          if (!e.coins) sfx.build()
        }
        if (e.coins) {
          sfx.coins(e.coins)
          scene.popup(`+${e.coins}`, top, now, 'coin')
          scene.burst('coins', { x: hive.x + 1, y: hive.y + 0.6 }, now)
          fly({ x: hive.x + 1, y: hive.y + 0.8 }, coinCount(e.coins, 6))
        }
        return
      }
      case 'watered': {
        const flower = state.flowers.find((f) => f.id === e.flowerId)
        if (!flower) return
        sfx.splash()
        scene.popup(`сбор ×2 · ${CONFIG.waterDuration} с`, { x: flower.x + 1, y: flower.y }, now, 'drop')
        scene.burst('water', { x: flower.x + 1, y: flower.y + 1.2 }, now)
        scene.waterCan({ x: flower.x + 0.5, y: flower.y + 0.4 }, now)
        return
      }
      case 'built': return // постройка звучит, когда падает на место, — это видит сцена
      case 'bee': return sfx.bee()
      case 'upgraded': return sfx.build()
      case 'bedUpgraded': {
        const flower = state.flowers.find((f) => f.id === e.flowerId)
        sfx.splash()
        if (flower) scene.burst('sparkle', { x: flower.x + 1, y: flower.y + 1 }, now)
        return
      }
      case 'plot': {
        sfx.expand()
        say('Новая поляна открыта!', false)
        scene.fitAll() // камера плавно отдаляется — новая поляна в кадре
        return
      }
      case 'mission':
        sfx.coins(e.reward)
        say(`Задание выполнено! +${e.reward} монет`, false)
        return fly('mission', coinCount(e.reward, 15, 3))
      case 'variety':
        return say(`Пчёлы улья летят на: ${CONFIG.varieties[e.variety].name.toLowerCase()}`, false)
      case 'orderAccepted':
        return say('Заказ принят: собранный мёд пойдёт в него', false)
      case 'orderReady':
        sfx.build()
        return say('Заказ собран — можно отправлять!', false)
      case 'orderShipped':
        sfx.coins(e.reward)
        say(`Заказ отправлен! +${e.reward} монет`, false)
        return fly('orders', coinCount(e.reward, 20, 3))
      case 'orderCancelled':
        return say('Заказ отменён, собранное продано', false)
    }
  }

  /** Журнал плейтеста (dev): покупки в тех же подписях, что таблица бота. */
  function log(state: GameState, e: GameEvent) {
    const what = e.type === 'bee' ? 'bee' : e.type === 'built' ? e.kind : e.type === 'upgraded' ? 'upgrade' : e.type === 'plot' ? `plot ${e.plotId}` : null
    if (what) logEvent(state, what)
  }

  return {
    /** Показать события, накопленные с прошлого кадра. */
    play(state: GameState, events: GameEvent[], now: number) {
      for (const e of events) {
        handle(state, e, now)
        if (import.meta.env.DEV) log(state, e)
      }
    },
  }
}
