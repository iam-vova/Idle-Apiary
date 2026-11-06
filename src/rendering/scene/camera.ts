import type { Application, Container } from 'pixi.js'
import { CONFIG } from '../../game/model/config'
import type { GameState } from '../../game/model/state'

// Камера ленты полян. Базовый кадр — одна поляна с полями; zoom — множитель к нему.
// Центр кадра (cx, cy) — в пикселях мира, листается по открытым полянам и следующей закрытой.
// Вид сохраняется между сессиями (per-viewer).

const KEY = 'idle-apiary.camera.v2'
const MARGIN_CELLS = 1
const ZOOM_MIN = 0.7
const ZOOM_MAX = 1.8

export interface CameraView { zoom: number; cx: number; cy: number }

function load(cell: number): CameraView {
  const home = { zoom: 1, cx: (CONFIG.gladeWidth / 2) * cell, cy: (CONFIG.gladeHeight / 2) * cell }
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v && [v.zoom, v.cx, v.cy].every(Number.isFinite)) return { ...v, zoom: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.zoom)) }
  } catch {
    // хранилище недоступно — камера по умолчанию
  }
  return home
}

export function createCamera(app: Application, camera: Container, cell: number) {
  const view = load(cell)
  const glade = { w: CONFIG.gladeWidth * cell, h: CONFIG.gladeHeight * cell }
  let target: number | null = null // плавный перелёт к поляне по стрелкам
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let reachable = 1 // сколько полян можно листать: открытые и следующая

  const persist = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(view))
      } catch {
        // необязательно
      }
    }, 300)
  }

  const margin = MARGIN_CELLS * cell
  const baseScale = () => Math.min(app.screen.width / (glade.w + 2 * margin), app.screen.height / (glade.h + 2 * margin))
  /** Пиксель-арт без «рваных» пикселей: 1 px мира = целое число пикселей экрана (с учётом retina). */
  const snap = (s: number) => {
    const dpr = app.renderer.resolution
    return Math.max(1, Math.round(s * dpr)) / dpr
  }
  const scale = () => snap(baseScale() * view.zoom)

  /** Центр кадра не уходит за доступные поляны: по x — от первой до последней доступной, по y — в пределах поляны. */
  function clamp() {
    const s = scale()
    const halfW = app.screen.width / s / 2, halfH = app.screen.height / s / 2
    const minX = Math.min(glade.w / 2, halfW - margin)
    const maxX = Math.max(minX, reachable * glade.w + margin - halfW, (reachable - 0.5) * glade.w)
    view.cx = Math.max(minX, Math.min(maxX, view.cx))
    const minY = Math.min(glade.h / 2, halfH - margin), maxY = Math.max(glade.h / 2, glade.h + margin - halfH)
    view.cy = Math.max(minY, Math.min(maxY, view.cy))
  }

  function apply(state: GameState) {
    reachable = Math.min(state.plots.length, state.plots.filter((p) => p.unlocked).length + 1)
    if (target !== null) {
      view.cx += (target - view.cx) * 0.18
      if (Math.abs(target - view.cx) < 0.5) {
        view.cx = target
        target = null
        persist()
      }
    }
    clamp()
    const s = scale()
    camera.scale.set(s)
    camera.position.set(Math.round(app.screen.width / 2 - view.cx * s), Math.round(app.screen.height / 2 - view.cy * s))
  }

  /** Зум к точке под курсором: она остаётся на месте. */
  function zoomAt(factor: number, sx: number, sy: number) {
    const before = camera.scale.x
    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, view.zoom * factor))
    if (next === view.zoom) return
    const worldX = (sx - camera.position.x) / before
    const worldY = (sy - camera.position.y) / before
    view.zoom = next
    const after = scale()
    view.cx = worldX - (sx - app.screen.width / 2) / after
    view.cy = worldY - (sy - app.screen.height / 2) / after
    target = null
    clamp()
    persist()
  }

  /** Перетаскивание: dx, dy — экранные пиксели. */
  function panBy(dx: number, dy: number) {
    view.cx -= dx / camera.scale.x
    view.cy -= dy / camera.scale.y
    target = null
    clamp()
    persist()
  }

  /** Номер поляны в центре кадра. */
  const current = () => Math.max(0, Math.min(reachable - 1, Math.floor(view.cx / glade.w)))

  /** Плавно перелететь к поляне: стрелки ‹ ›, покупка новой поляны. */
  function focus(index: number) {
    target = (Math.max(0, Math.min(reachable - 1, index)) + 0.5) * glade.w
  }

  return { apply, zoomAt, panBy, focus, current, reachable: () => reachable }
}
