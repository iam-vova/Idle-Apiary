import type { Application } from 'pixi.js'
import type { Point } from '../game/model/state'
import type { Scene } from '../rendering/scene/scene'

// Ввод на карте: курсор, клик, перетаскивание и колесо. Переводит события Pixi в «клетку под курсором»
// и «клик по карте»; что делать с кликом — решает App.
// Камера: колесо — зум к курсору; перетаскивание левой (если canDrag) или средней кнопкой — сдвиг.
// Клик засчитывается, только если мышь почти не двигалась, — иначе это было перетаскивание.

export interface MapInputHandlers {
  /** Курсор над картой: клетки мира (дробные) и px канваса; null — курсор ушёл с карты. */
  move: (cell: Point | null, px: Point | null) => void
  click: () => void
  /** ПКМ — отмена режима. */
  cancel: () => void
  canDrag: () => boolean
}

export function bindMapInput(pixi: Application, scene: Scene, on: MapInputHandlers): () => void {
  pixi.stage.eventMode = 'static'
  pixi.stage.hitArea = pixi.screen
  let drag: { x: number; y: number; moved: boolean } | null = null

  pixi.stage.on('pointerdown', (e) => {
    if (e.button === 1 || (e.button === 0 && on.canDrag())) drag = { x: e.global.x, y: e.global.y, moved: false }
  })
  pixi.stage.on('pointermove', (e) => {
    on.move(scene.screenToCell(e.global.x, e.global.y), { x: e.global.x, y: e.global.y })
    if (!drag) return
    const dx = e.global.x - drag.x
    const dy = e.global.y - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 6) return
    drag.moved = true
    scene.panBy(dx, dy)
    drag.x = e.global.x
    drag.y = e.global.y
  })
  pixi.stage.on('pointerup', () => setTimeout(() => (drag = null)))
  pixi.stage.on('pointerupoutside', () => (drag = null))
  pixi.stage.on('pointertap', (e) => e.button === 0 && !drag?.moved && on.click())

  const canvas = pixi.canvas
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    const rect = canvas.getBoundingClientRect()
    scene.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
  }
  const leave = () => on.move(null, null)
  const menu = (e: MouseEvent) => {
    e.preventDefault()
    on.cancel()
  }
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('contextmenu', menu)
  return () => {
    canvas.removeEventListener('wheel', wheel)
    canvas.removeEventListener('pointerleave', leave)
    canvas.removeEventListener('contextmenu', menu)
    pixi.stage.removeAllListeners()
  }
}
