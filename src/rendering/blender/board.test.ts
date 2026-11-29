import { expect, it } from 'vitest'
import raw from '../../assets/blender/farm-layers/manifest.json'
import { availableStandaloneBoard, boardPlacement } from './board'
import { farmGeometry, parseFarmManifest } from './farm'
import { valleyCamera } from './valley'
import { CAMERA, project } from './flight'

it('registers the free sprite and shadow to the new board anchor using physical scale', () => {
  const m = parseFarmManifest(raw), camera = valleyCamera(m), board = availableStandaloneBoard()!
  const target = farmGeometry(m).board, placement = boardPlacement(board.anchor, target, camera)
  const source = project({ x: board.anchor[0]!, y: board.anchor[1]!, z: board.anchor[2]! }, CAMERA), destination = project(target, camera)
  const scale = placement.size.width / CAMERA.width
  expect(placement.offset.x + source.x * scale).toBeCloseTo(destination.x, 10)
  expect(placement.offset.y + source.y * scale).toBeCloseTo(destination.y, 10)
  expect(scale).toBeCloseTo(100 / (1200 / 5.6) * 1.3)
  expect(board.image).toBeTruthy(); expect(board.shadow).toBeTruthy()
})
