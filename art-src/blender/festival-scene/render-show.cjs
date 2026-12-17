// node render-show.cjs HoneyFestival-Live.html festival.mp4 <папка экспорта поляны>
// Снимаем постановку покадрово. Скорость браузера не влияет на синхронизацию с музыкой.
const { spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const { once } = require('node:events')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require('playwright')

const FPS = 30
const FRAMES = 30 * FPS
const SOURCE = '0e71c34d73888a0f56d941c056ded7fa70e45beb358f3b1c8f62d122466bc0b5'

// Правки в координатах GLB до сборки мешей и расчёта теней. В исходном HTML ничего не меняется.
function stage(model, accessor) {
  const node = (name) => model.nodes.find((n) => n.name === name)
  function positions(name) {
    const clip = model.animations[0]
    const root = node(name + '_Movement')
    const channel = clip.channels.find(({ target }) => model.nodes[target.node] === root && target.path === 'translation')
    return accessor(clip.samplers[channel.sampler].output)
  }

  function shift(name, dx, dz) {
    const keys = positions(name)
    for (let i = 0; i < keys.length; i += 3) {
      keys[i] += dx
      keys[i + 2] += dz
    }
  }

  // Зазоры у прилавка, клумб и сиденья пасечника.
  shift('Grandma', 0, 0.13)
  shift('Honeycomb_Chef', -0.05, -0.08)
  shift('Cheerful_Explorer', 0.045, 0)
  shift('Bee_Garden_Girl', -0.13, 0)
  const stool = node('Stool 05')
  stool.scale = [0.75, 0.473, 0.75]
  stool.translation[0] -= 0.035
  stool.translation[2] -= 0.07

  // При подъёме на сцену подошва должна миновать край ступени до переноса веса.
  const boy = positions('Rain_Explorer')
  function lift(first, heights) {
    heights.forEach((dy, i) => { boy[3 * (first + i) + 1] += dy })
  }
  lift(397, [0.03, 0.075, 0.13, 0.1, 0.06, 0.025])
  lift(411, [0.02, 0.05, 0.085, 0.115, 0.13, 0.13, 0.085, 0.05, 0.02, 0.005])
  lift(438, [0.004, 0.018, 0.015, 0.006])
}

function cameraTrack(lenses) {
  function ease(x) {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }
  // На один удар дольше задерживаемся у лавки. Следующий план начинается,
  // когда мальчик уже вышел из-за плеча гостьи за столом.
  for (let i = 225; i < 239; i++) lenses[i] = lenses[224].slice()
  lenses.forEach((lens, frame) => {
    // На общих планах оставляем в кадре опушку и развилку у входа.
    if (frame < 113 || frame >= 788) {
      lens[5] *= 1.09
      lens[1] += 1.75
    }
    // У лавки остаёмся на приветствии, пока мальчик обегает сидящего пасечника.
    if (frame < 113) {
      // Смотрим на вход чуть справа, чтобы стойка ворот не закрывала мальчика.
      lens[0] = 10 - (lens[0] + 10) * 0.55
    } else if (frame < 239) {
      const stall = ease((frame - 141) / 65)
      lens[0] -= 8 * stall
      lens[1] -= 4 * stall
      lens[2] -= 0.51 + 0.77 * stall
      lens[3] += 0.17 * stall
      lens[4] -= 0.35 * stall
      lens[5] -= 1.38 * stall
    }
    // Открываем подмостки чуть раньше, чтобы встречающие вошли в кадр целиком.
    const stairs = ease((frame - 354) / 39) * ease((449 - frame) / 47)
    lens[3] += 0.45 * stairs
    lens[5] += 0.94 * stairs
    // На крупных планах край кадра проходит над головами зрителей.
    if (frame < 788) {
      const dance = ease((frame - 427) / 106)
      lens[1] += 5.5 * dance
      lens[3] += 0.07 * dance
    }
  })
}

// Поляна использует те же координаты, проекцию и глубину, что и постановка.
async function loadGrove(gl, buffer, program, programs, fragment) {
  const data = await (await fetch('/grove.bin')).arrayBuffer()
  const [vertices, indices] = new Uint32Array(data, 0, 2)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  buffer(gl.ARRAY_BUFFER, new Float32Array(data, 8, vertices * 10))
  buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(data, 8 + vertices * 40, indices))
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, i === 3 ? 1 : 3, gl.FLOAT, false, 40, 12 * i)
  }

  const [vertex, surface] = programs.mp
  const material = program(vertex, surface.slice(0, surface.indexOf('void main()')) + fragment)
  const ground = new Image()
  ground.src = '/fest_ground.png'
  await ground.decode()
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, ground)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.useProgram(material)
  gl.uniform1i(gl.getUniformLocation(material, 'meadow'), 2)
  gl.activeTexture(gl.TEXTURE0)
  return {
    material,
    draw() {
      gl.bindVertexArray(vao)
      gl.drawElements(gl.TRIANGLES, indices, gl.UNSIGNED_INT, 0)
    },
  }
}

