import type { Legend } from '../game/model/glade'

const turn = Math.PI * 2
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const colours = {
  queen: ['#ffbd15', '#fff1a0', '#ff8b19', '#ff5267', '#8ed734', '#3ad7bf', '#ffdd3e'],
  luna: ['#ffc320', '#ffeb8d', '#b581ff', '#ff71bb', '#54e0fd', '#8560ed', '#ffd344'],
}

// Случайны только траектории. Результат призыва уже записан до запуска эффекта.
function foil(count: number, kind: Legend, hit: boolean) {
  const palette = colours[kind]
  return Array.from({ length: count }, (_, i) => {
    const wave = i % 5
    const rain = wave === 2 || wave === 3
    const encore = hit && wave === 4
    const r = Math.random
    return {
      rain,
      encore,
      side: i % 2 ? 1 : -1,
      delay: encore ? 2.06 + r() * 0.18 : rain ? 0.76 + r() * 1.22 : 0.62 + r() * 0.2,
      distance: 0.25 + r() * 0.97,
      height: 0.16 + r() * 1.16,
      arc: 0.44 + r() * 0.5,
      left: r(),
      size: 5 + r() * 7,
      phase: r() * turn,
      spin: 4 + r() * 10,
      ribbon: i % 11 === 0,
      colour: palette[i % palette.length]!,
    }
  })
}

function flare(g: CanvasRenderingContext2D, x: number, y: number, radius: number, angle: number) {
  if (radius < 0.5) return
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(radius * 0.74, radius)
  g.beginPath()
  g.moveTo(0, -1)
  g.quadraticCurveTo(0.07, -0.07, 1, 0)
  g.quadraticCurveTo(0.07, 0.07, 0, 1)
  g.quadraticCurveTo(-0.07, 0.07, -1, 0)
  g.quadraticCurveTo(-0.07, -0.07, 0, -1)
  g.fillStyle = '#fffce3'
  g.strokeStyle = '#ffc12c'
  g.lineWidth = 0.115
  g.stroke()
  g.fill()
  g.restore()
}

function pollen(g: CanvasRenderingContext2D, t: number, rect: DOMRect) {
  const h = rect.height,
    w = rect.width
  g.save()
  g.translate(rect.left + w / 2, rect.top + h * 0.64)
  g.beginPath()
  g.rect(-w / 2, -h * 0.64, w, h - 0.01 * h)
  g.clip()
  // Пыльца собирается в центре цветка. Свет расходится в момент взлёта.
  if (t < 0.91) {
    const u = clamp(t / 0.66)
    for (let i = 0; i < 32; i++) {
      const a = i * 2.4 + u * 1.18
      const d = h * (0.22 + (i % 9) * 0.078) * (1 - u * u)
      g.globalAlpha = clamp(u * 5) * clamp((1 - u) * 4)
      flare(g, d * Math.cos(a), d * Math.sin(a) * 0.74, h * (0.01 + (i % 5) * 0.004), a)
    }
    g.globalAlpha = 1
    flare(g, 0, 0, h * (0.04 + u * 0.19) * clamp((0.91 - t) * 4.3), u * 0.65)
  }
  const ring = clamp((t - 0.59) / 0.66)
  if (ring > 0 && ring < 1) {
    const r = h * (0.045 + 0.97 * (1 - (1 - ring) ** 2))
    g.globalAlpha = (1 - ring) ** 2
    g.strokeStyle = '#fff4ae'
    g.lineWidth = (1 - ring) * 6
    g.beginPath()
    g.arc(0, 0, r, 0, turn)
    g.stroke()
    for (let i = 0; i < 26; i++) {
      const a = (i * turn) / 26
      flare(g, Math.cos(a) * r, Math.sin(a) * r, h * (i % 3 === 0 ? 0.056 : 0.02), a)
    }
  }
  for (let i = 0; i < 22; i++) {
    const u = (t - 0.72 - i * 0.114) / 0.85
    if (u <= 0 || u >= 1) continue
    const x = (i % 2 ? 1 : -1) * (0.27 * h + (((i * 13) % 23) / 23) * (0.465 * w - 0.27 * h))
    const y = h * (0.27 - ((i * 7) % 19) * 0.038 - u * 0.21)
    g.globalAlpha = Math.sin(Math.PI * u)
    flare(g, x, y, h * (0.021 + (i % 4) * 0.013) * Math.sin(Math.PI * u), u * 0.51 - 0.3)
  }
  g.restore()
}

