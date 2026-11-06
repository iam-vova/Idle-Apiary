import { Container, Graphics, Sprite, Text } from 'pixi.js'
import type { Point } from '../../game/model/state'
import { ART, FONT } from '../draw/art'
import { CELL } from '../draw/landscape'
import { C, hexagon } from '../draw/sprites'

// Отклик поверх мира: всплывающие надписи («+15», «Новый улей!») и короткие сценки —
// лейка над грядкой, баночка из улья. Ничего не знают о state; координаты — клетки мира.

export type PopupIcon = 'coin' | 'drop' | 'comb'

export function createPopups(layer: Container) {
  const popupBorn = new Map<Container, number>()

  /** Всплывающий текст над точкой мира (клетки): «+15», «Полито». Чисто визуально, state не трогает. */
  function popup(text: string, at: Point, nowMs: number, icon?: PopupIcon) {
    const node = new Container()
    const label = new Text({ resolution: 3,
      text,
      style: { fontFamily: FONT, fontSize: 13, fill: icon === 'drop' ? C.water : C.gold, stroke: { color: C.ink, width: 4 } },
    })
    label.anchor.set(0, 1)
    node.addChild(label)
    if (icon) { // иконка ресурса слева: монета, капля, сота — чтобы «+12» не гадать, чего
      const g = new Graphics()
      if (icon === 'coin') g.circle(0, 0, 5).fill(C.gold).stroke({ width: 1.5, color: C.honeyDark }).rect(-0.8, -2.5, 1.6, 5).fill(C.honeyDark)
      if (icon === 'drop') g.poly([0, -6, 4, 0, 0, 5, -4, 0]).fill(C.water).stroke({ width: 1.5, color: C.waterDark })
      if (icon === 'comb') hexagon(g, 0, 0, 5).fill(C.gold).stroke({ width: 1.5, color: C.honeyDark })
      g.position.set(-7, -8)
      node.addChild(g)
      label.x = 0
    }
    node.pivot.set(node.width / 2 - 12, 0)
    node.position.set(at.x * CELL, at.y * CELL)
    layer.addChild(node)
    popupBorn.set(node, nowMs)
  }

  // ── короткие сценки отклика: лейка над грядкой, баночка из улья ────────────
  const props: { node: Sprite; born: number; kind: 'can' | 'jar'; at: Point }[] = []

  /** Полив: лейка появляется над грядкой, наклоняется и льёт, потом исчезает. */
  function waterCan(at: Point, nowMs: number) {
    const node = new Sprite(ART.can)
    node.anchor.set(0.3, 0.8)
    layer.addChild(node)
    props.push({ node, born: nowMs, kind: 'can', at })
  }

  /** Сбор мёда: баночка выпрыгивает из улья, крутится и тает — следом монетки летят в счётчик. */
  function honeyJar(at: Point, nowMs: number) {
    const node = new Sprite(ART.jar)
    node.anchor.set(0.5, 1)
    layer.addChild(node)
    props.push({ node, born: nowMs, kind: 'jar', at })
  }

  function updateProps(nowMs: number) {
    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i]!
      const k = (nowMs - p.born) / (p.kind === 'can' ? 1100 : 900)
      if (k >= 1) {
        p.node.destroy()
        props.splice(i, 1)
        continue
      }
      const x = p.at.x * CELL, y = p.at.y * CELL
      if (p.kind === 'can') {
        const tilt = k < 0.25 ? k / 0.25 : k > 0.8 ? (1 - k) / 0.2 : 1
        p.node.position.set(Math.round(x - 14), Math.round(y - 6 - (1 - Math.min(1, k * 4)) * 8))
        p.node.rotation = tilt * 0.55
        p.node.alpha = k > 0.85 ? (1 - k) / 0.15 : Math.min(1, k * 6)
      } else {
        const up = Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * 26
        p.node.position.set(Math.round(x), Math.round(y - up))
        p.node.rotation = Math.sin(k * Math.PI * 3) * 0.15
        p.node.scale.set(k < 0.15 ? 0.5 + k * 3.3 : 1)
        p.node.alpha = k > 0.6 ? (1 - k) / 0.4 : 1
      }
    }
  }

  function update(nowMs: number) {
    for (const [label, born] of popupBorn) {
      const age = (nowMs - born) / 1000
      if (age >= 1) {
        popupBorn.delete(label)
        label.destroy({ children: true })
        continue
      }
      label.y -= 0.5
      label.alpha = 1 - age * age
    }
    updateProps(nowMs)
  }

  return { popup, waterCan, honeyJar, update }
}
