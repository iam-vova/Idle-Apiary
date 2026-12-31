// Звуки — короткие записи (ElevenLabs, art-src/sfx), грузятся после первого жеста игрока; пока не загрузились
// или не нашлись — прежний синтез WebAudio. Тембры мягкие — уютно, не «аркадно».
// Две шины: эффекты (с пролётами пчёл) и музыка — у каждой своя кнопка и ползунок громкости. Звук разрешён только после жеста игрока.

const KEY = 'idle-apiary.sound'
const MUSIC_KEY = 'idle-apiary.music'
const VOLUME_KEY = 'idle-apiary.volume'

let ctx: AudioContext | null = null
let sfxBus: GainNode | null = null // эффекты и пчёлы
let musicBus: GainNode | null = null // фоновая музыка (music.ts)
let enabled = readFlag(KEY)
let musicEnabled = readFlag(MUSIC_KEY)
/** Громкость из ползунков настроек, 0…1; включение — отдельно, кнопками. */
let volumes = readVolumes()

const SFX_VOLUME = 0.35

const files = import.meta.glob<string>('./sounds/*.mp3', { eager: true, query: '?url', import: 'default' })
const buffers = new Map<string, AudioBuffer>()
function loadSamples() {
  if (!ctx) return
  const audio = ctx
  for (const [path, url] of Object.entries(files)) {
    const name = path.replace(/^.*\/(.+)\.mp3$/, '$1')
    void fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => audio.decodeAudioData(data))
      .then((buffer) => {
        buffers.set(name, buffer)
      })
      .catch(() => undefined) // нет файла — остаётся синтез
  }
}
/** Запись звука; false — её ещё нет (играет синтез). jitter — разброс высоты, чтобы повторы не звучали одинаково. */
function sample(name: string, vol = 1, jitter = 0.04) {
  const buffer = buffers.get(name)
  if (!buffer || !ctx || !sfxBus) return false
  if (!enabled) return true
  const s = ctx.createBufferSource()
  s.buffer = buffer
  s.playbackRate.value = 1 + (Math.random() - 0.5) * 2 * jitter
  const g = ctx.createGain()
  g.gain.value = vol
  s.connect(g).connect(sfxBus)
  s.start()
  return true
}
const MUSIC_VOLUME = 0.22

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}

function readVolumes(): { sound: number; music: number } {
  try {
    const v = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? '{}') as { sound?: unknown; music?: unknown }
    const level = (x: unknown) => (typeof x === 'number' && x >= 0 && x <= 1 ? x : 1)
    return { sound: level(v.sound), music: level(v.music) }
  } catch {
    return { sound: 1, music: 1 }
  }
}

/** Площадка (CrazyGames) просит тишину: главнее кнопок звука и музыки в игре. */
let platformMuted = false
// hidden — вкладка скрыта или окно не в фокусе: тишина и громкостью, а не только suspend() — браузер может его не
// выполнить (Safari, зависший переход), и тогда музыка играла в фоне
const sfxGain = () => (enabled && !platformMuted && !hidden ? SFX_VOLUME * volumes.sound : 0)
const musicGain = () => (musicEnabled && !platformMuted && !hidden ? MUSIC_VOLUME * volumes.music : 0)

