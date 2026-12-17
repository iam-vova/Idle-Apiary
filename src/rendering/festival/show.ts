/**
 * Сцена праздника «Медовый фестиваль» — как основная игра: площадка с лесом заранее отрисована в Blender
 * (закат и вечер с огнями), поверх — те же спрайты пасечника и гостей, что на карте. Расстановка, повороты
 * и проезды камеры взяты из 3D-постановки (клип «Фестиваль мёда», 30 с): кто где стоит и куда смотрит,
 * когда танцует, а когда машет, — по её ключам. Ограда, лавка, сцена закрывают фигуры по карте глубины.
 * Только картинка; время ведёт песня (clock).
 */
import { availableBuyerPack, clipRow, type BuyerAnim, type BuyerClip } from '../blender/buyers'
import { availableKeeperPack, type KeeperClip } from '../blender/keeper'

type P2 = [number, number]
/** Ключ пути фигуры: время, пиксели фона, высота ног над землёй (помост), куда смотрит (сдвиг в кадре). */
type TrackKey = [t: number, x: number, y: number, lift: number, fx: number, fy: number]
interface Plan {
  size: P2
  pixels_per_meter: number
  camera: { center: number[]; up: number[]; forward: number[] }
  duration: number
  /** Камера постановки: [время, центр x, y, ширина кадра] в пикселях фона; cuts — склейки без перехода. */
  lens: { keys: [number, number, number, number][]; cuts: number[] }
  /** energy — подвижность за каждые полсекунды: по ней выбирается клип. */
  actors: { name: string; track: TrackKey[]; energy: number[] }[]
  /** Глубина в карте (вдвое мельче кадра): d0 + значение × unit, метров от камеры; far — пусто. */
  depth: { d0: number; unit: number; far: number }
}
const plans = import.meta.glob<unknown>('../../assets/blender/festival-scene/festival_plan.json', {
  eager: true,
  import: 'default',
})
const plates = import.meta.glob<string>('../../assets/blender/festival-scene/*.{webp,png}', {
  query: '?url',
  import: 'default',
})

