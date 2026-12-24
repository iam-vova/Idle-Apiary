/**
 * Свой проигрыватель Spine-экспорта (JSON 4.x + .atlas) для Canvas 2D — без официальных библиотек Spine.
 * Умеет то, что есть в наших файлах: кости (сдвиг, поворот, масштаб; наследование только положения — onlyTranslation), слоты с прозрачностью и additive,
 * прямоугольные вложения из атласа, скины (вложение ищется в скине, затем в default); таймлайны rotate / translate / scale костей
 * (и раздельные по осям), alpha и смены вложения
 * слотов, линейно или ступенькой. Сетки, IK и деформация не поддерживаются — встретятся, будут пропущены.
 */

interface BoneData {
  name: string
  parent: number
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  /** От родителя — только положение (струя воска остаётся вертикальной, как бы ни наклонялся ковш). */
  onlyTranslation?: boolean
}
interface Region {
  /** Размер области в исходном атласе — от него считается размер вложения. */
  width: number
  height: number
  /** Прямоугольник на странице: у уменьшенной страницы — с учётом масштаба. */
  sx: number
  sy: number
  sw: number
  sh: number
}
interface Attachment {
  x: number
  y: number
  rotation: number
  scaleX: number
  scaleY: number
  width: number
  height: number
  region: Region
  /** Своя страница атласа — у вложения с подменённой картинкой (replaceSlot). */
  image?: CanvasImageSource
}
interface SlotData {
  name: string
  bone: number
  alpha: number
  additive: boolean
  /** Вложения слота по имени (скин default); attachment — что стоит в позе по умолчанию, null — пусто. */
  attachments: Map<string, Attachment>
  attachment: string | null
}
type Key = { time: number; a: number; b: number; stepped: boolean }
interface Animation {
  duration: number
  bones: {
    bone: number
    kind: 'rotate' | 'translate' | 'scale' | 'translatex' | 'translatey' | 'scalex' | 'scaley'
    keys: Key[]
  }[]
  slots: { slot: number; keys: Key[] }[]
  /** Смена вложения слота — ступенькой: имя или null. */
  swaps: { slot: number; keys: { time: number; name: string | null }[] }[]
  events: { time: number; name: string; value: string }[]
}
/** Поправки игры поверх клипа: вложения слотов по имени и значения костей (как setAttachment и bone.y в Spine). */
export interface Pose {
  slots?: Record<string, string | null>
  /**
   * Второе вложение слота поверх первого: с прозрачностью alpha или, если задан clipY, непрозрачно, но только ниже
   * clipY (координаты кости слота, ось вверх) — плавный подъём уровня между кадрами (мёд в банке) или непрозрачный
   * низ полупрозрачного слота (стекло банки над подставкой).
   */
  blend?: Record<string, { attachment: string; alpha: number; clipY?: number }>
  /**
   * Сдвиг вложения слота вниз (единицы скелета) с обрезом по его же неподвижному силуэту: поверхность опускается,
   * а края и дно остаются на месте (мёд в банке между кадрами уровня).
   */
  shift?: Record<string, number>
  /** Множитель прозрачности слота поверх клипа (стекло банки — сквозь него видно, что за ним). */
  alpha?: Record<string, number>
  bones?: Record<string, Partial<Record<'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY', number>>>
  /** Поправки, зависящие от позы клипа (струя тянется от носика до поверхности): после клипа и bones. */
  adjust?: (rig: PoseRig) => void
}
type LocalBone = { x: number; y: number; rotation: number; scaleX: number; scaleY: number }
/** Доступ к позе внутри Pose.adjust: кость (изменяемая), её значения по умолчанию, прозрачность и вложение слота. */
export interface PoseRig {
  bone(name: string): LocalBone
  setup(name: string): Readonly<LocalBone>
  alpha(slot: string, value: number): void
  show(slot: string, attachment: string | null): void
}
export interface SkeletonData {
  bones: BoneData[]
  slots: SlotData[]
  /** Именованные скины: свои вложения по номеру слота поверх default. */
  skins: Map<string, Map<number, Map<string, Attachment>>>
  animations: Record<string, Animation>
  /** Рамка скелета в его единицах (ось Y вверх). */
  bounds: { x: number; y: number; width: number; height: number }
}

/**
 * Области атласа по имени: формат .atlas (страница, затем «имя» и строка bounds: x,y,w,h).
 * scale — во сколько раз страница меньше исходной (уменьшенные атласы для телефонов).
 */
