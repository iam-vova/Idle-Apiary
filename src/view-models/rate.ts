// Скорость «мёда в минуту» по живой игре: скользящее окно в минуту, один замер в секунду.

export function createRateMeter(windowMs = 60_000) {
  const samples: { t: number; value: number }[] = []
  let rate = 0
  return {
    /** value — растущий счётчик (stats.honeyProduced); возвращает прирост в минуту. */
    sample(now: number, value: number): number {
      const last = samples[samples.length - 1]
      if (last && now - last.t < 1000) return rate
      samples.push({ t: now, value })
      while (samples.length > 1 && now - samples[0]!.t > windowMs) samples.shift()
      const first = samples[0]!
      const minutes = (now - first.t) / 60_000
      return (rate = minutes > 0 ? (value - first.value) / minutes : 0)
    },
    /** После офлайн-догона: скачок за время отсутствия — не скорость. */
    reset() {
      samples.length = 0
      rate = 0
    },
  }
}