/** Фигуры на карте вдвое крупнее модели — и здесь так же. */
const FIGURE = 2
/** Ближе этого кадра камера не подъезжает: спрайты карты мельче фона, крупнее — мыло. */
const MIN_VIEW_M = 9
/** Огни загораются, пока гости входят. */
const LIGHTS = { from: 3, to: 6 }
/** Салют и конфетти — к финалу песни. */
const FIREWORKS = { from: 21.5, to: 29 }
/** Кто есть кто: фигуры постановки → атласы карты. */
const SKINS: Record<string, string> = {
  Grandma: 'grandma',
  Honeycomb_Chef: 'chef',
  Rain_Explorer: 'rain',
  Cheerful_Explorer: 'cheerful',
  Honeybee_Meadow_Girl: 'meadow',
  Bee_Garden_Girl: 'garden',
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Не загрузилась картинка праздника: ${url}`))
    img.src = url
  })
}
const find = (prefix: string) => {
  const key = Object.keys(plates).find((k) => k.split('/').pop()!.startsWith(prefix))
  if (!key) throw new Error(`Нет фона праздника: ${prefix}`)
  return plates[key]!()
}

/** Атлас фигуры: кадры клипов, рамка и опора, пикселей атласа на метр модели. */
interface Sprite {
  frame: P2
  pivot: P2
  ppm: number
  clips: Record<string, KeeperClip | BuyerClip>
  images: Record<string, HTMLImageElement>
}
export interface ShowAssets {
  plan: Plan
  dusk: HTMLImageElement
  night: HTMLImageElement
  /** Глубина кадра (R — старший байт, G — младший). */
  depth: HTMLImageElement
  rows: string[]
  sprites: Record<string, Sprite>
}

/** Фоны, план и атласы; null — комплекта сцены нет, праздник обходится без неё. */
export async function loadFestivalShow(): Promise<ShowAssets | null> {
  const plan = Object.values(plans)[0] as Plan | undefined
  const buyers = availableBuyerPack()
  const keeper = availableKeeperPack()
  if (!plan || !buyers || !keeper || !Object.keys(plates).length) return null
  const [dusk, night, depth] = (await Promise.all(['dusk', 'night', 'depth'].map((n) => find(n).then(loadImage)))) as [
    HTMLImageElement,
    HTMLImageElement,
    HTMLImageElement,
  ]
  const sprites: Record<string, Sprite> = {}
  await Promise.all(
    plan.actors.map(async ({ name }) => {
      if (name === 'Beekeeper') {
        const anims = ['idle', 'walk', 'wave'] as const
        const images = Object.fromEntries(
          await Promise.all(anims.map(async (a) => [a, await loadImage(keeper.urls[a])] as const)),
        )
        sprites[name] = {
          frame: keeper.meta.frame,
          pivot: keeper.meta.pivot,
          ppm: keeper.meta.pixels_per_meter,
          clips: keeper.meta.animations,
          images,
        }
        return
      }
      const skin = buyers.meta.buyers.find((b) => b.name === SKINS[name])
      if (!skin) return
      const anims: BuyerAnim[] = ['idle', 'walk', 'greet', 'cheer', 'dance']
      const images = Object.fromEntries(
        await Promise.all(
          anims.map(async (a) => [a, await buyers.url(skin.animations[a].image).then(loadImage)] as const),
        ),
      )
      sprites[name] = {
        frame: skin.frame,
        pivot: skin.pivot,
        ppm: buyers.meta.pixels_per_meter,
        clips: skin.animations,
        images,
      }
    }),
  )
  return { plan, dusk, night, depth, rows: buyers.meta.rows, sprites }
}

/** Направление на экране по сдвигу в кадре: 0 — вправо (E), 2 — к камере (S)… как ряды атласа. */
const screenDir = (dx: number, dy: number) => (((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8) as number

/**
 * Клипы по времени для фигуры: идёт — walk; на месте — по подвижности суставов в постановке:
 * сильно — танец (пасечник машет), средне — радость/приветствие, тихо — стоит. Короткие куски сливаются.
 */
function choreography(actor: Plan['actors'][number], keeper: boolean) {
  const bins = actor.energy.map((e, i) => {
    const t = i * 0.5
    const a = sample(actor.track, t),
      b = sample(actor.track, t + 0.5)
    if (Math.hypot(b[1] - a[1], b[2] - a[2]) > 12) return 'walk'
    if (keeper) return e > 3.2 ? 'wave' : 'idle'
    return e > 4.6 ? 'dance' : e > 3.2 ? 'cheer' : 'idle'
  })
  // не дёргать: кусок короче 1,5 с (кроме ходьбы) берёт клип соседа
  const out: { from: number; anim: string }[] = []
  for (let i = 0; i < bins.length;) {
    let j = i
    while (j < bins.length && bins[j] === bins[i]) j++
    const anim = bins[i]!
    if (anim !== 'walk' && j - i < 3 && out.length) {
      i = j
      continue
    }
    if (out.at(-1)?.anim !== anim) out.push({ from: i * 0.5, anim })
    i = j
  }
  return out
}

function sample(track: TrackKey[], t: number): TrackKey {
  const i = Math.max(0, Math.min(track.length - 2, Math.floor(t * 10)))
  const a = track[i]!,
    b = track[i + 1]!
  const k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0] || 1)))
  return a.map((v, n) => v + (b[n]! - v) * k) as TrackKey
}

export function createFestivalShow(
  canvas: HTMLCanvasElement,
  assets: ShowAssets,
  hooks: { clock: () => number | null; end: () => void },
) {
  const g = canvas.getContext('2d')!
  const { plan } = assets
  const [W, H] = plan.size
  const PPM = plan.pixels_per_meter
  const tint = document.createElement('canvas')
  const tg = tint.getContext('2d')!
  const fig = document.createElement('canvas')
  const fg = fig.getContext('2d', { willReadFrequently: true })!

  // ---------- глубина: кто за оградой, лавкой, сценой ----------
  const DW = assets.depth.width,
    DH = assets.depth.height,
    DK = DW / W
  const depthMap = (() => {
    const c = document.createElement('canvas')
    c.width = DW
    c.height = DH
    const cg = c.getContext('2d', { willReadFrequently: true })!
    cg.drawImage(assets.depth, 0, 0)
    const rgba = cg.getImageData(0, 0, DW, DH).data
    const out = new Float32Array(DW * DH)
    const { d0, unit, far } = plan.depth
    for (let i = 0; i < DW * DH; i++) {
      const v = rgba[i * 4]! * 256 + rgba[i * 4 + 1]!
      out[i] = v >= far ? Infinity : d0 + v * unit
    }
    return out
  })()
  const sceneDepth = (x: number, y: number) => {
    const X = Math.round(x * DK),
      Y = Math.round(y * DK)
    return X < 0 || Y < 0 || X >= DW || Y >= DH ? Infinity : depthMap[Y * DW + X]!
  }
  const Uz = plan.camera.up[2]!,
    Fz = plan.camera.forward[2]!,
    Cz = plan.camera.center[2]!
  /** Глубина точки кадра на высоте z над землёй — как в карте глубины. */
  const depthAt = (y: number, z: number) => 80 + (z - Cz + ((y - H / 2) / PPM) * Uz) / Fz

  /** Стереть пиксели фигуры, перед которыми в кадре стоит что-то ближе к камере. */
  function hide(fw: number, fh: number, pvx: number, pvy: number, kp: number, x: number, y: number, lift: number) {
    const foot = depthAt(y, lift)
    const x0 = x - pvx * kp,
      y0 = y - pvy * kp
    let any = false
    for (let Y = y0; Y <= y0 + fh * kp && !any; Y += 3)
      for (let X = x0; X <= x0 + fw * kp; X += 3)
        if (sceneDepth(X, Y) < foot) {
          any = true
          break
        }
    if (!any) return
    const im = fg.getImageData(0, 0, fw, fh)
    const d = im.data
    for (let r = 0; r < fh; r++) {
      const Y = y0 + (r + 0.5) * kp
      // точка фигуры на высоте h над ногами ближе к камере на h·|Fz|
      const mine = foot + Fz * ((y - Y) / (Uz * PPM)) - 0.04
      for (let q = 0; q < fw; q++) {
        const i = (r * fw + q) * 4 + 3
        if (d[i] && sceneDepth(x0 + (q + 0.5) * kp, Y) < mine) d[i] = 0
      }
    }
    fg.putImageData(im, 0, 0)
  }

  // ---------- фигуры ----------
  const cast = plan.actors
    .filter((a) => assets.sprites[a.name])
    .map((a) => ({ ...a, sprite: assets.sprites[a.name]!, steps: choreography(a, a.name === 'Beekeeper') }))
  function drawActor(a: (typeof cast)[number], t: number, scale: number, ox: number, oy: number, tone: string) {
    const [, x, y, lift, fx, fy] = sample(a.track, t)
    const step = [...a.steps].reverse().find((s) => s.from <= t) ?? a.steps[0]!
    const { sprite } = a
    const clip = sprite.clips[step.anim] ?? sprite.clips.idle!
    const img = sprite.images[step.anim] ?? sprite.images.idle!
    const dirs = (clip as BuyerClip).dirs ?? assets.rows
    let dir = screenDir(fx, fy)
    if (step.anim === 'walk') {
      const ahead = sample(a.track, t + 0.2)
      if (Math.hypot(ahead[1] - x, ahead[2] - y) > 1) dir = screenDir(ahead[1] - x, ahead[2] - y)
    }
    const row = clipRow(assets.rows, { ...(clip as BuyerClip), dirs }, dir)
    const n = Math.floor((t - step.from) * clip.fps)
    const col = n % clip.frames
    const [fw, fh] = clip.frame ?? sprite.frame
    const [pvx, pvy] = clip.pivot ?? sprite.pivot
    const kp = (FIGURE * PPM) / sprite.ppm
    tint.width = fig.width = fw
    tint.height = fig.height = fh
    tg.drawImage(img, col * fw, row * fh, fw, fh, 0, 0, fw, fh)
    tg.globalCompositeOperation = 'multiply'
    tg.fillStyle = tone
    tg.fillRect(0, 0, fw, fh)
    tg.globalCompositeOperation = 'destination-in'
    tg.drawImage(img, col * fw, row * fh, fw, fh, 0, 0, fw, fh)
    tg.globalCompositeOperation = 'source-over'
    fg.globalAlpha = 0.28
    fg.fillStyle = '#1d1a14'
    fg.beginPath()
    fg.ellipse(pvx, pvy, fw * 0.22, fw * 0.08, 0, 0, Math.PI * 2)
    fg.fill()
    fg.globalAlpha = 1
    fg.drawImage(tint, 0, 0)
    hide(fw, fh, pvx, pvy, kp, x, y, lift)
    g.drawImage(fig, (x - pvx * kp - ox) * scale, (y - pvy * kp - oy) * scale, fw * kp * scale, fh * kp * scale)
  }

  // ---------- камера постановки ----------
  const keys = plan.lens.keys
  function lens(t: number) {
    const f = Math.max(0, Math.min(keys.length - 2, Math.floor(t * 30)))
    const a = keys[f]!,
      b = keys[f + 1]!
    const cut = plan.lens.cuts.some((c) => Math.abs(c - b[0]) < 1e-3)
    const k = cut ? 0 : Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])))
    return a.map((v, i) => v + (b[i]! - v) * k) as [number, number, number, number]
  }
  /** Кадр в пикселях фона: не ближе MIN_VIEW_M, целиком внутри фона, экран заполнен. */
  function view(t: number, cw: number, ch: number) {
    const [, cx, cy, width] = lens(t)
    let scale = cw / Math.max(width, MIN_VIEW_M * PPM)
    scale = Math.max(scale, cw / W, ch / H)
    const vw = cw / scale,
      vh = ch / scale
    const ox = Math.max(0, Math.min(W - vw, cx - vw / 2)),
      oy = Math.max(0, Math.min(H - vh, cy - vh / 2))
    return { scale, ox, oy }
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
    g.setTransform(1, 0, 0, 1, 0, 0)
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

  const mix = (a: string, b: string, k: number) => {
    const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
    const [x, y] = [p(a), p(b)]
    return `rgb(${x.map((c, i) => Math.round(c + (y[i]! - c) * k)).join(',')})`
  }

  // ---------- ход ----------
  let raf = 0,
    last: number | null = null,
    time = 0,
    ended = false,
    disposed = false
  function frame(now: number) {
    if (disposed) return
    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000)
    last = now
    time = hooks.clock() ?? time + dt
    if (time >= plan.duration && !ended) {
      ended = true
      hooks.end()
    }
    const t = Math.min(time, plan.duration)
    const cw = canvas.width,
      ch = canvas.height
    const { scale, ox, oy } = view(t, cw, ch)
    const night = Math.max(0, Math.min(1, (t - LIGHTS.from) / (LIGHTS.to - LIGHTS.from)))
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.imageSmoothingQuality = 'high'
    const vw = cw / scale,
      vh = ch / scale
    g.drawImage(assets.dusk, ox, oy, vw, vh, 0, 0, cw, ch)
    if (night > 0) {
      g.globalAlpha = night
      g.drawImage(assets.night, ox, oy, vw, vh, 0, 0, cw, ch)
      g.globalAlpha = 1
    }
    // фигуры снимались днём: на закате теплее, вечером — в тёплом свете гирлянд под синим небом
    const tone = mix('#ffe0c2', '#d2bcb4', night)
    const order = cast
      .map((a) => ({ a, k: sample(a.track, t) }))
      .sort((p, q) => p.k[2] + p.k[3] * Uz * PPM - (q.k[2] + q.k[3] * Uz * PPM))
    for (const { a } of order) drawActor(a, t, scale, ox, oy, tone)
    particles(t, dt, cw, ch)
    // начало и конец — из темноты и в темноту
    const fade = Math.max(1 - t / 1.2, (t - (plan.duration - 1.4)) / 1.4, 0)
    if (fade > 0) {
      g.fillStyle = `rgba(0,0,0,${Math.min(1, fade)})`
      g.fillRect(0, 0, cw, ch)
    }
    if (!ended) raf = requestAnimationFrame(frame)
  }

  return {
    duration: plan.duration,
    start() {
      last = null
      raf = requestAnimationFrame(frame)
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
    },
  }
}