export function parseAtlas(text: string, scale = 1): Map<string, Region> {
  const regions = new Map<string, Region>()
  let name: string | null = null
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const colon = line.indexOf(':')
    if (colon < 0) {
      name = line
      continue
    }
    if (name && line.startsWith('bounds:')) {
      const [x, y, width, height] = line
        .slice(colon + 1)
        .split(',')
        .map(Number) as [number, number, number, number]
      regions.set(name, {
        width,
        height,
        sx: x * scale,
        sy: y * scale,
        sw: width * scale,
        sh: height * scale,
      })
    }
  }
  return regions
}

const keysOf = (list: Record<string, unknown>[], a: string, b: string | null, base: number): Key[] =>
  list.map((k) => ({
    time: Number(k.time ?? 0),
    a: Number(k[a] ?? base),
    b: b ? Number(k[b] ?? base) : 0,
    stepped: k.curve === 'stepped',
  }))

/** Разбор JSON-экспорта Spine. Неизвестное пропускается. */
export function parseSkeleton(json: any, atlas: Map<string, Region>): SkeletonData {
  const boneIndex = new Map<string, number>()
  const bones: BoneData[] = (json.bones ?? []).map((b: any, i: number) => {
    boneIndex.set(b.name, i)
    return {
      name: b.name,
      parent: b.parent ? boneIndex.get(b.parent)! : -1,
      x: b.x ?? 0,
      y: b.y ?? 0,
      rotation: b.rotation ?? 0,
      scaleX: b.scaleX ?? 1,
      scaleY: b.scaleY ?? 1,
      ...(b.inherit === 'onlyTranslation' ? { onlyTranslation: true } : {}),
    }
  })
  const skin = (json.skins ?? []).find((s: any) => s.name === 'default')?.attachments ?? {}
  const attachmentsOf = (list: Record<string, any>) => {
    const out = new Map<string, Attachment>()
    for (const [name, a] of Object.entries<any>(list)) {
      const region = (a.type ?? 'region') === 'region' ? atlas.get(a.path ?? name) : undefined
      if (region)
        out.set(name, {
          x: a.x ?? 0,
          y: a.y ?? 0,
          rotation: a.rotation ?? 0,
          scaleX: a.scaleX ?? 1,
          scaleY: a.scaleY ?? 1,
          width: a.width ?? region.width,
          height: a.height ?? region.height,
          region,
        })
    }
    return out
  }
  const slotIndex = new Map<string, number>()
  const slots: SlotData[] = (json.slots ?? []).map((s: any, i: number) => {
    slotIndex.set(s.name, i)
    const attachments = attachmentsOf(skin[s.name] ?? {})
    return {
      name: s.name,
      bone: boneIndex.get(s.bone)!,
      alpha: s.color ? parseInt(String(s.color).slice(6, 8) || 'ff', 16) / 255 : 1,
      additive: s.blend === 'additive',
      attachments,
      attachment: s.attachment ?? null,
    }
  })
  const skins = new Map<string, Map<number, Map<string, Attachment>>>()
  for (const sk of json.skins ?? []) {
    if (sk.name === 'default') continue
    const bySlot = new Map<number, Map<string, Attachment>>()
    for (const [slot, list] of Object.entries<any>(sk.attachments ?? {})) {
      const index = slotIndex.get(slot)
      if (index !== undefined) bySlot.set(index, attachmentsOf(list))
    }
    skins.set(sk.name, bySlot)
  }
  const animations: Record<string, Animation> = {}
  for (const [name, anim] of Object.entries<any>(json.animations ?? {})) {
    const out: Animation = { duration: 0, bones: [], slots: [], swaps: [], events: [] }
    for (const [bone, timelines] of Object.entries<any>(anim.bones ?? {})) {
      const index = boneIndex.get(bone)
      if (index === undefined) continue
      // Spine 4.2 пишет и раздельные оси: translatex / scaley и т. п. — одно значение value
      for (const kind of ['rotate', 'translate', 'scale', 'translatex', 'translatey', 'scalex', 'scaley'] as const) {
        if (!timelines[kind]) continue
        const keys =
          kind === 'translate' || kind === 'scale'
            ? keysOf(timelines[kind], 'x', 'y', kind === 'scale' ? 1 : 0)
            : keysOf(timelines[kind], 'value', null, kind.startsWith('scale') ? 1 : 0)
        out.bones.push({ bone: index, kind, keys })
      }
    }
    for (const [slot, timelines] of Object.entries<any>(anim.slots ?? {})) {
      const index = slotIndex.get(slot)
      if (index === undefined) continue
      if (timelines.alpha) out.slots.push({ slot: index, keys: keysOf(timelines.alpha, 'value', null, 1) })
      if (timelines.attachment)
        out.swaps.push({
          slot: index,
          keys: timelines.attachment.map((k: any) => ({ time: k.time ?? 0, name: k.name ?? null })),
        })
    }
    for (const e of anim.events ?? []) out.events.push({ time: e.time ?? 0, name: e.name, value: e.string ?? '' })
    out.duration = Math.max(
      0,
      ...out.bones.flatMap((t) => t.keys.map((k) => k.time)),
      ...out.slots.flatMap((t) => t.keys.map((k) => k.time)),
      ...out.swaps.flatMap((t) => t.keys.map((k) => k.time)),
      ...out.events.map((e) => e.time),
    )
    animations[name] = out
  }
  const s = json.skeleton ?? {}
  return {
    bones,
    slots,
    skins,
    animations,
    bounds: { x: s.x ?? 0, y: s.y ?? 0, width: s.width ?? 0, height: s.height ?? 0 },
  }
}

