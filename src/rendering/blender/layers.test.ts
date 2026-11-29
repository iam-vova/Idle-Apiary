import { describe, expect, it } from 'vitest'
import { availableLayerPack, BOARD_POSITION, layerOffset, parseLayerManifest } from './layers'
import { groundShadow, project } from './flight'

const valid = () => ({ version: 1, width: 1200, height: 900, camera: { ortho: 5.6, elevation: 35, azimuth: 45, center: [1.05, -.55, .43] }, ground: 'ground.png', objects: [{ kind: 'hive', image: 'hive.png', shadow: 'hive-shadow.png' }, { kind: 'flower', image: 'flower.png', shadow: 'flower-shadow.png' }] })
describe('registered Blender layers', () => {
  it('accepts the common frame and source camera without mutating the manifest', () => {
    const manifest = valid(), before = structuredClone(manifest)
    expect(parseLayerManifest(manifest)).toEqual(before)
    expect(manifest).toEqual(before)
  })
  it.each(['width', 'height'] as const)('rejects mismatched %s instead of silently stretching layers', key => {
    const manifest = valid(); manifest[key] = 512
    expect(() => parseLayerManifest(manifest)).toThrow()
  })
  it('rejects a different camera, duplicate object and external file path', () => {
    const camera = valid(); camera.camera.center[0] = 2
    expect(() => parseLayerManifest(camera)).toThrow(/Камера/)
    const duplicate = valid(); duplicate.objects[1]!.kind = 'hive'
    expect(() => parseLayerManifest(duplicate)).toThrow()
    const path = valid(); path.ground = '../other.png'
    expect(() => parseLayerManifest(path)).toThrow()
  })
  it('keeps the current scene available before the first successful export', () => {
    // This checkout can legitimately have no layer pack. If installed, it must resolve completely.
    const pack = availableLayerPack()
    if (pack) { expect(pack.objects.map(o => o.kind)).toEqual(expect.arrayContaining(['flower', 'hive'])); expect(pack.objects.length).toBeLessThanOrEqual(3) }
    else expect(pack).toBeNull()
  })
  it('accepts an optional board while retaining the original required layers', () => {
    const manifest = valid()
    manifest.objects.push({ kind: 'board', image: 'board.png', shadow: 'board-shadow.png' })
    expect(parseLayerManifest(manifest).objects.map(o => o.kind)).toEqual(['hive', 'flower', 'board'])
    manifest.objects = manifest.objects.filter(o => o.kind !== 'flower')
    expect(() => parseLayerManifest(manifest)).toThrow()
  })
  it('rejects unknown objects and repeated board layers', () => {
    const unknown = valid(); unknown.objects.push({ kind: 'mail', image: 'mail.png', shadow: 'mail-shadow.png' })
    expect(() => parseLayerManifest(unknown)).toThrow()
    const duplicate = valid(); duplicate.objects.push({ kind: 'board', image: 'board.png', shadow: 'board-shadow.png' }, { kind: 'board', image: 'board2.png', shadow: 'board2-shadow.png' })
    expect(() => parseLayerManifest(duplicate)).toThrow()
  })
  it('moves the board and its sun shadow to the same new ground position', () => {
    const source = { x: 2.1, y: -1.9, z: 0 }, offset = layerOffset({ kind: 'board', position: [source.x, source.y, 0] })
    const sourceBase = project(source), targetBase = project(BOARD_POSITION)
    expect(sourceBase.x + offset.x).toBeCloseTo(targetBase.x)
    expect(sourceBase.y + offset.y).toBeCloseTo(targetBase.y)
    const oldTop = { ...source, z: 1.16 }, newTop = { ...BOARD_POSITION, z: 1.16 }
    const oldShadow = project(groundShadow(oldTop)), newShadow = project(groundShadow(newTop))
    expect(oldShadow.x + offset.x).toBeCloseTo(newShadow.x)
    expect(oldShadow.y + offset.y).toBeCloseTo(newShadow.y)
    expect(project(oldTop).x + offset.x).toBeCloseTo(project(newTop).x)
    expect(project(oldTop).y + offset.y).toBeCloseTo(project(newTop).y)
  })
  it('keeps old exports compatible and does not move a newly positioned export twice', () => {
    expect(layerOffset({ kind: 'board' })).toEqual(layerOffset({ kind: 'board', position: [2.1, -1.9, 0] }))
    expect(layerOffset({ kind: 'board', position: [BOARD_POSITION.x, BOARD_POSITION.y, 0] })).toEqual({ x: 0, y: 0 })
    expect(layerOffset({ kind: 'flower' })).toEqual({ x: 0, y: 0 })
    expect(layerOffset({ kind: 'hive' })).toEqual({ x: 0, y: 0 })
  })
  it('rejects malformed anchors and a board raised off the flat ground plane', () => {
    for (const position of [[0, 0], [NaN, 0, 0], [Infinity, 0, 0], ['2', 0, 0], [0, 0, 1], null]) {
      const manifest = { ...valid(), objects: [...valid().objects, { kind: 'board', image: 'board.png', shadow: 'shadow.png', position }] }
      expect(() => parseLayerManifest(manifest)).toThrow(/позиция/)
    }
  })
})
