// ВРЕМЕННО: превью посылки, удалить
import { buyerSpines, keeperSpine } from './src/rendering/spine/assets'
import { borrowSlot, drawSkeleton } from './src/rendering/spine/skeleton'
const off: Record<string, { x: number; y: number }> = JSON.parse(new URLSearchParams(location.search).get('o') ?? 'null') ?? {
  E: { x: 25, y: 0 }, SE: { x: 20, y: -8 }, S: { x: 0, y: -10 }, SW: { x: -20, y: -8 },
  W: { x: -25, y: 0 }, NW: { x: -15, y: 5 }, N: { x: 0, y: 8 }, NE: { x: 15, y: 5 },
}
const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
const img = (u: string) => new Promise<HTMLImageElement>((r) => { const i = new Image(); i.onload = () => r(i); i.src = u })
const only = new URLSearchParams(location.search).get('b')
const list = only ? buyerSpines.filter((b) => b.name === only) : buyerSpines
const kd = await keeperSpine.load(), ki = await img(keeperSpine.page)
const c = document.getElementById('c') as HTMLCanvasElement
const W = 150, H = 200
c.width = W * 8; c.height = H * (list.length + 1)
const ctx = c.getContext('2d')!
dirs.forEach((d, i) => drawSkeleton(ctx, kd, ki, `parcel-${d}`, 0.2, { x: W * i + W / 2, y: H - 15, scale: 0.4 }, new Set(), d))
let row = 1
for (const b of list) {
  const [bd, bi] = await Promise.all([b.load(), img(b.page)])
  borrowSlot(bd, kd, 'parcel', ki, off)
  dirs.forEach((d, i) => drawSkeleton(ctx, bd, bi, `carry-${d}`, 0.2, { x: W * i + W / 2, y: H * row + H - 15, scale: 0.4 }, new Set(), d))
  row++
}
;(window as any).done = true