/**
 * Своя картинка для слота во всех скинах (посылка покупателя): по скину — кусок страницы image и размер вложения.
 * Поворот и масштаб вложения остаются исходными.
 */
export function replaceSlot(
  target: SkeletonData,
  slotName: string,
  image: CanvasImageSource,
  parts: Record<
    string,
    { sx: number; sy: number; sw: number; sh: number; width: number; height: number; x: number; y: number }
  >,
): void {
  const to = target.slots.findIndex((s) => s.name === slotName)
  if (to < 0) return
  for (const [skin, bySlot] of target.skins) {
    const list = bySlot.get(to),
      part = parts[skin]
    if (!list || !part) continue
    for (const [name, base] of list) {
      const { sx, sy, sw, sh, width, height, x, y } = part
      list.set(name, { ...base, x, y, width, height, region: { width: sw, height: sh, sx, sy, sw, sh }, image })
    }
  }
}

/** Значение таймлайна в момент time: до первого ключа — первый, после последнего — последний. */
function sample(keys: Key[], time: number): [number, number] {
  const first = keys[0]!
  if (time <= first.time || keys.length === 1) return [first.a, first.b]
  for (let i = 1; i < keys.length; i++) {
    const next = keys[i]!
    if (time < next.time) {
      const prev = keys[i - 1]!
      if (prev.stepped) return [prev.a, prev.b]
      const t = (time - prev.time) / (next.time - prev.time)
      return [prev.a + (next.a - prev.a) * t, prev.b + (next.b - prev.b) * t]
    }
  }
  const last = keys[keys.length - 1]!
  return [last.a, last.b]
}

/**
 * Рисует позу анимации в момент time (секунды от начала клипа).
 * Начало координат скелета ставится в (x, y) холста, scale — пикселей холста на единицу Spine; ось Y скелета
 * смотрит вверх. skip — слоты, которые уже есть в неподвижном слое (тело постройки, тень под ней);
 * skin — именованный скин (вид по уровню и сорту); pose — поправки игры поверх клипа (уровень мёда в банке).
 */
