import { audioGraph } from './sfx'

// Фоновая музыка синтезом: спокойный цикл F – Dm – B♭ – C (76 уд/мин).
// Пэд держит аккорд, мягкий бас — на сильные доли, «музыкальная шкатулка» играет редкие ноты
// пентатоники с эхом: мелодия каждый раз своя, но всегда в ладу и не надоедает. Каждый 4-й такт — без мелодии.
// Планировщик ставит ноты на 0,4 с вперёд (точное время WebAudio, а не таймеры).

const BPM = 76
const EIGHTH = 60 / BPM / 2
const CHORDS: readonly { pad: number[]; bass: number; tones: number[] }[] = [
  { pad: [65, 69, 72], bass: 41, tones: [65, 69, 72, 77] }, // F
  { pad: [62, 65, 69], bass: 38, tones: [62, 65, 69, 74] }, // Dm
  { pad: [58, 62, 65], bass: 34, tones: [65, 70, 74, 77] }, // B♭
  { pad: [60, 64, 67], bass: 36, tones: [64, 67, 72, 76] }, // C
]
const SCALE = [65, 67, 69, 72, 74, 77, 79, 81] // фа-мажорная пентатоника

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

let started = false
let eighth = 0
let nextAt = 0
let melodyStep = 3
let fx: { dry: GainNode; echo: GainNode } | null = null

/** Запуск после первого жеста игрока (вместе с unlockAudio). Повторный вызов ничего не делает. */
export function startMusic() {
  const graph = audioGraph()
  if (started || !graph) return
  started = true
  const { ctx, musicBus } = graph
  const dry = ctx.createGain()
  dry.connect(musicBus)
  // эхо на полдоли: мягкое, затухающее, с приглушёнными верхами
  const echo = ctx.createDelay(1)
  echo.delayTime.value = EIGHTH * 3
  const feedback = ctx.createGain()
  feedback.gain.value = 0.28
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 1800
  const wet = ctx.createGain()
  wet.gain.value = 0.35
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
  while (nextAt < ctx.currentTime + 0.4) {
    play(ctx, eighth, nextAt)
    eighth += 1
    nextAt += EIGHTH
  }
}

function play(ctx: AudioContext, n: number, t: number) {
  const bar = Math.floor(n / 8)
  const beat = n % 8
  const chord = CHORDS[bar % CHORDS.length]!
  if (beat === 0) {
    for (const note of chord.pad) pad(ctx, hz(note), t, EIGHTH * 8)
    bass(ctx, hz(chord.bass), t)
  }
  if (beat === 4) bass(ctx, hz(chord.bass + 7), t)
  if (bar % 4 === 3) return // такт отдыха
  const chance = beat === 0 ? 0.75 : beat % 2 === 0 ? 0.4 : 0.15
  if (Math.random() > chance) return
  // мелодия бродит по пентатонике малыми шагами; на сильной доле — тон аккорда
  melodyStep = Math.max(0, Math.min(SCALE.length - 1, melodyStep + Math.round((Math.random() - 0.5) * 3)))
  const note = beat === 0 ? chord.tones[Math.floor(Math.random() * chord.tones.length)]! : SCALE[melodyStep]!
  pluck(ctx, hz(note), t)
}

function pad(ctx: AudioContext, freq: number, t: number, dur: number) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 900
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.045, t + 0.9)
  g.gain.setValueAtTime(0.045, t + dur - 0.6)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4)
  for (const [type, detune] of [['triangle', -4], ['sine', 4]] as const) {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    o.detune.value = detune
    o.connect(filter)
    o.start(t)
    o.stop(t + dur + 0.5)
  }
  filter.connect(g).connect(fx!.dry)
}

function bass(ctx: AudioContext, freq: number, t: number) {
  const o = ctx.createOscillator()
  o.type = 'sine'
  o.frequency.value = freq
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.03)
  g.gain.exponentialRampToValueAtTime(0.0001, t + EIGHTH * 3.5)
  o.connect(g).connect(fx!.dry)
  o.start(t)
  o.stop(t + EIGHTH * 4)
}

/** Нота «музыкальной шкатулки»: синус с обертоном, быстрая атака, долгое затухание, часть — в эхо. */
function pluck(ctx: AudioContext, freq: number, t: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1)
  for (const [mult, vol] of [[1, 1], [2, 0.25], [3, 0.08]] as const) {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = freq * mult
    const v = ctx.createGain()
    v.gain.value = vol
    o.connect(v).connect(g)
    o.start(t)
    o.stop(t + 1.2)
  }
  g.connect(fx!.dry)
  g.connect(fx!.echo)
}
