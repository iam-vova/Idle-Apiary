import type { Application, Container } from 'pixi.js'
import { CONFIG } from '../../game/model/config'
import type { GameState } from '../../game/model/state'

// Камера одной пасеки. По умолчанию (обзор) вписывает в кадр все открытые поляны: пока пасека маленькая —
// крупно, с каждой новой поляной отдаляется. Колесо и перетаскивание переводят в ручной режим;
// fitAll() возвращает обзор. Масштаб всегда такой, что 1 px арта = целое число пикселей экрана (на retina — шаг 0.5),
// поэтому вписывание округляет вниз: всё открытое гарантированно в кадре.

const MARGIN_CELLS = 1 // поля вокруг открытого в обзоре
const CROP = 0.06 // сколько края открытого можно срезать, чтобы не терять ступень масштаба
const EDGE_CELLS = 4 // дальше края карты камера не уходит — там лес, за ним дикая трава
const ZOOM_MAX = 4 // ручной зум: крупнее этого нет смысла

export function createCamera(app: Application, camera: Container, cell: number) {
  const world = { w: CONFIG.world.w * cell, h: CONFIG.world.h * cell }
  const edge = EDGE_CELLS * cell
  const view = { scale: 0, cx: world.w / 2, cy: world.h / 2 }
  let target = { ...view }
  let auto = true
  let overviewScale = 1
  let wanted = 1 // непрерывный зум под колесом; на экран идёт округлённый

  const dpr = () => app.renderer.resolution
  const snapDown = (s: number) => Math.max(1, Math.floor(s * dpr())) / dpr()
  const snap = (s: number) => Math.max(1, Math.round(s * dpr())) / dpr()

  /** Обзор: прямоугольник открытых полян с полями, вписанный в экран. */
  function fit(state: GameState) {
    const open = CONFIG.glades.filter((_, i) => state.plots[i]?.unlocked)
    const x0 = Math.min(...open.map((g) => g.x)), x1 = Math.max(...open.map((g) => g.x + g.w))
    const y0 = Math.min(...open.map((g) => g.y)), y1 = Math.max(...open.map((g) => g.y + g.h))
    const fits = (margin: number) => Math.min(app.screen.width / ((x1 - x0 + 2 * margin) * cell), app.screen.height / ((y1 - y0 + 2 * margin) * cell))
    // поля — если влезают без потери масштаба; иначе впритык, а край полян (опушку) можно чуть срезать:
    // ступенька масштаба большая (×2 → ×1), и терять её ради пары пикселей поля обидно
    const fitted = fits(MARGIN_CELLS)
    const scale = fitted < 1 / dpr() ? fitted : Math.max(snapDown(fitted), snapDown(fits(0) * (1 + CROP)))
    return { scale, cx: ((x0 + x1) / 2) * cell, cy: ((y0 + y1) / 2) * cell }
  }

  /** Центр не уводит кадр дальше леса вокруг карты; если карта с лесом меньше кадра — она по центру. */
  function clamp(v: { scale: number; cx: number; cy: number }) {
    const halfW = app.screen.width / v.scale / 2, halfH = app.screen.height / v.scale / 2
    const axis = (c: number, size: number, half: number) =>
      half * 2 >= size + 2 * edge ? size / 2 : Math.max(half - edge, Math.min(size + edge - half, c))
    v.cx = axis(v.cx, world.w, halfW)
    v.cy = axis(v.cy, world.h, halfH)
  }

  function apply(state: GameState) {
    const fitted = fit(state)
    overviewScale = fitted.scale
    if (auto) target = fitted
    else target.scale = Math.max(target.scale, overviewScale)
    if (view.scale === 0) Object.assign(view, target) // первый кадр — сразу на место
    view.scale = target.scale // масштаб меняется ступенькой: промежуточные дали бы «рваные» пиксели
    view.cx += (target.cx - view.cx) * 0.2
    view.cy += (target.cy - view.cy) * 0.2
    if (Math.abs(target.cx - view.cx) < 0.5) view.cx = target.cx
    if (Math.abs(target.cy - view.cy) < 0.5) view.cy = target.cy
    if (!auto) clamp(view)
    camera.scale.set(view.scale)
    camera.position.set(Math.round(app.screen.width / 2 - view.cx * view.scale), Math.round(app.screen.height / 2 - view.cy * view.scale))
  }

  /** Ручной режим с текущего вида. */
  function manual() {
    if (auto) wanted = view.scale
    auto = false
    target = { ...view }
  }

  /** Зум к точке под курсором: она остаётся на месте. Отдалиться можно до 1 px арта = 1 px экрана. */
  function zoomAt(factor: number, sx: number, sy: number) {
    manual()
    wanted = Math.max(overviewScale, Math.min(Math.max(ZOOM_MAX, overviewScale), wanted * factor))
    const next = Math.max(overviewScale, snap(wanted))
    if (next === view.scale) return
    const worldX = (sx - camera.position.x) / view.scale
    const worldY = (sy - camera.position.y) / view.scale
    view.scale = next
    view.cx = worldX - (sx - app.screen.width / 2) / next
    view.cy = worldY - (sy - app.screen.height / 2) / next
    clamp(view)
    target = { ...view }
  }

  /** Перетаскивание: dx, dy — экранные пиксели. */
  function panBy(dx: number, dy: number) {
    manual()
    view.cx -= dx / view.scale
    view.cy -= dy / view.scale
    clamp(view)
    target = { ...view }
  }

  /** Обзор всей пасеки: после покупки поляны и по кнопке. */
  function fitAll() {
    auto = true
  }

  return { apply, zoomAt, panBy, fitAll, isAuto: () => auto }
}
