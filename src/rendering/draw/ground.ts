import { Texture } from 'pixi.js'

// Трава — бесшовная пиксельная текстура 64×64 (2×2 клетки): мягкие пятна трёх тонов и редкие травинки.
// Рисуется кодом, а не генерацией: тайлсеты PixelLab нельзя скачать в этой среде, а траве нужна только фактура.

const SIZE = 64
const TONES = ['#86b443', '#92bf4a', '#a2c953'] // тени → свет, в тон спрайтам PixelLab
const BLADE = '#5e8f2e'
const BLADE_TIP = '#c4d96a'

const rand = (x: number, y: number, s = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453
  return n - Math.floor(n)
}

/** Значение шума по сетке step с заворачиванием — края совпадают, текстура бесшовная. */
function noise(x: number, y: number, step: number) {
  const cells = SIZE / step
  const gx = x / step, gy = y / step
  const x0 = Math.floor(gx), y0 = Math.floor(gy)
  const fx = gx - x0, fy = gy - y0
  const v = (cx: number, cy: number) => rand(((cx % cells) + cells) % cells, ((cy % cells) + cells) % cells, step)
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const top = v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx
  const bottom = v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx
  return top * (1 - sy) + bottom * sy
}

let grass: Texture | null = null

export function grassTexture(): Texture {
  if (grass) return grass
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = noise(x, y, 16) * 0.65 + noise(x, y, 8) * 0.35 + (rand(x, y, 9) - 0.5) * 0.1
      ctx.fillStyle = TONES[n < 0.42 ? 0 : n < 0.6 ? 1 : 2]!
      ctx.fillRect(x, y, 1, 1)
    }
  }
  // травинки: «v» из двух пикселей и светлый кончик
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(rand(i, 1, 3) * SIZE), y = Math.floor(rand(i, 2, 3) * SIZE)
    const px = (dx: number, dy: number, color: string) => {
      ctx.fillStyle = color
      ctx.fillRect((x + dx + SIZE) % SIZE, (y + dy + SIZE) % SIZE, 1, 1)
    }
    px(0, 0, BLADE); px(0, -1, BLADE); px(-1, -1, BLADE); px(1, -2, BLADE)
    px(0, -2, BLADE_TIP); px(-1, -2, BLADE_TIP)
  }
  grass = Texture.from(canvas)
  grass.source.scaleMode = 'nearest'
  return grass
}