export const isPlatformMuted = () => platformMuted
/** Включить или снять тишину площадки; игровые настройки звука при этом не меняются. */
export function setPlatformMute(on: boolean) {
  platformMuted = on
  if (!ctx) return
  if (sfxBus) sfxBus.gain.setTargetAtTime(sfxGain(), ctx.currentTime, 0.05)
  if (musicBus) musicBus.gain.setTargetAtTime(musicGain(), ctx.currentTime, 0.1)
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
export const soundVolume = () => volumes.sound
export const musicVolume = () => volumes.music

export function setSound(on: boolean) {
  enabled = on
  writeFlag(KEY, on)
  if (sfxBus && ctx) sfxBus.gain.setTargetAtTime(sfxGain(), ctx.currentTime, 0.05)
}

export function setMusic(on: boolean) {
  musicEnabled = on
  writeFlag(MUSIC_KEY, on)
  if (musicBus && ctx) musicBus.gain.setTargetAtTime(musicGain(), ctx.currentTime, 0.3)
}

/** Громкость эффектов или музыки (0…1) — ползунки в настройках. */
export function setVolume(kind: 'sound' | 'music', level: number) {
  volumes = { ...volumes, [kind]: Math.min(1, Math.max(0, level)) }
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify(volumes))
  } catch {
    // настройка необязательна
  }
  if (!ctx) return
  if (kind === 'sound' && sfxBus) sfxBus.gain.setTargetAtTime(sfxGain(), ctx.currentTime, 0.05)
  if (kind === 'music' && musicBus) musicBus.gain.setTargetAtTime(musicGain(), ctx.currentTime, 0.1)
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
    sfxBus.gain.value = sfxGain()
    sfxBus.connect(ctx.destination)
    musicBus = ctx.createGain()
    musicBus.gain.value = musicGain()
    musicBus.connect(ctx.destination)
    loadSamples()
    // Браузер сам останавливает звук: Safari при прерывании («interrupted» — другое приложение, наушники, сон),
    // Chrome — при смене устройства вывода. Как только контекст встал, а вкладка видна, будим его снова.
    ctx.onstatechange = () => sync()
    // сторож: если браузер так и не разбудил звук (resume завис, событие не пришло, повторы кончились) —
    // раз в 2 с пробуем снова, пока вкладка видна
    setInterval(() => {
      if (!ctx || hidden || ctx.state === 'running') return
      retries = 0
      sync()
    }, 2000)
  }
  retries = 0
  sync()
}

/** Вкладка скрыта: звук на паузе, чтобы не звучать в фоне. */
let hidden = false
/** Переход suspend/resume ещё идёт: следующий запустится по его окончании, иначе они перебивают друг друга. */
let switching = false
/** Повторы подряд без успеха: браузер может не отпускать звук до жеста — тогда ждём клика или смены вкладки. */
let retries = 0
/** Номер перехода suspend/resume: зависший старый не сбрасывает флаг нового. */
let attempts = 0
/**
 * Приводит контекст к нужному состоянию: работает, пока вкладка видна, и стоит в скрытой. Раньше сравнивали только
 * с «suspended»: быстрое переключение вкладок (suspend ещё не закончился, а вкладка уже видна) и состояние
 * «interrupted» в Safari оставляли игру без звука до следующего клика, а то и насовсем.
 */
function sync() {
  if (!ctx || switching || ctx.state === 'closed') return
  const running = ctx.state === 'running'
  if (running !== hidden) {
    retries = 0
    return
  }
  switching = true
  // Safari может не завершать resume() у прерванного контекста, пока прерывание не кончится: без отсечки переход
  // «висит» вечно, и звук не возвращается до перезагрузки
  const attempt = ++attempts
  const stuck = setTimeout(() => {
    if (attempt !== attempts) return
    switching = false
    sync()
  }, 1500)
  void (hidden ? ctx.suspend() : ctx.resume())
    .catch(() => {})
    .finally(() => {
      clearTimeout(stuck)
      if (attempt !== attempts) return
      switching = false
      // за время перехода вкладку могли снова показать или скрыть
      if (ctx && (ctx.state === 'running') === hidden && retries++ < 5) setTimeout(sync, 200)
    })
}

