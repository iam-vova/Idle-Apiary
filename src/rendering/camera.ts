import type { Application, Container } from 'pixi.js'
import { CONFIG } from '../game/config'
import type { GameState } from '../game/model'

// Камера: зум колёсиком и перетаскивание. Базовый кадр — открытая земля с узкой полосой закрытой
// вокруг; zoom — множитель к нему, pan — сдвиг в пикселях мира. Сохраняется между сессиями (per-viewer).

const KEY = 'idle-apiary.camera'
const MARGIN_CELLS = 1.5
const ZOOM_MIN = 0.75 // дальше — пасека крошечная
const ZOOM_MAX = 1.8 // ближе — объекты занимают весь экран

export interface CameraView { zoom: number; panX: number; panY: number }

function load(): CameraView {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v && [v.zoom, v.panX, v.panY].every(Number.isFinite)) return { ...v, zoom: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.zoom)) }
  } catch {
    // хранилище недоступно — камера по умолчанию
  }
  return { zoom: 1, panX: 0, panY: 0 }
}

export function createCamera(app: Application, camera: Container, cell: number) {
  const view = load()
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let bounds = { minX: 0, minY: 0, w: 1, h: 1 } // открытая земля + поля, px мира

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

  const baseScale = () => Math.min(app.screen.width / bounds.w, app.screen.height / bounds.h)
  /** Пиксель-арт без «рваных» пикселей: 1 px мира = целое число пикселей экрана (с учётом retina). */
  const snap = (s: number) => {
    const dpr = app.renderer.resolution
    return Math.max(1, Math.round(s * dpr)) / dpr
  }

  /** Центр кадра не уходит дальше открытой земли с полями — пасеку нельзя «потерять». */
  function clampPan() {
    view.panX = Math.max(-bounds.w / 2, Math.min(bounds.w / 2, view.panX))
    view.panY = Math.max(-bounds.h / 2, Math.min(bounds.h / 2, view.panY))
  }

  function apply(state: GameState) {
    const size = CONFIG.plotSize * cell
    const margin = MARGIN_CELLS * cell
    const open = state.plots.filter((p) => p.unlocked)
    const xs = open.map((p) => p.x)
    const ys = open.map((p) => p.y)
    const minX = Math.min(...xs) * size - margin
    const minY = Math.min(...ys) * size - margin
    bounds = { minX, minY, w: (Math.max(...xs) + 1) * size + margin - minX, h: (Math.max(...ys) + 1) * size + margin - minY }

    const scale = snap(baseScale() * view.zoom)
    const cx = bounds.minX + bounds.w / 2 + view.panX
    const cy = bounds.minY + bounds.h / 2 + view.panY
    camera.scale.set(scale)
    camera.position.set(Math.round(app.screen.width / 2 - cx * scale), Math.round(app.screen.height / 2 - cy * scale))
  }

  /** Зум к точке под курсором: она остаётся на месте. */
  function zoomAt(factor: number, sx: number, sy: number) {
    const before = camera.scale.x
    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, view.zoom * factor))
    if (next === view.zoom) return
    const worldX = (sx - camera.position.x) / before
    const worldY = (sy - camera.position.y) / before
    view.zoom = next
    const after = snap(baseScale() * next)
    // центр кадра сдвигается так, чтобы world-точка осталась под курсором
    const centerX = worldX - (sx - app.screen.width / 2) / after
    const centerY = worldY - (sy - app.screen.height / 2) / after
    view.panX = centerX - (bounds.minX + bounds.w / 2)
    view.panY = centerY - (bounds.minY + bounds.h / 2)
    clampPan()
    persist()
  }

  /** Перетаскивание: dx, dy — экранные пиксели. */
  function panBy(dx: number, dy: number) {
    view.panX -= dx / camera.scale.x
    view.panY -= dy / camera.scale.y
    clampPan()
    persist()
  }

  return { apply, zoomAt, panBy }
}
