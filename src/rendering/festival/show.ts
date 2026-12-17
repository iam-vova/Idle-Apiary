/**
 * Сцена праздника «Медовый фестиваль» — видео: площадка с лесом из Blender, на ней пасечник и гости
 * с движениями 3D-постановки (клип «Фестиваль мёда», 30 с) и её песня. Кадр видео — весь фон; камера
 * постановки (проезды и склейки) — кадрирование этого видео на холсте, поверх — салют и конфетти.
 * Только картинка; звук видео подключает компонент.
 */
import videoUrl from '../../assets/blender/festival-scene/festival.mp4?url'
import planJson from '../../assets/blender/festival-scene/festival_plan.json'

interface Plan {
  /** Размер кадра видео, пиксели. */
  size: [number, number]
  pixels_per_meter: number
  duration: number
  /** Камера постановки: [время, центр x, y, ширина кадра] в пикселях видео; cuts — склейки без перехода. */
  lens: { keys: [number, number, number, number][]; cuts: number[] }
}
const plan = planJson as unknown as Plan

/** Ближе этого кадра камера не подъезжает: дальше видео расплывается. */
const MIN_VIEW_M = 6
/** Салют и конфетти — к финалу песни. */
const FIREWORKS = { from: 21.5, to: 29 }

/** Видео готово к показу (первый кадр есть); null — не открылось. */
export function loadFestivalShow(): Promise<HTMLVideoElement | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.preload = 'auto'
    video.playsInline = true
    video.crossOrigin = 'anonymous'
    const done = (ok: boolean) => {
      video.oncanplay = video.onerror = null
      resolve(ok ? video : null)
    }
    video.oncanplay = () => done(true)
    video.onerror = () => done(false)
    video.src = videoUrl
    video.load()
  })
}

