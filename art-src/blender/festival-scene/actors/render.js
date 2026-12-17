// Кадры фигур постановки «Фестиваль мёда» для видео праздника: рендер из HoneyFestival-Live (WebGL 2),
// но камерой карты (орто, 35°) и только фигуры + их тени на земле. Площадка рисуется в глубину —
// закрывает фигуры за собой. Запуск — render_actors.py (Playwright).
window.setup = async function (cfg) {
  const canvas = document.getElementById('c')
  canvas.width = cfg.width
  canvas.height = cfg.height
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true })
  const bin = new Uint8Array(await (await fetch(cfg.glb)).arrayBuffer())
  const S = await (await fetch(cfg.shaders)).json()
  const jl = new DataView(bin.buffer).getUint32(12, true)
  const model = JSON.parse(new TextDecoder().decode(bin.subarray(20, 20 + jl)))
  const base = 28 + jl
  const T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
  const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
  const accessor = (i) => {
    const a = model.accessors[i], v = model.bufferViews[a.bufferView]
    return new T[a.componentType](bin.buffer, base + (v.byteOffset || 0) + (a.byteOffset || 0), a.count * N[a.type])
  }
  // статика — только позиции, для глубины
  const prims = model.meshes.slice(0, model.extras.staticMeshes).flatMap((m) => m.primitives)
  const vcount = prims.reduce((s, p) => s + model.accessors[p.attributes.POSITION].count, 0)
  const icount = prims.reduce((s, p) => s + model.accessors[p.indices].count, 0)
  const v = new Float32Array(vcount * 3), f = new Uint32Array(icount)
  let vc = 0, fc = 0
  function visit(i, o) {
    const node = model.nodes[i], t0 = node.translation || [0, 0, 0]
    const t = [o[0] + t0[0], o[1] + t0[1], o[2] + t0[2]], sc = node.scale
    if (node.mesh !== undefined)
      for (const p of model.meshes[node.mesh].primitives) {
        const pos = accessor(p.attributes.POSITION), idx = accessor(p.indices)
        for (let j = 0; j < idx.length; j++) f[fc++] = idx[j] + vc
        for (let j = 0; j < pos.length / 3; j++, vc++)
          for (let k = 0; k < 3; k++) v[vc * 3 + k] = pos[3 * j + k] * (sc ? sc[k] : 1) + t[k]
      }
    for (const c of node.children || []) visit(c, t)
  }
  for (const i of model.scenes[0].nodes.slice(0, model.extras.staticRoots)) visit(i, [0, 0, 0])
  const program = (vs, fs) => {
    const p = gl.createProgram()
    for (const [src, type] of [[vs, gl.VERTEX_SHADER], [fs, gl.FRAGMENT_SHADER]]) {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh))
      gl.attachShader(p, sh)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    return p
  }
  const head = S.mp[0].slice(0, S.mp[0].indexOf('const vec3 L'))
  const depthOnly = program(head + 'layout(location=0) in vec3 wp;void main(){gl_Position=project(wp);}',
    '#version 300 es\nprecision highp float;out vec4 frag;void main(){frag=vec4(0.);}')
  // тень фигур на земле (y=0): полноэкранный проход, как фон-матовая земля в оригинале, только тень
  const groundShadow = program(S.matte[0], S.matte[1].slice(0, S.matte[1].indexOf('void main(){')) +
    `uniform float strength;
void main(){
 vec3 b=center+wx*((uv.x*2.-1.)/scale.x)+wy*((uv.y*2.-1.)/scale.y);
 vec3 world=b-wz*(b.y/max(wz.y,.08));
 float sun=shadow(lightPos(world)*.5+.5);
 frag=vec4(0.,0.,0.,(1.-sun)*strength);
}`)
  const people = program(...S.people), sc = program(...S.sc)
  const buf = (type, arr) => { const b = gl.createBuffer(); gl.bindBuffer(type, b); gl.bufferData(type, arr, gl.STATIC_DRAW) }
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  buf(gl.ARRAY_BUFFER, v)
  buf(gl.ELEMENT_ARRAY_BUFFER, f)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  // карта теней — только фигуры
  const size = 2048, map = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, map)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]])
    gl.texParameteri(gl.TEXTURE_2D, k, val)
  const fb = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  // фигуры
  const bindView = (vi) => { const b = model.bufferViews[vi]; return new Uint8Array(bin.buffer, base + (b.byteOffset || 0), b.byteLength) }
  const images = await Promise.all(model.images.map((info) => new Promise((ok) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.src = URL.createObjectURL(new Blob([bindView(info.bufferView)], { type: info.mimeType }))
  })))
  const anim = model.animations[0], input = accessor(anim.samplers[0].input)
  const clip = {
    tracks: anim.channels.map((c) => {
      const node = model.nodes[c.target.node], q = c.target.path === 'rotation'
      if (!node[c.target.path]) node[c.target.path] = q ? [0, 0, 0, 1] : [0, 0, 0]
      return { keys: accessor(anim.samplers[c.sampler].output), q, dest: node[c.target.path] }
    }),
    duration: input[input.length - 1], last: input.length - 1,
  }
  function animate(t) {
    const pos = Math.min(clip.last, Math.max(0, (t / clip.duration) * clip.last)), j = Math.min(clip.last - 1, Math.floor(pos)), fr = pos - j
    for (const { keys, dest, q } of clip.tracks) {
      const l = q ? 4 : 3, k = j * l
      for (let i = 0; i < l; i++) dest[i] = keys[k + i] + (keys[k + i + l] - keys[k + i]) * fr
      if (q) { const s = 1 / Math.hypot(...dest); for (let i = 0; i < 4; i++) dest[i] *= s }
    }
  }
  function local(n, m) {
    const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [tx, ty, tz] = n.translation || [0, 0, 0], s = n.scale ? n.scale[0] : 1
    const x2 = x * 2, y2 = y * 2, z2 = z * 2
    m.set([(1 - y * y2 - z * z2) * s, (x * y2 + w * z2) * s, (x * z2 - w * y2) * s, 0, (x * y2 - w * z2) * s, (1 - x * x2 - z * z2) * s,
      (y * z2 + w * x2) * s, 0, (x * z2 + w * y2) * s, (y * z2 - w * x2) * s, (1 - x * x2 - y * y2) * s, 0, tx, ty, tz, 1])
  }
  function mm(out, a, b, i = 0) {
    for (let j = 0; j < 16; j += 4) {
      const x = b[i + j], y = b[i + j + 1], z = b[i + j + 2], w = b[i + j + 3]
      for (let t = 0; t < 4; t++) out[i + j + t] = a[t] * x + a[t + 4] * y + a[t + 8] * z + a[t + 12] * w
    }
  }
  const tmp = new Float32Array(16)
  const actors = model.extras.cast.map((c) => {
    const node = model.nodes[c.mesh], mesh = model.meshes[node.mesh], skin = model.skins[node.skin]
    const pr = mesh.primitives[0], at = pr.attributes
    const col = model.materials[pr.material].pbrMetallicRoughness.baseColorTexture.index
    const a = { ...c, inv: accessor(skin.inverseBindMatrices), js: skin.joints }
    a.world = Array.from({ length: a.js.length + 1 }, () => new Float32Array(16))
    a.matrix = new Float32Array(16 * a.js.length)
    a.vao = gl.createVertexArray()
    gl.bindVertexArray(a.vao)
    ;['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].forEach((n, i) => {
      buf(gl.ARRAY_BUFFER, accessor(at[n]))
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, [3, 3, 2, 4, 4][i], model.accessors[at[n]].componentType, false, 0, 0)
    })
    const faces = accessor(pr.indices)
    buf(gl.ELEMENT_ARRAY_BUFFER, faces)
    a.count = faces.length
    a.type = model.accessors[pr.indices].componentType
    a.texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, a.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[model.textures[col].source])
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    return a
  })
  function solve(a) {
    local(model.nodes[a.root], a.world[0])
    for (let i = 0; i < a.js.length; i++) {
      local(model.nodes[a.js[i]], tmp)
      mm(a.world[i + 1], a.world[a.par[i] + 1], tmp)
      mm(a.matrix, a.world[i + 1], a.inv, i * 16)
    }
  }
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, map)
  gl.useProgram(people)
  gl.uniform1i(gl.getUniformLocation(people, 'albedo'), 1)
  const cam = (p) => {
    gl.useProgram(p)
    gl.uniform3fv(gl.getUniformLocation(p, 'wx'), cfg.wx)
    gl.uniform3fv(gl.getUniformLocation(p, 'wy'), cfg.wy)
    gl.uniform3fv(gl.getUniformLocation(p, 'wz'), cfg.wz)
    gl.uniform3fv(gl.getUniformLocation(p, 'center'), cfg.center)
    gl.uniform2f(gl.getUniformLocation(p, 'scale'), (2 * cfg.ppm) / cfg.width, (2 * cfg.ppm) / cfg.height)
  }
  function cast(p) {
    gl.useProgram(p)
    const loc = gl.getUniformLocation(p, 'bones[0]')
    if (p === people) gl.activeTexture(gl.TEXTURE1)
    for (const a of actors) {
      gl.bindVertexArray(a.vao)
      if (p === people) gl.bindTexture(gl.TEXTURE_2D, a.texture)
      gl.uniformMatrix4fv(loc, false, a.matrix)
      gl.drawElements(gl.TRIANGLES, a.count, a.type, 0)
    }
    if (p === people) gl.activeTexture(gl.TEXTURE0)
  }
  window.renderFrame = (t) => {
    animate(t)
    for (const a of actors) solve(a)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.viewport(0, 0, size, size)
    gl.enable(gl.DEPTH_TEST)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    cast(sc)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, cfg.width, cfg.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    // площадка — только глубина: кто за ней, того не видно
    gl.colorMask(false, false, false, false)
    cam(depthOnly)
    gl.bindVertexArray(vao)
    gl.drawElements(gl.TRIANGLES, fc, gl.UNSIGNED_INT, 0)
    gl.colorMask(true, true, true, true)
    // тень на земле (за площадкой её не видно — глубина)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthMask(false)
    cam(groundShadow)
    gl.uniform1f(gl.getUniformLocation(groundShadow, 'strength'), cfg.shadow)
    gl.uniform1i(gl.getUniformLocation(groundShadow, 'sm'), 0)
    gl.bindVertexArray(null)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    cam(people)
    cast(people)
    return canvas.toDataURL('image/png')
  }
  return { duration: clip.duration }
}
