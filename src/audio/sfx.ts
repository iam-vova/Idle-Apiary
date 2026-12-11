// Звук синтезом WebAudio: без файлов, сборка остаётся лёгкой. Тембры мягкие (sine/triangle) — уютно, не «аркадно».
// Две шины: эффекты (с пролётами пчёл) и музыка — у каждой своя кнопка. Звук разрешён только после жеста игрока.

const KEY = 'idle-apiary.sound'
const MUSIC_KEY = 'idle-apiary.music'

let ctx: AudioContext | null = null
let sfxBus: GainNode | null = null // эффекты и пчёлы
let musicBus: GainNode | null = null // фоновая музыка (music.ts)
let enabled = readFlag(KEY)
let musicEnabled = readFlag(MUSIC_KEY)
let flying = 0
let nextPass = 0

const SFX_VOLUME = 0.35
const MUSIC_VOLUME = 0.22

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off')
  } catch {
    // настройка необязательна
  }
}

export const isSoundOn = () => enabled
export const isMusicOn = () => musicEnabled

export function setSound(on: boolean) {
  enabled = on
  writeFlag(KEY, on)
  if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(on ? SFX_VOLUME : 0, ctx.currentTime, 0.05)
}

export function setMusic(on: boolean) {
  musicEnabled = on
  writeFlag(MUSIC_KEY, on)
  if (musicBus && ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOLUME : 0, ctx.currentTime, 0.3)
}

/** Общий контекст для музыки: null — звук ещё не разрешён браузером. */
export const audioGraph = () => (ctx && musicBus ? { ctx, musicBus } : null)

export function unlockAudio() {
  if (!ctx) {
    try {
      ctx = new AudioContext()
    } catch {
      return // нет WebAudio — играем без звука
    }
    sfxBus = ctx.createGain()
    sfxBus.gain.value = enabled ? SFX_VOLUME : 0
    sfxBus.connect(ctx.destination)
    musicBus = ctx.createGain()
    musicBus.gain.value = musicEnabled ? MUSIC_VOLUME : 0
    musicBus.connect(ctx.destination)
    setInterval(beePasses, 250)
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

/** Скрытая вкладка — тишина, чтобы не звучать в фоне. */
export function suspendAudio(hidden: boolean) {
  if (!ctx) return
  if (hidden && ctx.state === 'running') void ctx.suspend()
  if (!hidden && ctx.state === 'suspended') void ctx.resume()
}

/** Сколько пчёл в полёте — от этого зависит, как часто слышны пролёты. */
export function setBuzz(flyingBees: number) {
  flying = flyingBees
}

/**
 * Пролёт пчелы вместо непрерывного гула: короткое мягкое «ж-ж-ж», которое нарастает и затихает,
 * чуть меняет высоту (эффект Доплера) и проходит слева направо или наоборот.
 * Чем больше пчёл в полёте, тем чаще, но не чаще раза в 2,5 с — это фон, а не шум.
 */
function beePasses() {
  if (!ctx || !sfxBus || !enabled || ctx.state !== 'running' || flying === 0) return
  const now = ctx.currentTime
  if (now < nextPass) return
  const gap = Math.max(2.5, 9 - flying * 0.5)
  nextPass = now + gap * (0.7 + Math.random() * 0.6)

  const dur = 0.9 + Math.random() * 0.6
  const base = 210 + Math.random() * 50
  const dir = Math.random() < 0.5 ? -1 : 1
  const pan = ctx.createStereoPanner()
  pan.pan.setValueAtTime(-0.7 * dir, now)
  pan.pan.linearRampToValueAtTime(0.7 * dir, now + dur)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 650
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, now)
  amp.gain.exponentialRampToValueAtTime(0.05, now + dur * 0.45)
  amp.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  const flutter = ctx.createOscillator() // взмахи крыльев
  flutter.frequency.value = 28
  const flutterDepth = ctx.createGain()
  flutterDepth.gain.value = 0.015
  flutter.connect(flutterDepth).connect(amp.gain)
  for (const detune of [0, 7]) {
    const o = ctx.createOscillator()
    o.type = 'triangle'
    o.frequency.setValueAtTime(base * 1.04 + detune, now)
    o.frequency.linearRampToValueAtTime(base * 0.96 + detune, now + dur)
    o.connect(filter)
    o.start(now)
    o.stop(now + dur + 0.05)
  }
  flutter.start(now)
  flutter.stop(now + dur + 0.05)
  filter.connect(amp).connect(pan).connect(sfxBus)
}

function tone(freq: number, dur: number, type: OscillatorType = 'triangle', vol = 0.25, slide = 0, delay = 0) {
  if (!ctx || !sfxBus || !enabled) return
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01) // мягкая атака без щелчка
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(sfxBus)
  o.start(t)
  o.stop(t + dur + 0.02)
}

