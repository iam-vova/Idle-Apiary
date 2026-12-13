/**
 * Цветокоррекция карты во всех режимах. Фон «Большой банки» прошёл апскейл и цветокоррекцию вручную
 * (теплее и насыщеннее, меньше синего); остальные фоны, постройки, грядки и банку подгоняем к нему той же
 * поправкой, подобранной по старому и новому фону: каждый цвет — линейная смесь каналов со сдвигом.
 * Строки — R, G, B на выходе: [сдвиг, ×R, ×G, ×B] в долях единицы.
 */
export type ColorGrade = readonly (readonly [number, number, number, number])[]

export const MAP_GRADE: ColorGrade = [
  [0.007, 1.1067, -0.1651, 0.0332],
  [0.0133, -0.0754, 1.0027, 0.0285],
  [0.0192, -0.0898, -0.0748, 0.9272],
]

/** Копия картинки с поправкой цвета; прозрачность не меняется. */
export function gradeImage(image: HTMLImageElement, grade: ColorGrade): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  g.drawImage(image, 0, 0)
  const data = g.getImageData(0, 0, canvas.width, canvas.height)
  gradePixels(data.data, grade)
  g.putImageData(data, 0, 0)
  return canvas
}

/** RGBA по месту; пиксели без цвета (полностью прозрачные) пропускаются. */
export function gradePixels(px: Uint8ClampedArray, grade: ColorGrade) {
  const [[r0, rr, rg, rb], [g0, gr, gg, gb], [b0, br, bg, bb]] = grade as [ColorGrade[0], ColorGrade[0], ColorGrade[0]]
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue
    const r = px[i]!,
      g = px[i + 1]!,
      b = px[i + 2]!
    px[i] = r0 * 255 + rr * r + rg * g + rb * b
    px[i + 1] = g0 * 255 + gr * r + gg * g + gb * b
    px[i + 2] = b0 * 255 + br * r + bg * g + bb * b
  }
}
