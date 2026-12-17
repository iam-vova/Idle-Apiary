import { audioGraph } from './sfx'

// Фоновая музыка синтезом — «Солнечное утро»: соль мажор, 92 уд/мин, цикл из 8 тактов.
// Гитарный перебор и мягкий бас держат гармонию; первый проход мелодию ведёт флейта,
// второй — вместо неё редкие колокольчики, чтобы тема не надоедала.
// Планировщик ставит ноты на 0,4 с вперёд (точное время WebAudio, а не таймеры).

const BPM = 92
const EIGHTH = 60 / BPM / 2
type Chord = { root: number; tones: readonly [number, number, number] }
const G: Chord = { root: 43, tones: [55, 59, 62] },
  EM: Chord = { root: 40, tones: [52, 55, 59] }
const C: Chord = { root: 36, tones: [48, 52, 55] },
  D: Chord = { root: 38, tones: [50, 54, 57] }
/** Такт — один аккорд или два по полтакта. */
const BARS: readonly (readonly [Chord, Chord?])[] = [[G], [EM], [C], [D], [G], [EM], [C, D], [G]]
/** Мелодия по тактам: [нота MIDI, длительность в восьмых], 0 — пауза. */
const MELODY: readonly (readonly (readonly [number, number])[])[] = [
  [
    [71, 2],
    [74, 2],
    [79, 4],
  ],
  [
    [78, 2],
    [76, 2],
    [71, 4],
  ],
  [
    [72, 2],
    [76, 2],
    [79, 3],
    [76, 1],
  ],
  [
    [74, 3],
    [72, 1],
    [69, 4],
  ],
  [
    [71, 2],
    [74, 2],
    [79, 2],
    [83, 2],
  ],
  [
    [81, 3],
    [79, 1],
    [76, 4],
  ],
  [
    [72, 1],
    [76, 1],
    [79, 2],
    [78, 2],
    [74, 2],
  ],
  [
    [79, 6],
    [0, 2],
  ],
]

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

let started = false
let eighth = 0
let nextAt = 0
/** Утренняя тема пасеки или тишина: у сцены фестиваля своя песня. */
let theme: 'morning' | 'quiet' = 'morning'

/** Приглушить тему на время сцены праздника и вернуть её потом — с начала цикла. */
export function setMusicTheme(next: 'morning' | 'quiet') {
  if (theme === next) return
  theme = next
  eighth = 0
  const graph = audioGraph()
  if (graph) nextAt = graph.ctx.currentTime + 0.15
}
let fx: { dry: GainNode; echo: GainNode } | null = null

/** Запуск после первого жеста игрока (вместе с unlockAudio). Повторный вызов ничего не делает. */
export function startMusic() {
  const graph = audioGraph()
  if (started || !graph) return
  started = true
  const { ctx, musicBus } = graph
  const dry = ctx.createGain()
  dry.connect(musicBus)
  // эхо: мягкое, затухающее, с приглушёнными верхами
  const echo = ctx.createDelay(2)
  echo.delayTime.value = EIGHTH * 3
  const feedback = ctx.createGain()
  feedback.gain.value = 0.3
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 1800
  const wet = ctx.createGain()
  wet.gain.value = 0.25
  echo.connect(tone).connect(feedback).connect(echo)
  tone.connect(wet).connect(musicBus)
  const send = ctx.createGain()
  send.connect(echo)
  fx = { dry, echo: send }
  nextAt = ctx.currentTime + 0.3
  setInterval(schedule, 100)
}

function schedule() {
  const graph = audioGraph()
  if (!graph || !fx || graph.ctx.state !== 'running') return
  const { ctx } = graph
  if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05 // вкладка спала — без пачки нот разом
  if (theme === 'quiet') {
    nextAt = ctx.currentTime + 0.15
    return
  }
  while (nextAt < ctx.currentTime + 0.4) {
    play(ctx, eighth, nextAt)
    eighth += 1
    nextAt += EIGHTH
  }
}

function play(ctx: AudioContext, n: number, t: number) {
  const bar = Math.floor(n / 8) % BARS.length
  const beat = n % 8
  const second = Math.floor(n / 8 / BARS.length) % 2 === 1
  const [first, half] = BARS[bar]!
  const chord = beat >= 4 && half ? half : first
  const [a, b, c] = chord.tones
  pluck(ctx, hz([a, c, b + 12, c, a + 12, c, b + 12, c][beat]!), t)
  if (beat === 0 || (beat === 4 && half)) bass(ctx, hz(chord.root), t, 3.5, 0.15)
  else if (beat === 4) bass(ctx, hz(chord.root + 7), t, 3, 0.1)
  if (second) {
    if (beat === 0 || beat === 5) bell(ctx, hz((beat ? c : b) + 24), t)
    return
  }
  let at = 0
  for (const [note, length] of MELODY[bar]!) {
    if (at === beat && note) flute(ctx, hz(note), t, length * EIGHTH)
    at += length
  }
}

function oscillator(ctx: AudioContext, type: OscillatorType, freq: number, t: number, stop: number) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.value = freq
  o.start(t)
  o.stop(stop)
  return o
}

/** Щипок струны: треугольник и пила через быстро закрывающийся фильтр. */
function pluck(ctx: AudioContext, freq: number, t: number) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(3200, t)
  filter.frequency.exponentialRampToValueAtTime(500, t + 0.54)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.07, t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
  oscillator(ctx, 'triangle', freq, t, t + 0.95).connect(filter)
  oscillator(ctx, 'sawtooth', freq, t, t + 0.95).connect(filter)
  filter.connect(g)
  g.connect(fx!.dry)
  g.connect(fx!.echo)
}

function bass(ctx: AudioContext, freq: number, t: number, eighths: number, volume: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(volume, t + 0.03)
  g.gain.exponentialRampToValueAtTime(0.0001, t + eighths * EIGHTH)
  oscillator(ctx, 'sine', freq, t, t + eighths * EIGHTH + 0.05)
    .connect(g)
    .connect(fx!.dry)
}

/** Флейта: синус с тихим обертоном, мягкой атакой и вибрато. */
function flute(ctx: AudioContext, freq: number, t: number, hold: number) {
  const end = t + hold + 0.2
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.085, t + 0.07)
  g.gain.setValueAtTime(0.085, t + Math.max(0.08, hold - 0.08))
  g.gain.exponentialRampToValueAtTime(0.0001, t + hold + 0.12)
  const main = oscillator(ctx, 'sine', freq, t, end),
    over = oscillator(ctx, 'triangle', freq * 2, t, end)
  const soft = ctx.createGain()
  soft.gain.value = 0.12
  const depth = ctx.createGain()
  depth.gain.value = 5
  oscillator(ctx, 'sine', 5, t, end).connect(depth)
  depth.connect(main.detune)
  depth.connect(over.detune)
  main.connect(g)
  over.connect(soft).connect(g)
  g.connect(fx!.dry)
  g.connect(fx!.echo)
}

/** Колокольчик: синус с обертонами, быстрая атака, долгое затухание. */
function bell(ctx: AudioContext, freq: number, t: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.05, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
  for (const [mult, vol] of [
    [1, 1],
    [2, 0.25],
    [3, 0.08],
  ] as const) {
    const v = ctx.createGain()
    v.gain.value = vol
    oscillator(ctx, 'sine', freq * mult, t, t + 1.3)
      .connect(v)
      .connect(g)
  }
  g.connect(fx!.dry)
  g.connect(fx!.echo)
}