/** Холст для сдвинутого кадра (см. Pose.shift): один на всё приложение, растёт до нужного размера. */
let shifted: HTMLCanvasElement | null = null
function shiftCanvas(w: number, h: number) {
  shifted ??= document.createElement('canvas')
  if (shifted.width < w || shifted.height < h) {
    shifted.width = Math.max(shifted.width, w)
    shifted.height = Math.max(shifted.height, h)
  }
  return shifted
}
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  data: SkeletonData,
  image: CanvasImageSource,
  animation: string,
  time: number,
  at: { x: number; y: number; scale: number },
  skip: ReadonlySet<string> = new Set(),
  skin?: string,
  pose?: Pose,
) {
  const anim = data.animations[animation],
    own = skin ? data.skins.get(skin) : undefined
  const local = data.bones.map((b) => ({ x: b.x, y: b.y, rotation: b.rotation, scaleX: b.scaleX, scaleY: b.scaleY }))
  const alpha = data.slots.map((s) => s.alpha)
  const shown = data.slots.map((s) => s.attachment)
  if (anim) {
    for (const t of anim.bones) {
      const [a, b] = sample(t.keys, time),
        bone = local[t.bone]!,
        setup = data.bones[t.bone]!
      if (t.kind === 'rotate') bone.rotation = setup.rotation + a
      else if (t.kind === 'translate') {
        bone.x = setup.x + a
        bone.y = setup.y + b
      } else if (t.kind === 'scale') {
        bone.scaleX = setup.scaleX * a
        bone.scaleY = setup.scaleY * b
      } else if (t.kind === 'translatex') bone.x = setup.x + a
      else if (t.kind === 'translatey') bone.y = setup.y + a
      else if (t.kind === 'scalex') bone.scaleX = setup.scaleX * a
      else bone.scaleY = setup.scaleY * a
    }
    for (const t of anim.slots) alpha[t.slot] = sample(t.keys, time)[0]
    for (const t of anim.swaps) {
      // ступенькой: последний ключ, чьё время уже наступило; до первого — поза по умолчанию
      let name: string | null | undefined
      for (const k of t.keys) if (k.time <= time) name = k.name
      if (name !== undefined) shown[t.slot] = name
    }
  }
  // поправки игры — после клипа, до мировых матриц
  for (const [name, value] of Object.entries(pose?.slots ?? {})) {
    const i = data.slots.findIndex((s) => s.name === name)
    if (i >= 0) shown[i] = value
  }
  const clipAlpha = alpha.slice() // обрезанная копия blend — без множителя pose.alpha
  for (const [name, value] of Object.entries(pose?.alpha ?? {})) {
    const i = data.slots.findIndex((s) => s.name === name)
    if (i >= 0) alpha[i] = alpha[i]! * value
  }
  for (const [name, value] of Object.entries(pose?.bones ?? {})) {
    const i = data.bones.findIndex((b) => b.name === name)
    if (i >= 0) Object.assign(local[i]!, value)
  }
  if (pose?.adjust) {
    const bi = (name: string) => data.bones.findIndex((b) => b.name === name),
      si = (name: string) => data.slots.findIndex((s) => s.name === name)
    pose.adjust({
      bone: (name) => local[bi(name)]!,
      setup: (name) => data.bones[bi(name)]!,
      alpha: (slot, value) => void (alpha[si(slot)] = value),
      show: (slot, attachment) => void (shown[si(slot)] = attachment),
    })
  }
  // мировые матрицы костей: родитель раньше потомка (так их пишет экспорт)
  const world = new Float64Array(data.bones.length * 6)
  data.bones.forEach((b, i) => {
    const l = local[i]!,
      r = (l.rotation * Math.PI) / 180,
      la = Math.cos(r) * l.scaleX,
      lb = -Math.sin(r) * l.scaleY,
      lc = Math.sin(r) * l.scaleX,
      ld = Math.cos(r) * l.scaleY
    const p = b.parent * 6,
      [pa, pb, pc, pd, px, py] =
        b.parent < 0
          ? [1, 0, 0, 1, 0, 0]
          : [world[p]!, world[p + 1]!, world[p + 2]!, world[p + 3]!, world[p + 4]!, world[p + 5]!]
    const o = i * 6
    // onlyTranslation: поворот и масштаб — свои, от родителя — только где стоять
    const [ra, rb, rc, rd] = b.onlyTranslation ? [1, 0, 0, 1] : [pa, pb, pc, pd]
    world[o] = ra * la + rb * lc
    world[o + 1] = ra * lb + rb * ld
    world[o + 2] = rc * la + rd * lc
    world[o + 3] = rc * lb + rd * ld
    world[o + 4] = pa * l.x + pb * l.y + px
    world[o + 5] = pc * l.x + pd * l.y + py
  })
  ctx.save()
  ctx.translate(at.x, at.y)
  ctx.scale(at.scale, -at.scale)
  const attachmentOf = (i: number, name: string | null | undefined) =>
    name ? (own?.get(i)?.get(name) ?? data.slots[i]!.attachments.get(name)) : undefined
  // Матрица холста после переноса и масштаба скелета: дальше каждая картинка ставится одним setTransform
  // (произведение этой матрицы, кости и смещения картинки) — без пары save/restore на каждую. В конце скелета
  // внешний restore возвращает и матрицу, и прозрачность, и режим наложения.
  const base = ctx.getTransform()
  let lastAlpha = -1,
    lastOp = ''
  const drawAttachment = (slot: SlotData, att: Attachment, a: number, clipY?: number, shift?: number) => {
    const o = slot.bone * 6
    const r = att.region
    // сдвинутый кадр собирается на отдельном холсте: картинка ниже на shift, обрезанная по несдвинутой
    let src: CanvasImageSource = att.image ?? image,
      sx = r.sx,
      sy = r.sy
    if (shift) {
      const c = shiftCanvas(r.sw, r.sh),
        g = c.getContext('2d')!
      g.globalCompositeOperation = 'copy'
      g.drawImage(src, r.sx, r.sy, r.sw, r.sh, 0, (shift * r.sh) / att.height, r.sw, r.sh)
      g.globalCompositeOperation = 'destination-in'
      g.drawImage(src, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh)
      src = c
      sx = sy = 0
    }
    if (clipY !== undefined) {
      // обрез по уровню — редкий случай (банка): по-старому, с сохранением состояния
      ctx.save()
      ctx.transform(world[o]!, world[o + 2]!, world[o + 1]!, world[o + 3]!, world[o + 4]!, world[o + 5]!)
      ctx.beginPath()
      ctx.rect(-1e5, -1e5, 2e5, 1e5 + clipY)
      ctx.clip()
      ctx.translate(att.x, att.y)
      ctx.rotate((att.rotation * Math.PI) / 180)
      ctx.scale(att.scaleX, -att.scaleY)
      ctx.globalAlpha = Math.min(1, a)
      ctx.globalCompositeOperation = slot.additive ? 'lighter' : 'source-over'
      ctx.drawImage(att.image ?? image, r.sx, r.sy, r.sw, r.sh, -att.width / 2, -att.height / 2, att.width, att.height)
      ctx.restore()
      lastAlpha = -1
      lastOp = ''
      return
    }
    // кость: (a, b, c, d, e, f) в порядке холста
    const ka = world[o]!,
      kb = world[o + 2]!,
      kc = world[o + 1]!,
      kd = world[o + 3]!,
      ke = world[o + 4]!,
      kf = world[o + 5]!
    // картинка: перенос, поворот, масштаб (ось Y атласа вниз)
    const rad = (att.rotation * Math.PI) / 180,
      cos = Math.cos(rad),
      sin = Math.sin(rad)
    const ma = cos * att.scaleX,
      mb = sin * att.scaleX,
      mc = sin * att.scaleY,
      md = -cos * att.scaleY
    // кость × картинка
    const pa = ka * ma + kc * mb,
      pb = kb * ma + kd * mb,
      pc = ka * mc + kc * md,
      pd = kb * mc + kd * md,
      pe = ka * att.x + kc * att.y + ke,
      pf = kb * att.x + kd * att.y + kf
    // холст × (кость × картинка)
    ctx.setTransform(
      base.a * pa + base.c * pb,
      base.b * pa + base.d * pb,
      base.a * pc + base.c * pd,
      base.b * pc + base.d * pd,
      base.a * pe + base.c * pf + base.e,
      base.b * pe + base.d * pf + base.f,
    )
    const alphaNow = Math.min(1, a),
      op = slot.additive ? 'lighter' : 'source-over'
    if (alphaNow !== lastAlpha) ctx.globalAlpha = lastAlpha = alphaNow
    if (op !== lastOp) ctx.globalCompositeOperation = lastOp = op
    ctx.drawImage(src, sx, sy, r.sw, r.sh, -att.width / 2, -att.height / 2, att.width, att.height)
  }
  data.slots.forEach((slot, i) => {
    const att = attachmentOf(i, shown[i]),
      a = alpha[i]!
    if (!att || a <= 0.003 || skip.has(slot.name)) return
    const extra = pose?.blend?.[slot.name],
      over = extra && attachmentOf(i, extra.attachment)
    // обрезанный по уровню кадр — под основным: поверхность нижнего кадра остаётся видна
    if (over && extra.clipY !== undefined) drawAttachment(slot, over, clipAlpha[i]! * extra.alpha, extra.clipY)
    drawAttachment(slot, att, a, undefined, pose?.shift?.[slot.name])
    if (over && extra.clipY === undefined && extra.alpha > 0.003) drawAttachment(slot, over, a * extra.alpha)
  })
  ctx.restore()
}
