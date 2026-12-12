"""
ASSET: fp_hands  ->  assets/models/fp_hands.glb

Your own hands, for the moments the camera shows them (carriage 3: turning Hale over and holding
him up). From "Human Hands with armature" (Blend Swap #92895, CC0 1.0), source in
blender/source/hands_src.blend. The fingers are curled into a grip and the pose is baked in, so the
game gets two plain meshes, FPHand_R and FPHand_L: the wrist at the origin, the fingers along -Y
(Three.js +Z), the palm facing down (Three.js -Y), part of the forearm behind the wrist, real size.
"""
import math
import os
import bpy
from mathutils import Euler, Vector, Matrix
from lib import core as C

SRC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'source', 'hands_src.blend')
SCALE = 0.27                       # the model's units -> metres (wrist to fingertip ~0.19 m)
FINGERS = [['Bone.013', 'Bone.003', 'Bone.004', 'Bone.005'], ['Bone.012', 'Bone', 'Bone.001', 'Bone.002'],
           ['Bone.014', 'Bone.006', 'Bone.007', 'Bone.008'], ['Bone.015', 'Bone.009', 'Bone.010', 'Bone.011']]
THUMB = ['Bone.021', 'Bone.017', 'Bone.018', 'Bone.019']


def build():
    with bpy.data.libraries.load(SRC, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in ('Hand.L', 'Hand.R', 'Hand_Left', 'Hand_Right')]
    for o in dst.objects:
        bpy.context.scene.collection.objects.link(o)
    skin = C.pbr('FPSkin', base=C.srgb('#c49a84'), rough=0.55)
    C.MATERIAL_UV_KEEP.add('FPSkin')
    out = []
    for side, mesh_name, arm_name in (('R', 'Hand.R', 'Hand_Right'), ('L', 'Hand.L', 'Hand_Left')):
        arm, me = bpy.data.objects[arm_name], bpy.data.objects[mesh_name]
        for pb in arm.pose.bones:                                  # no IK / copy-rotation: we pose it ourselves
            for c in list(pb.constraints):
                pb.constraints.remove(c)
            pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0)
        def bend(name, deg, axis=(1, 0, 0)):
            pb = arm.pose.bones[name]
            r = arm.data.bones[name].matrix_local.to_3x3().to_quaternion()
            q = Matrix.Rotation(math.radians(deg), 3, Vector(axis)).to_quaternion()
            pb.rotation_quaternion = r.inverted() @ q @ r
        for f, chain in enumerate(FINGERS):                       # a loose grip: curled towards the palm (-Z)
            for name, deg in zip(chain, (12 + 3 * f, 38, 42, 28)):
                bend(name, deg)
        thumb_axis = (0, 1, 0) if side == 'R' else (0, -1, 0)
        for name, deg in zip(THUMB, (10, 18, 22, 18)):
            bend(name, deg, thumb_axis)
        bpy.context.view_layer.update()
        # bake: multires at a light level, then the posed armature, into a plain mesh
        for m in me.modifiers:
            if m.type == 'MULTIRES':
                m.levels = 1; m.render_levels = 1
        dg = bpy.context.evaluated_depsgraph_get()
        ev = me.evaluated_get(dg)
        mesh = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
        o = bpy.data.objects.new(f'FPHand_{side}', mesh)
        bpy.context.scene.collection.objects.link(o)
        o.matrix_world = me.matrix_world.copy()
        mesh.materials.clear(); mesh.materials.append(skin)
        for p in mesh.polygons:
            p.use_smooth = True
        # line the hand up: wrist (the palm bone's head) at the origin, fingers along -Y, palm facing -Z
        P = lambda n, tail=False: arm.matrix_world @ (arm.pose.bones[n].tail if tail else arm.pose.bones[n].head)
        wrist = P('Bone.016')
        fwd = (P('Bone.016', True) - wrist).normalized()
        tip = P('Bone.002', True) - wrist                      # the middle fingertip curls towards the palm
        palm = (tip - fwd * tip.dot(fwd)).normalized()
        side = fwd.cross(palm).normalized()
        src = Matrix((side, fwd, palm)).transposed()           # columns: side, forward, palm
        dst = Matrix(((1, 0, 0), (0, -1, 0), (0, 0, -1))).transposed()
        R = (dst @ src.inverted()).to_4x4()
        mesh.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        mesh.transform(Matrix.Scale(SCALE, 4) @ R @ Matrix.Translation(-wrist))
        if R.to_3x3().determinant() < 0:
            mesh.flip_normals()
        o['tags'] = [o.name]
        out.append(o.name)
    for n in ('Hand.L', 'Hand.R', 'Hand_Left', 'Hand_Right'):
        bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
    return dict(groups={n: n for n in out}, meta={'credit': 'Human Hands with armature, Blend Swap #92895 (CC0)'})


def preview():
    lights = [((0.3, 0.3, 0.4), (1.0, 0.95, 0.9), 40, 0.2)]
    return dict(cam_loc=(0.35, 0.12, 0.25), cam_target=(0, -0.08, 0), lights=lights, lens=40, samples=16)
