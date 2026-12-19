import raw from '../assets/blender/farm-layers/manifest.json'
import type { Point } from '../game/model/state'
import type { HomesteadMap } from '../game/slice/map'
import {
  LAVENDER_VALLEY_ANCHORS,
  LAVENDER_VALLEY_ROAD,
  type LavenderValleyBuilding,
} from '../game/world/lavender-valley'

/** Metres ×100, independent from screen projection; original keeper speeds become 1.25 m/s. */
export function createBlenderWorld(lavenderValley = false): HomesteadMap {
  const point = (p: readonly number[]): Point => ({ x: p[0]! * 100, y: p[1]! * 100 })
  const access = (id: string) => {
    const object = raw.objects.find((o) => o.id === id)!
    const target = lavenderValley ? LAVENDER_VALLEY_ANCHORS[id as LavenderValleyBuilding] : undefined
    if (!target) return point(object.access.world)
    return point([
      object.access.world[0]! + target[0] - object.anchor.world[0]!,
      object.access.world[1]! + target[1] - object.anchor.world[1]!,
    ])
  }
  const landmarks = {
    home: point(raw.points.cottage_door_ground.world),
    board: access('board'),
    entrance: point(raw.points.bridge_far.world),
    stall: access('shop'),
  }
  const sites = {
    'g0:h1': access('hive_1'),
    'g0:h2': access('hive_2'),
    'g0:f1': access('bed_clover_1'),
    // Глава 4: вторая клумба клевера, лаванда за домом и третий улей во втором ряду пасеки.
    'g0:f2': access('bed_clover_2'),
    // клеверный сад у колодца: 3-я и 4-я клумбы
    'g0:f3': access('bed_clover_3'),
    'g0:f4': access('bed_clover_4'),
    'g1:f1': access('bed_lavender_5'),
    'g1:f2': access('bed_lavender_6'),
    'g1:h1': access('hive_3'),
    'g0:s1': access('shop'),
  }
  const roads = raw.paths.filter((p) => p.chapter === 1).map((p) => p.world.map(point))
  // Grass approaches in chapter one: bypass the hive walls before entering the front aisle.
  roads.push([point([-0.6, 0.4]), point([-1.7, -2.7]), sites['g0:h1'], sites['g0:h2']])
  roads.push([point([-0.7, 2.6]), point([0.3, 1.4]), sites['g0:f1']])
  roads.push([point([5.4, 0.3]), point([6.2, -0.25]), landmarks.board])
  // Тупиковые подходы к местам главы 4: существующие маршруты они не сокращают.
  roads.push([point([2.5, 0.45]), sites['g0:f2']])
  // в сад у колодца — между первой клумбой и колодцем, за колодцем к обеим дальним клумбам
  roads.push([point([2.5, 0.45]), point([2.0, 1.4]), point([2.0, 4.45]), sites['g0:f3']])
  roads.push([point([2.0, 4.45]), sites['g0:f4']])
  if (lavenderValley) {
    const [junction, aisle] = LAVENDER_VALLEY_ROAD.map(point)
    roads.push([junction!, aisle!, sites['g1:h1']], [junction!, sites['g1:f1']], [junction!, sites['g1:f2']])
  } else {
    roads.push([point([-0.7, 2.6]), point([-0.6, 5.0]), point([-0.6, 7.0]), sites['g1:f1']])
    roads.push([point([-0.6, 0.4]), point([-0.6, -2.5]), point([-0.7, -4.95]), sites['g1:h1']])
    roads.push([point([-0.6, 7.0]), sites['g1:f2']])
  }
  const nodes: Point[] = [],
    edges: [number, number][] = []
  const index = (p: Point) => {
    let i = nodes.findIndex((n) => Math.hypot(n.x - p.x, n.y - p.y) < 0.01)
    if (i < 0) {
      i = nodes.length
      nodes.push(p)
    }
    return i
  }
  for (const road of roads) for (let i = 1; i < road.length; i++) edges.push([index(road[i - 1]!), index(road[i]!)])
  return { landmarks, sites, nodes, edges, approachOffset: 0 }
}
