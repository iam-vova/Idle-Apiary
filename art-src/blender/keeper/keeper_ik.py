"""Свои анимации пасечника поверх готовых: корпус и ноги из Meshy, руки — IK к точкам, запекаем в действие.
Генерация Meshy не даёт симметричного хвата ящика, поэтому руки ставим сами:
carry — ходьба (Walking) + ящик на ладонях перед грудью."""
import bpy, math
from mathutils import Vector, Matrix

D = bpy.data
UP = Vector((0, 0, 1))


def _world(arm, name):
    return arm.matrix_world @ arm.pose.bones[f'mixamorig:{name}'].head


def _palm_local(arm, side):
    """Локальная ось кисти, что в Т-позе смотрела вниз, — нормаль ладони."""
    b = arm.data.bones[f'mixamorig:{side}Hand']
    rest = (arm.matrix_world.to_3x3() @ b.matrix_local.to_3x3()).normalized()
    return rest.inverted() @ Vector((0, 0, -1))


def _hand_rot(arm, side, fingers, palm):
    """Мировой поворот кисти: пальцы вдоль fingers, ладонь смотрит в palm."""
    want = Matrix((fingers.normalized(), palm.normalized(), fingers.normalized().cross(palm.normalized()))).transposed()
    pl = _palm_local(arm, side)
    have = Matrix((Vector((0, 1, 0)), pl, Vector((0, 1, 0)).cross(pl))).transposed()
    return want @ have.inverted()


class Frame:
    """Оси тела на первом кадре: вперёд, вбок (к левому плечу), длины рук."""

    def __init__(self, arm):
        self.sh = {s: _world(arm, f'{s}Arm') for s in ('Left', 'Right')}
        side = self.sh['Left'] - self.sh['Right']
        side.z = 0
        self.width = side.length
        self.side = side.normalized()
        self.fwd = self.side.cross(UP)
        self.upper = arm.data.bones['mixamorig:LeftArm'].length
        self.fore = arm.data.bones['mixamorig:LeftForeArm'].length
        self.centre = (self.sh['Left'] + self.sh['Right']) / 2


def _rig_arm(arm, attach, side, sign, f, made):
    target = D.objects.new(f'IK_{side}', None)
    bpy.context.scene.collection.objects.link(target)
    pole = D.objects.new(f'Pole_{side}', None)
    bpy.context.scene.collection.objects.link(pole)
    attach(pole, arm, 'mixamorig:Spine2', Matrix.Translation(f.sh[side] + f.side * sign * 0.5 - f.fwd * 0.4 - UP * 0.6))
    ik = arm.pose.bones[f'mixamorig:{side}ForeArm'].constraints.new('IK')
    ik.target, ik.pole_target, ik.chain_count, ik.pole_angle = target, pole, 2, math.radians(-90)
    arm.pose.bones[f'mixamorig:{side}Hand'].constraints.new('COPY_ROTATION').target = target
    made += [target, pole]
    return target


def _bake(arm, name, start, end, made):
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT')
    bpy.ops.nla.bake(frame_start=start, frame_end=end, only_selected=False, visual_keying=True,
                     clear_constraints=True, use_current_action=False, bake_types={'POSE'})
    bpy.ops.object.mode_set(mode='OBJECT')
    baked = arm.animation_data.action
    old = D.actions.get(name)
    if old and old != baked:
        D.actions.remove(old)
    baked.name = name
    for o in made:
        D.objects.remove(o)
    return baked


def _start(arm, base):
    src = D.actions[base]
    arm.animation_data.action = src
    start, end = (int(round(v)) for v in src.frame_range)
    bpy.context.scene.frame_set(start)
    bpy.context.view_layer.update()
    return start, end


def make_carry(arm, attach, base='Walking', spread=0.95, reach=0.85):
    start, end = _start(arm, base)
    f, made = Frame(arm), []
    for side, sign in (('Left', 1), ('Right', -1)):
        hand = f.centre + f.side * sign * f.width * spread / 2 + f.fwd * f.fore * reach - UP * f.upper * 0.95
        fingers = f.fwd + f.side * -sign * 0.25
        t = _rig_arm(arm, attach, side, sign, f, made)
        attach(t, arm, 'mixamorig:Spine2', Matrix.Translation(hand) @ _hand_rot(arm, side, fingers, UP).to_4x4())
    return _bake(arm, 'carry', start, end, made)
