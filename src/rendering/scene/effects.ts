import { Container, Graphics } from 'pixi.js'
import { C, hexagon } from '../draw/sprites'

// Короткие визуальные эффекты в пикселях мира. Ничего не знают о state — их запускает сцена или UI.

interface Particle {
  node: Graphics
  born: number
  life: number // мс
  vx: number
  vy: number
  gravity: number
  shrink: boolean
}

export type Burst = 'coins' | 'water' | 'sparkle' | 'entrance' | 'comb' | 'dust'

export function createEffects(layer: Container) {
  const particles: Particle[] = []
  /** Временные затемнения, тающие со временем (открытие участка). */
  const fades: { node: Graphics; born: number; life: number }[] = []

  function add(node: Graphics, x: number, y: number, now: number, p: Partial<Particle> & { life: number }) {
    node.position.set(x, y)
    layer.addChild(node)
    particles.push({ node, born: now, vx: 0, vy: 0, gravity: 0, shrink: false, ...p })
  }

  function burst(kind: Burst, x: number, y: number, now: number) {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    switch (kind) {
      case 'coins': // монеты вылетают из улья
        for (let i = 0; i < 7; i++) {
          const g = new Graphics().circle(0, 0, 3.5).fill(C.gold).stroke({ width: 1, color: C.honeyDark })
          g.rect(-0.7, -2, 1.4, 4).fill({ color: C.honeyDark, alpha: 0.6 })
          add(g, x, y, now, { life: 750, vx: rnd(-1.6, 1.6), vy: rnd(-4.2, -2.6), gravity: 0.16 })
        }
        break
      case 'water': // капли падают сверху на цветник
        for (let i = 0; i < 10; i++) {
          const g = new Graphics().ellipse(0, 0, 1.8, 3).fill(C.water).stroke({ width: 0.8, color: C.waterDark })
          add(g, x + rnd(-24, 24), y - rnd(14, 34), now, { life: 500, vy: rnd(1.5, 2.6), gravity: 0.12 })
        }
        break
      case 'sparkle': // новый обитатель или постройка
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2
          const g = new Graphics().star(0, 0, 4, 3.5, 1.4).fill(C.cream)
          add(g, x, y, now, { life: 600, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, shrink: true })
        }
        break
      case 'entrance': // нектар принесли: из летка вспархивают 2–3 золотые искорки (пиксельные, без пятна света)
        for (let i = 0; i < 3; i++) {
          const g = new Graphics().rect(-1, -1, 2, 2).fill(i === 1 ? C.cream : C.gold)
          add(g, x + rnd(-6, 6), y - 2, now, { life: 380, vx: rnd(-0.25, 0.25), vy: rnd(-0.9, -0.5) })
        }
        break
      case 'comb': // в улье готов мёд
        add(hexagon(new Graphics(), 0, 0, 4).fill(C.gold).stroke({ width: 1, color: C.honeyDark }), x, y, now, { life: 700, vy: -0.6, shrink: true })
        break
      case 'dust': // клубы пыли при постройке
        for (let i = 0; i < 8; i++) {
          const g = new Graphics().circle(0, 0, rnd(3, 6)).fill({ color: 0xe8dcc0, alpha: 0.8 })
          add(g, x + rnd(-26, 26), y + rnd(-4, 4), now, { life: 550, vx: rnd(-0.8, 0.8), vy: rnd(-0.9, -0.2), shrink: true })
        }
        break
    }
  }

  /** Капля нектара перетекает из (x, y) в (tx, ty) за ~0.25 с — от пчелы в леток. */
  function flow(x: number, y: number, tx: number, ty: number, now: number) {
    const frames = 15
    const g = new Graphics().rect(-1.5, -1.5, 3, 3).fill(C.gold).rect(-1.5, 0.5, 3, 1).fill(C.honeyDark) // пиксельная капля нектара
    add(g, x, y, now, { life: 260, vx: (tx - x) / frames, vy: (ty - y) / frames, shrink: true })
  }

  /** Тёмный прямоугольник, который тает за life мс: «затемнение уходит». */
  function fadeOut(x: number, y: number, w: number, h: number, now: number, life = 900) {
    const node = new Graphics().rect(0, 0, w, h).fill({ color: 0x1f2a1c, alpha: 0.6 })
    node.position.set(x, y)
    layer.addChild(node)
    fades.push({ node, born: now, life })
  }

  function update(now: number) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]!
      const k = (now - p.born) / p.life
      if (k >= 1) {
        p.node.destroy()
        particles.splice(i, 1)
        continue
      }
      p.vy += p.gravity
      p.node.x += p.vx
      p.node.y += p.vy
      p.node.alpha = 1 - k * k
      if (p.shrink) p.node.scale.set(1 - k * 0.7)
    }
    for (let i = fades.length - 1; i >= 0; i--) {
      const f = fades[i]!
      const k = (now - f.born) / f.life
      if (k >= 1) {
        f.node.destroy()
        fades.splice(i, 1)
      } else {
        f.node.alpha = 1 - k
      }
    }
  }

  return { burst, flow, fadeOut, update }
}

export type Effects = ReturnType<typeof createEffects>
