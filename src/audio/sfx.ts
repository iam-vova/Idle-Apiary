// Звук синтезом WebAudio: без файлов, сборка остаётся лёгкой. Тембры мягкие (sine/triangle) — уютно, не «аркадно».
// Браузер разрешает звук только после жеста игрока — unlockAudio() вызывается на первом клике.

const KEY = 'idle-apiary.sound'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let buzz: { gain: GainNode } | null = null
let enabled = readEnabled()

function readEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export const isSoundOn = () => enabled

export function setSound(on: boolean) {
  enabled = on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // настройка необязательна
  }
  if (master && ctx) master.gain.setTargetAtTime(on ? 0.35 : 0, ctx.currentTime, 0.05)
}

export function unlockAudio() {
  if (!ctx) {
    try {
      ctx = new AudioContext()
    } catch {
      return // нет WebAudio — играем без звука
    }
    master = ctx.createGain()
    master.gain.value = enabled ? 0.35 : 0
    master.connect(ctx.destination)
    buzz = createBuzz(ctx, master)
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

/** Скрытая вкладка — тишина, чтобы не жужжать в фоне. */
export function suspendAudio(hidden: boolean) {
  if (!ctx) return
  if (hidden && ctx.state === 'running') void ctx.suspend()
  if (!hidden && ctx.state === 'suspended') void ctx.resume()
}

/**
 * Фоновое жужжание пасеки: две чуть расстроенные пилы через фильтр и дрожание громкости.
 * Громкость растёт с числом летающих пчёл, но быстро упирается в потолок — это фон, а не шум.
 */
function createBuzz(ac: AudioContext, out: AudioNode) {
  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 520
  const gain = ac.createGain()
  gain.gain.value = 0
  const tremolo = ac.createGain()
  tremolo.gain.value = 0.6
  const lfo = ac.createOscillator()
  lfo.frequency.value = 7
  const lfoDepth = ac.createGain()
  lfoDepth.gain.value = 0.35
  lfo.connect(lfoDepth).connect(tremolo.gain)
  for (const f of [196, 199.5]) {
    const o = ac.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = f
    o.connect(filter)
    o.start()
  }
  lfo.start()
  filter.connect(tremolo).connect(gain).connect(out)
  return { gain }
}

export function setBuzz(flyingBees: number) {
  if (!ctx || !buzz) return
  const level = flyingBees === 0 ? 0 : 0.012 + Math.min(flyingBees, 12) * 0.0022
  buzz.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.4)
}

function tone(freq: number, dur: number, type: OscillatorType = 'triangle', vol = 0.25, slide = 0, delay = 0) {
  if (!ctx || !master || !enabled) return
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01) // мягкая атака без щелчка
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(master)
  o.start(t)
  o.stop(t + dur + 0.02)
}

function noise(dur: number, vol = 0.15, band = 1800) {
  if (!ctx || !master || !enabled) return
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const s = ctx.createBufferSource()
  s.buffer = buf
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = band
  f.Q.value = 0.8
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, ctx.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur)
  s.connect(f).connect(g).connect(master)
  s.start()
}

/** Не чаще раза в minMs: 18 пчёл не превращают сдачу мёда в пулемёт. */
function limited(minMs: number, play: () => void) {
  let last = 0
  return () => {
    const now = performance.now()
    if (now - last < minMs) return
    last = now
    play()
  }
}

export const sfx = {
  /** Собрал мёд: звон монет, выше — если монет много. */
  coins: (amount: number) => {
    const n = Math.min(4, 1 + Math.floor(amount / 15))
    for (let i = 0; i < n; i++) tone(988 + i * 131, 0.12, 'triangle', 0.16, 0, i * 0.055)
  },
  /** Полив: плеск и капли. */
  splash: () => {
    noise(0.3, 0.14, 1400)
    tone(880, 0.07, 'sine', 0.12, -300, 0.08)
    tone(1046, 0.06, 'sine', 0.1, -350, 0.16)
  },
  /** Новая пчела: короткое восходящее «вжжик». */
  bee: () => {
    tone(330, 0.18, 'sawtooth', 0.05, 220)
    tone(660, 0.1, 'triangle', 0.14, 0, 0.12)
  },
  /** Постройка: мягкий «тук» и аккорд. */
  build: () => {
    tone(196, 0.12, 'sine', 0.3, -60)
    tone(523, 0.14, 'triangle', 0.14, 0, 0.08)
    tone(659, 0.16, 'triangle', 0.12, 0, 0.14)
  },
  /** Открыт участок: восходящее арпеджио. */
  expand: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.16, 0, i * 0.08)),
  /** В улье готов мёд — тихий «блик», не чаще раза в 1.5 с. */
  comb: limited(1500, () => tone(1318, 0.09, 'sine', 0.06)),
  /** Отказ: глухой короткий звук. */
  error: () => tone(160, 0.14, 'sine', 0.2, -40),
}
