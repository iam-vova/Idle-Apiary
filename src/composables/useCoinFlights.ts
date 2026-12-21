import { onBeforeUnmount, ref, type Ref } from 'vue'

interface Point {
  x: number
  y: number
}
export interface CoinFlight extends Point {
  id: number
  dx: number
  dy: number
  delay: number
  /** Без звука при прилёте: фоновые доходы (лавка продаёт сама) не звенят. */
  quiet?: boolean
  /** Сколько добавляет счётчику эта монета, когда долетает. */
  value: number
}
/** Полёт монеты занимает меньше; позже — засчитываем без анимации. */
const LANDED_BY_MS = 2000

export interface CoinGain extends Point {
  id: number
  amount: number
}

/**
 * Монеты (или мёд) летят от места, где появились, к плашке — вместо текстовых уведомлений.
 * Координаты считаются внутри `host`; `plate` — плашка, куда прилетают (или точка внутри `host`, например банка
 * на карте); `inset` — где на плашке значок, от левого края.
 */
export function useCoinFlights(
  host: Readonly<Ref<HTMLElement | undefined>>,
  plate: Readonly<Ref<HTMLElement | undefined>> | (() => Point | null),
  inset = 23,
  /** Каждая долетевшая монета (звук). */
  onLand?: () => void,
) {
  const flights = ref<CoinFlight[]>([])
  const gains = ref<CoinGain[]>([])
  const pulse = ref(false)
  /** Ещё в полёте: счётчик показывает сумму без них и прибавляет по мере прилёта монет. */
  const pending = ref(0)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  let nextId = 0
  let pulseTimer: ReturnType<typeof setTimeout> | undefined

  function fly(from: Point, amount: number, quiet = false) {
    if (amount <= 0) return
    const gain = ++nextId
    gains.value = [...gains.value, { id: gain, ...from, amount }]
    setTimeout(() => {
      gains.value = gains.value.filter((g) => g.id !== gain)
    }, 1100)

    const root = host.value?.getBoundingClientRect()
    const target = typeof plate === 'function' ? null : plate.value?.getBoundingClientRect()
    const to =
      typeof plate === 'function'
        ? plate()
        : target && root
          ? { x: target.left - root.left + inset, y: target.top - root.top + target.height / 2 }
          : null
    if (calm || !to) return
    const count = Math.min(8, Math.max(3, Math.ceil(amount / 3)))
    // сумма делится между монетами целыми частями: последняя добирает остаток
    const share = Math.floor(amount / count)
    const coins = Array.from({ length: count }, (_, i) => {
      const x = from.x + ((i % 3) - 1) * 14
      const y = from.y - Math.floor(i / 3) * 10
      const value = i === count - 1 ? amount - share * (count - 1) : share
      return { id: ++nextId, x, y, dx: to.x - x, dy: to.y - y, delay: i * 60, quiet, value }
    })
    flights.value = [...flights.value, ...coins]
    pending.value += amount
    // страховка: если анимация не закончилась (вкладка скрыта, элемент пропал) — монеты всё равно засчитываются
    const ids = new Set(coins.map((c) => c.id))
    setTimeout(
      () => {
        for (const c of flights.value) if (ids.has(c.id)) land(c.id, true)
      },
      LANDED_BY_MS + count * 60,
    )

    clearTimeout(pulseTimer)
    pulseTimer = setTimeout(() => {
      pulse.value = true
      setTimeout(() => (pulse.value = false), 450)
    }, 650)
  }

  /** Монеты из центра элемента, например от нажатой кнопки. */
  function flyFrom(element: HTMLElement, amount: number) {
    const box = element.getBoundingClientRect()
    const root = host.value?.getBoundingClientRect()
    if (root) fly({ x: box.left - root.left + box.width / 2, y: box.top - root.top + box.height / 2 }, amount)
  }

  const land = (id: number, silent = false) => {
    const coin = flights.value.find((c) => c.id === id)
    if (!coin) return
    flights.value = flights.value.filter((c) => c.id !== id)
    pending.value = Math.max(0, pending.value - coin.value)
    if (!coin.quiet && !silent) onLand?.()
  }

  onBeforeUnmount(() => clearTimeout(pulseTimer))
  return { flights, gains, pulse, pending, fly, flyFrom, land }
}
