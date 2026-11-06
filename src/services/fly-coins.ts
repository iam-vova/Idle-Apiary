import { ICON } from '../assets/icons'

// Монетки летят из точки экрана в счётчик монет: доход виден, а не просто меняется число.
// target — куда лететь (чип монет), onArrive — счётчик «подпрыгивает» на каждую монетку.

export function flyCoins(fromX: number, fromY: number, count: number, target: HTMLElement | undefined, onArrive: () => void) {
  const to = target?.getBoundingClientRect()
  if (!to) return
  const tx = to.left + 18, ty = to.top + to.height / 2
  for (let i = 0; i < count; i++) {
    const coin = document.createElement('img')
    coin.src = ICON.coin
    coin.className = 'pixel-img fly-coin'
    const sx = fromX + (Math.random() - 0.5) * 30, sy = fromY + (Math.random() - 0.5) * 16
    coin.style.transform = `translate(${sx}px, ${sy}px)`
    document.body.appendChild(coin)
    const delay = i * 55
    setTimeout(() => {
      coin.style.transition = 'transform 0.55s cubic-bezier(.55,-0.25,.75,.7), opacity 0.55s ease-in'
      coin.style.transform = `translate(${tx}px, ${ty}px) scale(0.7)`
    }, 30 + delay)
    setTimeout(() => {
      coin.remove()
      onArrive()
    }, 600 + delay)
  }
}

/** Сколько монеток пускать: больше дохода — больше монеток, но не рой. */
export const coinCount = (amount: number, per: number, base = 2) => Math.min(8, base + Math.floor(amount / per))
