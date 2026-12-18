import { describe, expect, it } from 'vitest'
import raw from '../../assets/blender/farm-layers/manifest.json'
import {
  availableFarmPack,
  farmCamera,
  farmGeometry,
  farmStartView,
  hiveModel,
  parseFarmManifest,
  point3,
} from './farm'
import { flightLegPose, flightPose, project } from './flight'
import { productionBeePose } from './production'
import { createBlenderProduction, buildBlenderHive } from '../../services/blender-production'

const valid = () => structuredClone(raw)
it('переносит лавандовые постройки и их слои за мост только в плейтесте', () => {
  const campaign = availableFarmPack()!
  const valley = availableFarmPack('lavender-valley')!
  const frame = farmCamera(valley.manifest)
  for (const id of ['hive_3', 'bed_lavender_5', 'bed_lavender_6']) {
    const original = campaign.manifest.objects.find((object) => object.id === id)!
    const moved = valley.manifest.objects.find((object) => object.id === id)!
    const anchor = project(point3(moved.anchor.world), frame)
    expect(original.anchor.pixel[1]).toBeLessThan(frame.height)
    expect(anchor.y).toBeGreaterThan(frame.height)
    expect(moved.anchor.pixel).toEqual([anchor.x, anchor.y])
    const layer = valley.objects.find((object) => object.id === id)!
    const offset = valley.offsets.get(layer.image)!
    const old = campaign.offsets.get(layer.image)!
    // положения видов округлены до пикселя
    expect(Math.abs(offset[1] - old[1] - (anchor.y - original.anchor.pixel[1]))).toBeLessThanOrEqual(1)
  }
})