/** Скрытая вкладка — тишина, чтобы не звучать в фоне. */
export function suspendAudio(isHidden: boolean) {
  const changed = hidden !== isHidden
  hidden = isHidden
  retries = 0
  if (changed && ctx) {
    // уходим — сразу ноль, возвращаемся — мягко
    const at = ctx.currentTime
    for (const [bus, gain] of [
      [sfxBus, sfxGain()],
      [musicBus, musicGain()],
    ] as const) {
      if (!bus) continue
      bus.gain.cancelScheduledValues(at)
      if (isHidden) bus.gain.setValueAtTime(0, at)
      else bus.gain.setTargetAtTime(gain, at, 0.1)
    }
  }
  sync()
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

/**
 * Звук мини-игры медогонки: низкий гул механизма и щелчки храповика — оба быстрее с оборотами (speed 0…1).
 * set — каждый кадр; stop — при закрытии окна.
 */
export function crankSound() {
  if (!ctx || !sfxBus) return { set: (_speed: number) => undefined, stop: () => undefined }
  const audio = ctx
  const osc = audio.createOscillator()
  const filter = audio.createBiquadFilter()
  const gain = audio.createGain()
  osc.type = 'sawtooth'
  filter.type = 'lowpass'
  filter.frequency.value = 380
  gain.gain.value = 0
  osc.connect(filter).connect(gain).connect(sfxBus)
  osc.start()
  let nextClick = 0
  return {
    set(speed: number) {
      const t = audio.currentTime
      osc.frequency.setTargetAtTime(48 + 110 * speed, t, 0.06)
      gain.gain.setTargetAtTime(enabled && speed > 0.03 ? 0.04 + 0.07 * speed : 0, t, 0.08)
      if (speed > 0.05 && t >= nextClick) {
        noise(0.025, 0.04 + 0.07 * speed, 2200 + 1200 * speed)
        nextClick = t + 1 / (3 + 17 * speed)
      }
    },
    stop() {
      gain.gain.setTargetAtTime(0, audio.currentTime, 0.05)
      osc.stop(audio.currentTime + 0.3)
    },
  }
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

const GLADE_SOUND = { 3: 'common', 4: 'rare', 5: 'legend' } as const

export const sfx = {
  /** Короткое завершение цели; проигрывается только при переходе карточки в done. */
  quest: () => sample('quest', 0.55) || [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'sine', 0.08, 0, i * 0.09)),
  /** Собрал мёд: звон монет, выше — если монет много. */
  coins: (amount: number) => {
    if (sample('harvest', 0.55)) return
    const n = Math.min(4, 1 + Math.floor(amount / 15))
    for (let i = 0; i < n; i++) tone(988 + i * 131, 0.12, 'triangle', 0.16, 0, i * 0.055)
  },
  /** Нажатие кнопки: короткий деревянный «тук» — щелчок с призвуком. */
  click: () => {
    if (sample('click', 0.25, 0.08)) return
    tone(900, 0.06, 'triangle', 0.08, -450)
    noise(0.03, 0.04, 3200)
  },
  /** Монета долетела до счёта: короткий металлический «дзынь», каждый раз чуть другой высоты. */
  coinClink: () => {
    if (sample('coin', 0.3, 0.06)) return
    // Аркадный «динь-дилинь»: две ноты вверх (B5 → E6), лёгкий разброс высоты.
    const k = 0.97 + Math.random() * 0.06
    tone(988 * k, 0.07, 'square', 0.025)
    tone(1319 * k, 0.18, 'square', 0.025, 0, 0.065)
  },
  /** Полив: плеск и капли. */
  splash: () => {
    if (sample('splash', 0.6)) return
    noise(0.3, 0.14, 1400)
    tone(880, 0.07, 'sine', 0.12, -300, 0.08)
    tone(1046, 0.06, 'sine', 0.1, -350, 0.16)
  },
  /** Новая пчела: короткое восходящее «вжжик». */
  bee: () => {
    if (sample('bee', 0.45)) return
    tone(330, 0.18, 'sawtooth', 0.05, 220)
    tone(660, 0.1, 'triangle', 0.14, 0, 0.12)
  },
  /** Постройка: мягкий «тук» и аккорд. */
  build: () => {
    if (sample('build', 0.8)) return
    tone(196, 0.12, 'sine', 0.3, -60)
    tone(523, 0.14, 'triangle', 0.14, 0, 0.08)
    tone(659, 0.16, 'triangle', 0.12, 0, 0.14)
  },
  /** Открыто достижение: звонкий колокольчик из двух аккордов. */
  achievement: () => {
    if (sample('achievement', 0.7, 0)) return
    ;[784, 988, 1175].forEach((f) => tone(f, 0.35, 'sine', 0.07))
    ;[1047, 1319, 1568].forEach((f) => tone(f, 0.5, 'sine', 0.07, 0, 0.16))
  },
  /** Открыт участок: восходящее арпеджио. */
  expand: () =>
    sample('expand', 0.6, 0) ||
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.16, 0, i * 0.08)),
  /** Баночка мёда долетела до большой банки: короткий «блоп» лопнувшего пузырька, каждый раз чуть другой высоты. */
  // баночки одной партии долетают пачкой — один звук на партию, не на каждую
  jarDrop: limited(400, () => {
    const k = 0.95 + Math.random() * 0.1
    tone(260 * k, 0.09, 'sine', 0.28, 520)
    tone(700 * k, 0.04, 'sine', 0.05, 200, 0.05)
  }),
  /** В улье готов мёд — тихий «блик», не чаще раза в 1.5 с. */
  comb: limited(1500, () => tone(1318, 0.09, 'sine', 0.06)),
  /** Фестиваль: весёлая мелодия на ~4 с с басом и хлопушками. */
  festival: () => {
    if (sample('festival', 0.7, 0)) return
    const beat = 0.18
    const melody = [392, 523, 659, 784, 659, 523, 587, 698, 880, 698, 587, 494, 523, 659, 784, 1047]
    melody.forEach((f, i) => tone(f, i === melody.length - 1 ? 0.9 : beat * 0.9, 'triangle', 0.13, 0, i * beat))
    const bass = [131, 196, 131, 196, 147, 220, 98, 196, 131]
    bass.forEach((f, i) => tone(f, beat * 1.8, 'sine', 0.22, 0, i * beat * 2))
    for (const at of [0, 0.72, 1.44, 2.16, 2.88]) setTimeout(() => noise(0.12, 0.12, 2600), at * 1000)
    ;[1047, 1319, 1568].forEach((f, i) => tone(f, 0.12, 'sine', 0.06, 0, 2.9 + i * 0.06))
  },
  /** Финал «Большой банки» и «Воскового шедевра»: арфа с колокольчиками; без записи — праздничная мелодия. */
  finale: () => sample('finale', 0.7, 0) || sfx.festival(),
  /** Залп конфетти (этап, отметка, банка полна): радостные колокольчики вверх; без записи — арпеджио. */
  confetti: () => sample('confetti', 0.7, 0) || sfx.expand(),
  /** Отказ: глухой короткий звук. */
  error: () => sample('error', 0.6) || tone(160, 0.14, 'sine', 0.2, -40),
  // Гости — запись или короткий синтез; покупатель и лавка — только запись.
  /** Пойман котик-пчёлка. */
  cat: () => sample('cat', 0.55, 0.06) || tone(988, 0.12, 'triangle', 0.16),
  /** Пойман дикий рой. */
  swarm: () => sample('swarm', 0.55) || tone(330, 0.3, 'sawtooth', 0.05, 220),
  /** Собрана золотая сота. */
  goldenComb: () => sample('golden-comb', 0.75, 0) || [1047, 1319, 1568].forEach((f) => tone(f, 0.4, 'sine', 0.07)),
  /** Покупатель машет пасечнику. */
  greet: () => void sample('greet', 0.35, 0.05),
  /** Посылка перешла из рук в руки. */
  parcel: () => void sample('parcel', 0.5),
  /** Пасечник присел на лавку. */
  bench: () => void sample('bench', 0.4),
  /** Поляна: билет брошен в цветок, нарастающее волшебство до появления пчелы. */
  gladeSummon: () => void sample('glade-summon', 0.45, 0),
  /** Поляна: прилетела пчела, звук по редкости. */
  gladeBee: (star: 3 | 4 | 5) => void sample(`glade-${GLADE_SOUND[star]}`, star === 5 ? 0.7 : 0.55, 0),
  /** Поляна: билет куплен за янтарь. */
  gladeTicket: () => void sample('glade-ticket', 0.5),
}