export function createFestivalShow(canvas: HTMLCanvasElement, video: HTMLVideoElement, hooks: { end: () => void }) {
  const g = canvas.getContext('2d')!
  const [W, H] = plan.size
  const PPM = plan.pixels_per_meter
  const keys = plan.lens.keys

  function lens(t: number) {
    const f = Math.max(0, Math.min(keys.length - 2, Math.floor(t * 30)))
    const a = keys[f]!,
      b = keys[f + 1]!
    const cut = plan.lens.cuts.some((c) => Math.abs(c - b[0]) < 1e-3)
    const k = cut ? 0 : Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])))
    return a.map((v, i) => v + (b[i]! - v) * k) as [number, number, number, number]
  }
  /** Кадр в пикселях видео: не ближе MIN_VIEW_M, целиком внутри видео, экран заполнен. */
  function view(t: number, cw: number, ch: number) {
    const [, cx, cy, width] = lens(t)
    const scale = Math.max(cw / Math.max(width, MIN_VIEW_M * PPM), cw / W, ch / H)
    const vw = cw / scale,
      vh = ch / scale
    return { vw, vh, ox: Math.max(0, Math.min(W - vw, cx - vw / 2)), oy: Math.max(0, Math.min(H - vh, cy - vh / 2)) }
  }

  // ---------- салют и конфетти (в кадре экрана) ----------
  type Spark = { x: number; y: number; vx: number; vy: number; life: number; age: number; color: string; size: number }
  const sparks: Spark[] = [],
    confetti: Spark[] = [],
    flashes: Spark[] = []
  const COLORS = ['#ffd36b', '#ff9e5e', '#ff7fa6', '#9fe0ff', '#c9a6ff', '#fff3c4', '#9ff08a']
  let nextFirework = FIREWORKS.from
  function burst(cw: number, ch: number) {
    const x = cw * (0.15 + Math.random() * 0.7),
      y = ch * (0.08 + Math.random() * 0.25),
      u = Math.min(cw, ch) / 720
    const color = COLORS[Math.floor(Math.random() * COLORS.length)]!
    const n = 90 + Math.floor(Math.random() * 50)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2,
        v = (150 + Math.random() * 160) * u
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1.4 + Math.random() * 0.8,
        age: 0,
        color: i % 5 ? color : '#fff6dc',
        size: (3 + Math.random() * 2.5) * u,
      })
    }
    flashes.push({ x, y, vx: 0, vy: 0, life: 0.35, age: 0, color, size: 70 * u })
  }
  function particles(t: number, dt: number, cw: number, ch: number) {
    if (t >= nextFirework && t < FIREWORKS.to) {
      burst(cw, ch)
      nextFirework = t + 0.5 + Math.random() * 0.7
    }
    if (t > FIREWORKS.from && t < FIREWORKS.to + 1)
      for (let i = 0; i < 3; i++)
        confetti.push({
          x: Math.random() * cw,
          y: -10,
          vx: (Math.random() - 0.5) * 40,
          vy: 70 + Math.random() * 70,
          life: 7,
          age: 0,
          color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
          size: 5 + Math.random() * 5,
        })
    for (const list of [sparks, confetti, flashes])
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!
        p.age += dt
        if (p.age > p.life || p.y > ch + 20) {
          list.splice(i, 1)
          continue
        }
        if (list === flashes) continue
        if (list === sparks) {
          p.vx *= 1 - 0.9 * dt
          p.vy = p.vy * (1 - 0.9 * dt) + 60 * dt
        } else p.vx += Math.sin((p.age + p.x) * 3) * 20 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }
    g.globalCompositeOperation = 'lighter'
    for (const p of flashes) {
      const k = 1 - p.age / p.life,
        r = p.size * (1.2 - 0.5 * k)
      const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r)
      grad.addColorStop(0, `rgba(255,246,220,${0.9 * k})`)
      grad.addColorStop(1, 'rgba(255,200,120,0)')
      g.fillStyle = grad
      g.fillRect(p.x - r, p.y - r, r * 2, r * 2)
    }
    for (const p of sparks) {
      const k = 1 - p.age / p.life
      g.globalAlpha = Math.max(0, k)
      g.fillStyle = p.color
      g.beginPath()
      g.arc(p.x, p.y, p.size * (0.6 + 0.4 * k), 0, Math.PI * 2)
      g.fill()
    }
    g.globalCompositeOperation = 'source-over'
    for (const p of confetti) {
      g.globalAlpha = Math.min(1, (p.life - p.age) / 1.2)
      g.fillStyle = p.color
      g.save()
      g.translate(p.x, p.y)
      g.rotate(p.age * 4 + p.x)
      g.fillRect(-p.size / 2, -p.size / 4, p.size, (p.size / 2) * Math.abs(Math.cos(p.age * 5)))
      g.restore()
    }
    g.globalAlpha = 1
  }

  // ---------- ход: время — по видео ----------
  let raf = 0,
    last: number | null = null,
    ended = false,
    disposed = false
  const finish = () => {
    if (ended) return
    ended = true
    hooks.end()
  }
  video.onended = finish
  function frame(now: number) {
    if (disposed) return
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000)
    last = now
    const t = Math.min(video.currentTime, plan.duration)
    const cw = canvas.width,
      ch = canvas.height
    const { vw, vh, ox, oy } = view(t, cw, ch)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.imageSmoothingQuality = 'high'
    g.drawImage(video, ox, oy, vw, vh, 0, 0, cw, ch)
    particles(t, video.paused ? 0 : dt, cw, ch)
    // начало и конец — из темноты и в темноту
    const fade = Math.max(1 - t / 1.2, (t - (plan.duration - 1.4)) / 1.4, 0)
    if (fade > 0) {
      g.fillStyle = `rgba(0,0,0,${Math.min(1, fade)})`
      g.fillRect(0, 0, cw, ch)
    }
    if (t >= plan.duration - 0.05) finish()
    if (!ended) raf = requestAnimationFrame(frame)
  }

  return {
    async start() {
      // без звука видео всё равно идёт: браузер может запретить только звук
      await video.play().catch(async () => {
        video.muted = true
        await video.play().catch(() => finish())
      })
      raf = requestAnimationFrame(frame)
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      video.onended = null
      video.pause()
      video.removeAttribute('src')
      video.load()
    },
  }
}
