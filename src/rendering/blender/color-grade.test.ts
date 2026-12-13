import { describe, expect, it } from 'vitest'
import { JAR_MAP_GRADE, gradePixels } from './color-grade'

describe('цветокоррекция карты банки', () => {
  it('теплее: белое желтеет, синее гаснет, прозрачное не трогаем', () => {
    const px = new Uint8ClampedArray([255, 255, 255, 255, 40, 80, 200, 255, 10, 20, 30, 0])
    gradePixels(px, JAR_MAP_GRADE)
    expect(px[2]).toBeLessThan(px[0]!)
    expect(px[6]).toBeLessThan(200)
    expect([...px.slice(8)]).toEqual([10, 20, 30, 0])
  })
})