describe('farm chapter one', () => {
  it('resolves the exported objects of all five chapters and preserves future metadata without displaying it', () => {
    const value = valid(),
      before = structuredClone(value),
      m = parseFarmManifest(value),
      pack = availableFarmPack()!
    expect(value).toEqual(before)
    expect(m.objects).toHaveLength(18)
    // долина: по улью на место и клумба каждого сорта на место — копии слоёв двора
    const valley = pack.objects.filter((o) => o.id!.startsWith('v_'))
    expect(valley).toHaveLength(6 + 6 * 3)
    expect(valley.every((o) => /#v_g[34]_/.test(o.image) && pack.offsets.has(o.image))).toBe(true)
    expect(
      pack.objects
        .filter((o) => !o.id!.startsWith('v_'))
        .map((o) => o.id)
        .sort(),
    ).toEqual(
      [
        'bed_clover_1',
        'bed_clover_2',
        'bed_lavender_5',
        'bed_lavender_6',
        'hive_1',
        'hive_2',
        'hive_3',
        'well',
        'hive_4',
        'bed_buckwheat_7',
        'bed_buckwheat_8',
        'extractor',
        'shop',
        'festival',
        // воскоплавка акта 2 — своё место в долине
        'melter',
      ].sort(),
    )
    expect(
      [pack.ground, ...pack.water, pack.atlas, ...pack.objects.flatMap((o) => [o.image, o.shadow])].every(Boolean),
    ).toBe(true)
    expect(pack.objects.every((o) => o.offset.x === 0 && o.offset.y === 0)).toBe(true)
  })
  it('uses actual anchors, two entrances, a clover bed and the start camera rectangle', () => {
    const m = parseFarmManifest(valid()),
      g = farmGeometry(m),
      camera = farmCamera(m)
    expect(g.startRect).toEqual([479, 0, 1574, 885])
    for (const object of m.objects) {
      const p = project(point3(object.anchor.world), camera)
      expect(Math.hypot(p.x - object.anchor.pixel[0], p.y - object.anchor.pixel[1])).toBeLessThan(0.2)
    }
    expect(g.entrances[0]).not.toEqual(g.entrances[1])
    expect((96 * m.camera.pixels_per_meter) / m.bee.pixels_per_meter).toBeCloseTo(35.955, 3)
    for (const p of g.pickingPoints) {
      expect(Math.abs(p.x - g.flower.x)).toBeLessThan(0.7)
      expect(Math.abs(p.y - g.flower.y)).toBeLessThan(0.5)
      expect(p.z).toBeGreaterThan(0.34)
    }
  })
  it('fills the initial viewport on tall and wide displays without blank map margins', () => {
    const m = parseFarmManifest(valid())
    for (const [w, h] of [
      [856, 1283],
      [1114, 838],
      [390, 460],
    ]) {
      const view = farmStartView(m.views.start.rect_px, w!, h!, m)
      expect(m.width * view.scale).toBeGreaterThanOrEqual(w!)
      expect(m.height * view.scale + 1e-9).toBeGreaterThanOrEqual(h!)
    }
  })
  it('flies to the new clover patch and returns to the correct entrance along the same route', () => {
    const m = parseFarmManifest(valid()),
      g = farmGeometry(m)
    for (const index of [0, 1])
      for (let slot = 0; slot < 5; slot++) {
        const entrance = g.entrances[index]!,
          departure = g.departures[index]!,
          target = g.pickingPoints[slot]!
        expect(flightLegPose(0, false, target, slot - 2, entrance, departure).position).toEqual(entrance)
        expect(flightLegPose(1, false, target, slot - 2, entrance, departure).position).toEqual(target)
        for (let n = 0; n <= 100; n++) {
          const p = flightLegPose(n / 100, false, target, slot - 2, entrance, departure).position
          const back = flightLegPose(1 - n / 100, true, target, slot - 2, entrance, departure).position
          expect(p.x).toBeCloseTo(back.x, 10)
          expect(p.y).toBeCloseTo(back.y, 10)
          expect(p.z).toBeCloseTo(back.z, 10)
          const other = index ? g.first : g.second
          expect(Math.abs(p.x - other.x) > 0.67 || Math.abs(p.y - other.y) > 0.74).toBe(true)
        }
      }
    for (const t of [0.8, 4.3, 7.3, 10.8, 12]) {
      const a = flightPose(t - 1e-6, g.entrances[0], g.target, g.departures[0]),
        b = flightPose(t + 1e-6, g.entrances[0], g.target, g.departures[0])
      expect(
        Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z),
      ).toBeLessThan(1e-4)
    }
  })
  it('projects a collecting production bee over clover, not the legacy lavender coordinates', () => {
    const session = createBlenderProduction(),
      g = farmGeometry(parseFarmManifest(valid())),
      hive = session.game.hives[0]!,
      flower = session.game.flowers[0]!,
      bee = session.game.bees[0]!
    const before = structuredClone(session.game)
    const pose = productionBeePose(
      { ...bee, state: 'Collecting', progress: 0, targetFlowerId: flower.id },
      hive,
      flower,
      0,
      { flowerId: flower.id, slot: 2, active: true },
      g.entrances[0],
      g.departures[0],
      g.pickingPoints,
      g.target,
    )
    expect(pose.position).toEqual(g.pickingPoints[2])
    expect(session.game).toEqual(before)
    expect(hive.variety).toBe('clover')
    expect(flower.variety).toBe('clover')
    expect(buildBlenderHive(session).ok).toBe(true)
    expect(session.game.hives[1]!.variety).toBe('clover')
  })
  it('rejects invalid camera, bad views, missing layers, duplicate ids and incompatible atlas', () => {
    const mutations: ((m: typeof raw) => void)[] = [
      (m) => {
        m.camera.right[0] = -1
      },
      (m) => {
        m.camera.pixels_per_meter = 120
      },
      (m) => {
        m.views.start.rect_px[0] = -1
      },
      (m) => {
        m.views.start.rect_px[2] = 3000
      },
      (m) => {
        m.objects[6]!.exported = false
      },
      (m) => {
        m.objects[7]!.image = '../other.png'
      },
      (m) => {
        m.objects[7]!.id = 'hive_1'
      },
      (m) => {
        m.objects[6]!.entrance!.pixel[0] = 0
      },
      (m) => {
        m.water.foam = ''
      },
      (m) => {
        m.bee.scale_to_scene = 1
      },
      (m) => {
        m.bee.rows.reverse()
      },
    ]
    for (const mutate of mutations) {
      const m = valid()
      mutate(m)
      expect(() => parseFarmManifest(m)).toThrow()
    }
  })
  it('ульи, клумбы и лавка выбирают вид по сорту и уровню', () => {
    const pack = availableFarmPack()!,
      keys = (id: string) => pack.objects.find((o) => o.id === id)!.looks.map((v) => v.key)
    const varieties = ['clover', 'lavender', 'buckwheat']
    for (const id of ['hive_1', 'hive_2', 'hive_3', 'hive_4'])
      expect(keys(id).sort()).toEqual(varieties.flatMap((v) => [1, 2, 3, 4, 5].map((l) => `${v}-${l}`)).sort())
    expect(keys('bed_clover_1').sort()).toEqual(varieties.flatMap((v) => [1, 2, 3].map((l) => `${v}-${l}`)).sort())
    expect(keys('shop')).toHaveLength(12)
    expect([1, 2, 3, 4, 5, 6].map(hiveModel)).toEqual([1, 2, 3, 4, 5, 5])
    // у каждого места свой адрес картинки: один файл стоит в разных точках карты
    const a = pack.objects.find((o) => o.id === 'hive_1')!.looks[0]!.image,
      b = pack.objects.find((o) => o.id === 'hive_2')!.looks[0]!.image
    expect(a).not.toBe(b)
    expect(pack.offsets.get(a)).not.toEqual(pack.offsets.get(b))
    expect(pack.lookSpine.bed?.skip).toContain('bed')
    expect(() =>
      parseFarmManifest({
        ...valid(),
        looks: {
          hive: { skins: { 'clover-1': { image: '../x.png', shadow: 'a.png', at: [0, 0], shadowAt: [0, 0] } } },
        },
      }),
    ).toThrow()
  })
  it('в сценарии «Большая банка» своя планировка: банка на месте колодца, грядки — клевер', () => {
    const camp = availableFarmPack()!,
      jar = availableFarmPack('jar')!,
      at = (p: typeof camp, id: string) => p.manifest.objects.find((o) => o.id === id)!
    expect(jar.ground).not.toBe(camp.ground)
    expect(Object.keys(jar.grounds)).toHaveLength(0)
    expect(at(jar, 'festival').anchor.world).toEqual(
      camp.manifest.jar_map!.objects.find((o) => o.id === 'jar')!.anchor.world,
    )
    expect(at(jar, 'well').anchor.world).not.toEqual(at(camp, 'well').anchor.world)
    for (const id of ['bed_lavender_5', 'bed_lavender_6', 'bed_buckwheat_7', 'bed_buckwheat_8']) {
      expect(at(jar, id).variety).toBe('clover')
      expect(jar.objects.find((o) => o.id === id)!.wet).toBeTruthy()
    }
    // ульи, лавка и медогонка — те же слои, что в кампании
    for (const id of ['hive_1', 'shop', 'extractor'])
      expect(jar.objects.find((o) => o.id === id)!.image).toBe(camp.objects.find((o) => o.id === id)!.image)
    expect(() => parseFarmManifest({ ...valid(), jar_map: { ...valid().jar_map, ground: '../x.png' } })).toThrow()
  })
})
