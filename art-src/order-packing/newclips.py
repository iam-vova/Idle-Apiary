from motion import *
import numpy as np
# Закрытый ящик и стол — как в последнем кадре клипа «Только банки».
_, _, BASE = jars(39)
CLOSED = {k: v for k, v in BASE.items() if v[2] and k not in ('DrawL', 'DrawR', 'CordL', 'CordR', 'Wrap')}
BOX_KEYS = [k for k in CLOSED if k != 'Bench']
open_palm = openPalm
def rot(y, p, r, k): return Rz(pi - rad(y) * k) @ Rx(-rad(p)) @ Ry(-rad(r) * k)
WAVE = V([[-1., 0, 0], [0, 0, 1], [0, 1, 0]])  # пальцы вверх, ладонь к покупателю
def side_grip(k, box=C, lift=0.0):
    # кисти по бокам ящика, как в конце упаковки
    W = V(box) + V([k * .291, .15, .182 + lift])
    return W, rot(0, 12, 90, k), hold
def rest_R():
    return V([-.291, -.285, 1.012]), rot(0, 12, 90, -1), hold
def rest_L():
    return V([.291, -.285, 1.012]), rot(0, 12, 90, 1), hold
NOD = -.22
def pose_of(lean, look, arms, sway=0., nodk=1.):
    nod = NOD * nodk
    base = M([sway, 0, 0], Rz(sway * .6))
    pose, goals = skeleton(base, lean, look * .21, look, arms)
    if nod: pose['Head'] = pose['Head'] @ M(r=Rx(nod))
    return pose, goals
def objects(box_at=None, visible=True):
    out = {}
    for k, (m, parent, active) in CLOSED.items():
        if k != 'Bench' and box_at is not None:
            m = M(box_at) @ M(-C) @ m
        out[k] = (m, '', active and (visible or k == 'Bench'))
    return out
def breath(t, period=40): return .5 - .5 * np.cos(2 * pi * t / period)

# --- Ожидание: 12 кадров вступления (рука с «пальцем вверх» опускается на ящик), затем цикл 48 кадров:
#     стоит, смотрит на покупателя, машет ему и снова кладёт руку на ящик.
THUMB = V([-.292, -.356, 1.315])
def wait(t):
    look = .02
    lean = .03 + .02 * breath(t)
    sway = .006 * np.sin(2 * pi * t / 48)
    L = rest_L()
    if t < 12:
        a = smooth(t / 11)
        W = mix(THUMB, rest_R()[0], a)
        R = (W, rot(*mix([-22, -22, 91], [0, 12, 90], a), -1), mix(fist, hold, a))
        look = float(mix([.54], [.02], smooth(t / 8))[0])
    else:
        u = t - 12  # 0..47
        up = V([-.34, -.36, 1.43])
        if u < 6 or u >= 36:
            R = rest_R()
        elif u < 12:  # поднимает руку
            a = smooth((u - 6) / 6)
            R = (mix(rest_R()[0], up, a), rest_R()[1] if a < .5 else WAVE, mix(hold, open_palm, a))
        elif u < 28:  # два взмаха
            w = np.sin(2 * pi * (u - 12) / 8)
            R = (up + V([.035 * w, 0, .01 * abs(w)]), Ry(rad(22) * w) @ WAVE, open_palm)
        else:  # опускает на ящик
            a = smooth((u - 28) / 8)
            R = (mix(up, rest_R()[0], a), WAVE if a < .5 else rest_R()[1], mix(open_palm, hold, a))
        if 6 <= u < 36: look = -.03
    pose, goals = pose_of(lean, look, {'R': R, 'L': L}, sway, smooth(t / 8) if t < 12 else 1.)
    return pose, goals, objects()

# --- Передача: берёт ящик, протягивает над краем стола, кадр HANDOFF — ящик у покупателя,
#     пасечник машет вслед и опускает руки. 30 кадров.
HANDOFF = 13
REACH = V([0, -.7, 1.0])
def handover(t):
    lean = .05
    look = 0.
    if t <= HANDOFF:
        a = smooth(t / HANDOFF)
        box = mix(C, REACH, a)
        lean = .05 + .3 * a
        arms = {s: side_grip(k, box) for s, k in sides.items()}
        objs = objects(box)
    else:
        u = t - HANDOFF  # 1..16
        a = smooth(u / 5)
        lean = .35 - .3 * smooth(u / 7)
        downR = V([-.27, .0, .8]); downL = V([.27, .0, .8])
        open_h = lambda k: (mix(side_grip(k, REACH)[0] + V([k * .05, .03, 0]), downR if k < 0 else downL, smooth(u / 8)), rot(0, 12, 90, k), mix(hold, open_palm, a))
        arms = {'R': open_h(-1), 'L': open_h(1)}
        if 6 <= u <= 15:  # машет вслед правой
            up = V([-.34, -.36, 1.43]); w = np.sin(2 * pi * (u - 8) / 8)
            b = smooth((u - 6) / 3) * (1 - smooth((u - 13) / 3))
            arms['R'] = (mix(arms['R'][0], up + V([.035 * w, 0, 0]), b), Ry(rad(22) * w * b) @ WAVE if b > .5 else arms['R'][1], mix(open_palm, open_palm, b))
        objs = objects(REACH, visible=False)
    pose, goals = pose_of(lean, look, arms)
    return pose, goals, objs