/** Холст закреплён на экране. Координаты цветка следуют за окном и при повороте телефона. */
export function celebrateGlade(canvas: HTMLCanvasElement, scene: HTMLElement, kind: Legend, hit: boolean) {
  const g = canvas.getContext('2d')
  if (!g) return () => {}
  const pieces = foil(canvas.clientWidth < 600 ? 165 : 305, kind, hit)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const start = performance.now()
  let frame = 0
  function clear() {
    cancelAnimationFrame(frame)
    canvas.width = canvas.height = 1
  }
  const draw = (now: number) => {
    const t = Math.max(0, (now - start) * 0.001)
    if (t >= 4.95 || reduced.matches) {
      clear()
      return
    }
    frame = requestAnimationFrame(draw)
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const px = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2200000 / (w * h)))
    if (canvas.width !== Math.round(w * px) || canvas.height !== Math.round(h * px)) {
      canvas.width = Math.round(w * px)
      canvas.height = Math.round(h * px)
    }
    const meadow = scene.getBoundingClientRect()
    const card = scene.parentElement!.getBoundingClientRect()
    const cx = meadow.left + meadow.width * 0.5,
      cy = meadow.top + meadow.height * 0.64
    const spread = Math.min(w * 0.55, 940)
    const factor = Math.min(1.16, Math.max(0.68, meadow.height / 275))
    g.setTransform(px, 0, 0, px, 0, 0)
    g.clearRect(0, 0, w, h)
    if (t < 4.1) pollen(g, t, meadow)
    for (const p of pieces) {
      const age = t - p.delay
      if (age < 0) continue
      const arc = age / p.arc
      const phase = p.phase + age * p.spin
      const sway = Math.sin(p.phase + age * 4.6)
      // Два веера из цветка, затем дождь сверху. За точное попадание салют с краёв окна.
      const baseX = p.encore ? cx + p.side * meadow.width * 0.42 : cx
      const baseY = p.encore ? meadow.bottom : cy
      const reach = spread * p.distance * (1 - Math.exp(-age * 2.8))
      const x = (p.rain ? p.left * w : baseX + reach * p.side * (p.encore ? -0.64 : 1)) + sway * 20
      const height = Math.max(meadow.height * 0.72, baseY * 0.83) * p.height
      const y = p.rain
        ? -20 + h * (age * 0.22 + age * age * 0.115) * (0.7 + p.height * 0.44)
        : baseY - height * (1 - (Math.min(1, arc) - 1) ** 2) + Math.max(0, arc - 1) ** 1.42 * (0.2 * h + 0.25 * height)
      if (x < -22 || x > w + 22 || y < -30 || y > h + 30) continue
      let alpha = clamp((4.95 - t) * 1.6) * clamp(age * 8)
      // Сохраняем читаемость имени, кнопок и звёзд на любом размере экрана.
      if (x >= card.left && x <= card.right && y >= card.top && y <= card.bottom) {
        if (y < meadow.top || y > meadow.bottom || x < meadow.left || x > meadow.right) continue
        else {
          const face = Math.hypot((x - cx) / meadow.height, (y - meadow.top) / meadow.height - 0.425)
          alpha *= clamp((face - 0.276) * 12) * clamp(((meadow.bottom - y) / meadow.height) * 10)
          if (y > meadow.bottom - 42 && Math.abs(x - cx) < 100) alpha *= 0.06
        }
      }
      if (alpha < 0.01) continue
      const size = p.size * factor
      const flip = Math.cos(phase)
      g.save()
      g.translate(x, y)
      g.rotate(p.phase + age * (p.spin * 0.49 - 3.8) + sway)
      g.scale(0.21 + 0.79 * Math.abs(flip), 1)
      g.globalAlpha = alpha
      g.fillStyle = p.colour
      if (p.ribbon) {
        g.strokeStyle = p.colour
        g.lineWidth = size * 0.4
        g.beginPath()
        g.moveTo(0, -size * 1.45)
        g.bezierCurveTo(-size, -size * 0.45, size, size * 0.25, 0, size * 1.45)
        g.stroke()
      } else {
        const l = size * 1.38
        g.fillRect(-size * 0.41, -l * 0.5, size * 0.82, l)
        g.fillStyle = flip > 0 ? '#fffadf' : '#853318'
        g.globalAlpha = alpha * (flip > 0 ? 0.47 : 0.22)
        g.fillRect(-size * 0.41, -l * 0.5, size * 0.82, flip > 0 ? l * 0.34 : l)
      }
      g.restore()
    }
  }
  frame = requestAnimationFrame(draw)
  return clear
}