function noise(dur: number, vol = 0.15, band = 1800) {
  if (!ctx || !sfxBus || !enabled) return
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
  s.connect(f).connect(g).connect(sfxBus)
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
  /** Короткое завершение цели; проигрывается только при переходе карточки в done. */
  quest: () => [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'sine', 0.08, 0, i * 0.09)),
  /** Собрал мёд: звон монет, выше — если монет много. */
  coins: (amount: number) => {
    const n = Math.min(4, 1 + Math.floor(amount / 15))
    for (let i = 0; i < n; i++) tone(988 + i * 131, 0.12, 'triangle', 0.16, 0, i * 0.055)
  },
  /** Нажатие кнопки: короткий деревянный «тук» — щелчок с призвуком. */
  click: () => {
    tone(900, 0.06, 'triangle', 0.08, -450)
    noise(0.03, 0.04, 3200)
  },
  /** Монета долетела до счёта: короткий металлический «дзынь», каждый раз чуть другой высоты. */
  coinClink: () => {
    // Аркадный «динь-дилинь»: две ноты вверх (B5 → E6), лёгкий разброс высоты.
    const k = 0.97 + Math.random() * 0.06
    tone(988 * k, 0.07, 'square', 0.025)
    tone(1319 * k, 0.18, 'square', 0.025, 0, 0.065)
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
  /** Баночка мёда долетела до большой банки: короткий «блоп» лопнувшего пузырька, каждый раз чуть другой высоты. */
  jarDrop: () => {
    const k = 0.95 + Math.random() * 0.1
    tone(260 * k, 0.09, 'sine', 0.28, 520)
    tone(700 * k, 0.04, 'sine', 0.05, 200, 0.05)
  },
  /** В улье готов мёд — тихий «блик», не чаще раза в 1.5 с. */
  comb: limited(1500, () => tone(1318, 0.09, 'sine', 0.06)),
  /** Фестиваль: весёлая мелодия на ~4 с с басом и хлопушками. */
  festival: () => {
    const beat = 0.18
    const melody = [392, 523, 659, 784, 659, 523, 587, 698, 880, 698, 587, 494, 523, 659, 784, 1047]
    melody.forEach((f, i) => tone(f, i === melody.length - 1 ? 0.9 : beat * 0.9, 'triangle', 0.13, 0, i * beat))
    const bass = [131, 196, 131, 196, 147, 220, 98, 196, 131]
    bass.forEach((f, i) => tone(f, beat * 1.8, 'sine', 0.22, 0, i * beat * 2))
    for (const at of [0, 0.72, 1.44, 2.16, 2.88]) setTimeout(() => noise(0.12, 0.12, 2600), at * 1000)
    ;[1047, 1319, 1568].forEach((f, i) => tone(f, 0.12, 'sine', 0.06, 0, 2.9 + i * 0.06))
  },
  /** Отказ: глухой короткий звук. */
  error: () => tone(160, 0.14, 'sine', 0.2, -40),
}