// Входной файл содержит собственный WebGL-рендер. Берём из проверенной версии только
// сцену с её камерой, шейдерами и анимацией. Плеер, управление и часы браузера не нужны.
function prepare(path) {
  const html = readFileSync(path, 'utf8')
  if (createHash('sha256').update(html).digest('hex') !== SOURCE) {
    throw new Error('Версия HoneyFestival-Live.html изменилась. Проверьте рендер и камеру перед экспортом.')
  }
  const song = Buffer.from(html.match(/data:audio\/mpeg;base64,([^"]+)/)[1], 'base64')
  const fragment = readFileSync(join(__dirname, 'grove.frag'), 'utf8')
  const data = html.slice(html.indexOf('<script id="data"'), html.indexOf("$('save').onclick"))
  const scene = html.slice(html.indexOf('async function start()'), html.indexOf('function invalidate()'))
    .replace('const primitives=', `(${stage})(model, accessor); const primitives=`)
    // Расширяем область теней до опушки. Плоскую подложку заменяет рельеф из Blender.
    .replaceAll('*.098;', '*.0625;')
    .replace('Math.max(screen.width,screen.height)<1250?1536:2048', '4096')
    .replace('const matte=program(...programs.matte);',
      `const grove=await (${loadGrove})(gl,buffer,program,programs,${JSON.stringify(fragment)});
       const matte=grove.material;`)
    .replace('cast(sc);', 'grove.draw();cast(sc);')
    .replace('gl.disable(gl.DEPTH_TEST);camera(matte);gl.bindVertexArray(null);', 'camera(matte);')
    .replace("uniform(matte,'day'),Number(day)", "uniform(matte,'evening'),Math.min(1,Math.max(0,(time-3)/3))")
    .replace('gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);', 'grove.draw();')
    .replace('updateTime();', '')
  const page = `<!doctype html><meta charset="utf-8"><canvas id="scene"></canvas>
    ${data}
    ${scene}
    (${cameraTrack})(lenses)
    playing = false
    W = canvas.width = 3072
    H = canvas.height = 2048
    // По ширине оставляем запас, чтобы на широких экранах уместить исходный кадр 16:9.
    zoom = 15/16
    window.capture = (index) => {
      time = index / ${FPS}
      draw(0)
      if (gl.isContextLost()) throw new Error('Потерян контекст WebGL')
      return canvas.toDataURL('image/png').split(',')[1]
    }
    }
    start().catch(e => { window.failure = String(e) })
    </script>`
  return { song, page }
}

async function render(input, output, assets) {
  const source = prepare(input)
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] })
  try {
    const page = await browser.newPage()
    const origin = 'http://127.0.0.1'
    await page.route('**/*', (route) => route.abort())
    await page.route(origin + '/festival', (route) => route.fulfill({ contentType: 'text/html', body: source.page }))
    for (const file of ['grove.bin', 'fest_ground.png']) {
      await page.route(origin + '/' + file, (route) => route.fulfill({ path: join(assets, file) }))
    }
    await page.goto(origin + '/festival')
    await page.waitForFunction(() => window.capture || window.failure)
    const error = await page.evaluate(() => window.failure)
    if (error) throw new Error(error)

    const encoder = spawn('ffmpeg', [
      '-n', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', 'pipe:0',
      '-f', 'mp3', '-i', 'pipe:3', '-t', String(FRAMES / FPS),
      '-vf', 'scale=1920:1280:flags=lanczos:out_color_matrix=bt709,format=yuv420p',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-maxrate', '10M', '-bufsize', '16M', '-threads', '6',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output,
    ], { stdio: ['pipe', 'ignore', 'inherit', 'pipe'] })
    const result = once(encoder, 'close')
    encoder.stdio[3].end(source.song)
    try {
      for (let i = 0; i < FRAMES; i++) {
        const png = await page.evaluate((frame) => window.capture(frame), i)
        await new Promise((resolve, reject) => {
          encoder.stdin.write(Buffer.from(png, 'base64'), (err) => err ? reject(err) : resolve())
        })
        if ((i + 1) % FPS === 0) console.log(`${i + 1}/${FRAMES}`)
      }
    } finally {
      encoder.stdin.end()
    }
    const [code] = await result
    if (code !== 0) throw new Error(`ffmpeg: ${code}`)
  } finally {
    await browser.close()
  }
}

render(process.argv[2], process.argv[3], process.argv[4]).catch((error) => {
  console.error(error)
  process.exitCode = 1
})
