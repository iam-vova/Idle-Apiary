import { workRate } from '../../game/systems/glade'
import type { Bee, FlowerBed, GameState, Hive } from '../../game/model/state'
import { beeStateDuration } from '../../game/systems/simulation'
import { directionRow, flightLegPose, flightPose, FLOWER, ENTRANCE, type Point3 } from './flight'

// Five picking places fit the maximum existing bed capacity. Spacing is calibrated in the
// orthographic projection: adjacent bees no longer share one flower tip or one altitude.
export const PICKING_POINTS: readonly Point3[] = [
  { x: 1.55, y: -0.7, z: 0.91 },
  { x: 1.95, y: -0.7, z: 0.93 },
  { x: 2.35, y: -0.66, z: 0.96 },
  { x: 1.65, y: -0.12, z: 1.04 },
  { x: 2.2, y: -0.1, z: 1.06 },
]
export interface BeeVisualRoute {
  flowerId: number
  slot: number
  active: boolean
}

/** Visual reservations are independent from economic reservations and never mutate GameState. */
export function syncBeeVisualRoutes(game: GameState, routes: Map<number, BeeVisualRoute>) {
  const living = new Set(game.bees.map((b) => b.id))
  for (const id of routes.keys()) if (!living.has(id)) routes.delete(id)
  const used = new Map<number, Set<number>>()
  const pending: Bee[] = []
  const active = (bee: Bee) =>
    (bee.state === 'FlyingToFlower' || bee.state === 'Collecting') && bee.targetFlowerId !== null
  // Preserve existing collectors first. A returning bee keeps its reverse path but releases its spot.
  for (const bee of game.bees) {
    const route = routes.get(bee.id)
    if (!active(bee)) {
      if (route) route.active = false
      continue
    }
    const slots = used.get(bee.targetFlowerId!) ?? new Set<number>()
    used.set(bee.targetFlowerId!, slots)
    if (route?.active && route.flowerId === bee.targetFlowerId && !slots.has(route.slot)) slots.add(route.slot)
    else pending.push(bee)
  }
  for (const bee of pending) {
    const slots = used.get(bee.targetFlowerId!)!
    const slot = PICKING_POINTS.findIndex((_, index) => !slots.has(index))
    if (slot < 0) continue // Core invariants limit one bed to at most five reservations.
    slots.add(slot)
    routes.set(bee.id, { flowerId: bee.targetFlowerId!, slot, active: true })
  }
}

/** Read-only projection of actual bee phases. The demo's 12-second loop does not drive production. */
export function productionBeePose(
  bee: Bee,
  hive: Hive,
  flower: FlowerBed | undefined,
  interpolation = 0,
  route?: BeeVisualRoute,
  entrance = ENTRANCE,
  departure?: Point3,
  pickingPoints: readonly Point3[] = PICKING_POINTS,
  flowerTarget = FLOWER,
) {
  if (bee.state === 'Idle' || ((bee.state === 'Collecting' || bee.state === 'FlyingToFlower') && !flower))
    return flightPose(0, entrance)
  const duration = beeStateDuration(bee, hive, flower)
  const progress = Math.max(
    0,
    Math.min(1, (bee.progress + Math.max(0, interpolation) * workRate(bee, hive)) / Math.max(duration, 1e-9)),
  )
  const phase = bee.state === 'FlyingToFlower' ? 'outbound' : bee.state === 'Collecting' ? 'collecting' : 'returning'
  // Small visual offsets spread simultaneous departures/landings at the common entrance.
  // Core progress and delivery times remain untouched; every visible path is continuous.
  const offset = (route?.slot ?? 0) * 0.035
  const visualProgress = Math.max(
    0,
    Math.min(
      1,
      phase === 'outbound'
        ? (progress - offset) / (1 - offset)
        : phase === 'returning'
          ? progress / (1 - offset)
          : progress,
    ),
  )
  const time =
    phase === 'outbound'
      ? 0.8 + visualProgress * 3.5
      : phase === 'collecting'
        ? 4.3 + progress * 3
        : 7.3 + visualProgress * 3.5
  const pose = flightPose(time, entrance)
  const target = route ? (pickingPoints[route.slot] ?? flowerTarget) : flowerTarget
  const lane = route ? route.slot - 2 : 0
  if (phase === 'collecting') {
    pose.position = {
      x: target.x + (pose.position.x - FLOWER.x) * 0.2,
      y: target.y + (pose.position.y - FLOWER.y) * 0.2,
      z: target.z + (pose.position.z - FLOWER.z) * 0.2,
    }
    pose.heading +=
      flightLegPose(1, false, target, lane, entrance, departure).heading -
      flightLegPose(1, false, FLOWER, 0, entrance).heading
  } else {
    const leg = flightLegPose(visualProgress, phase === 'returning', target, lane, entrance, departure)
    pose.position = leg.position
    pose.heading = leg.heading
  }
  return { ...pose, direction: directionRow(pose.heading), phase }
}
