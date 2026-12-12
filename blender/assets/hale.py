"""
ASSET: hale  ->  assets/models/hale.glb

Charles Hale, the signalman, for carriage 3. Built from "Secret Agent" by Jonas Dichelle
(Blend Swap #19271, CC-BY: credited in the game). blender/source/hale_src.blend is that model
cleaned up for the game (deform bones only, a mesh hair cap, simple materials, 1.80 m tall):
see the note at the top of that file's conversion in the project history.

Exports the skinned man (HaleRig + HaleBody / HaleClothes / HaleHair / HaleEyeL/R) with three
pose clips the game blends between while you turn him over and sit him up:
  Prone   face-down where he fell, his right arm reaching past his head
  Supine  on his back, limp
  Sit     sat up on the floor, slumped, head lolling, legs out with the knees up
  Piano   sat upright on the piano stool, hands on the keys, head bowed (the rare 'Hale at the piano')
The poses are built in his own standing frame; the game lays the whole rig down / sits it up.
"""
import math
import os
import bpy
from mathutils import Euler, Vector
from lib import core as C

SRC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'source', 'hale_src.blend')


def load():
    with bpy.data.libraries.load(SRC, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]
    objs = {}
    for o in dst.objects:
        if o is None:
            continue
        bpy.context.scene.collection.objects.link(o)
        objs[o.name] = o
    for m in bpy.data.materials:
        if m.name.startswith('Hale'):
            C.MATERIAL_UV_KEEP.add(m.name)          # keep the model's own UVs (no box projection)
    return objs


def pose(arm, frame, rots):
    """rots: {bone: (x, y, z) degrees} about the ARMATURE axes at the bone, relative to its parent (FK)."""
    for pb in arm.pose.bones:
        x, y, z = rots.get(pb.name, (0, 0, 0))
        q = Euler((math.radians(x), math.radians(y), math.radians(z)), 'XYZ').to_quaternion()
        r = arm.data.bones[pb.name].matrix_local.to_3x3().to_quaternion()
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = r.inverted() @ q @ r
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=pb.name)


def fingers(r, curl, thumb=10):
    for s in ('L', 'R'):
        for f in ('index', 'middle', 'ring', 'pinky'):
            for seg in (f'DEF-f_{f}.01.{s}.01', f'DEF-f_{f}.02.{s}', f'DEF-f_{f}.03.{s}'):
                r[seg] = (curl, 0, 0)
        r[f'DEF-thumb.02.{s}'] = (thumb, 0, 0)
    return r


# He faces -Y. +X about the armature X axis tips an upward bone forwards (-Y) / a downward bone backwards (+Y).
# Arms hang in an A-pose at rest: +Y rotation swings the left arm (at +X) down, the right arm up.
def p_prone():
    r = {'DEF-spine': (-4, 0, 3), 'DEF-chest': (-4, 0, 2), 'DEF-neck': (-6, 0, 30), 'DEF-head': (-8, 4, 48),   # face turned onto his cheek
         'DEF-upper_arm.01.R': (8, 140, 0), 'DEF-forearm.01.R': (0, -10, 0), 'DEF-hand.R': (-15, 0, 0),         # right arm reaching past his head
         'DEF-upper_arm.01.L': (-20, 30, 0), 'DEF-forearm.01.L': (-35, 0, 0), 'DEF-hand.L': (10, 0, 0),           # left arm along his side, bent
         'DEF-thigh.01.L': (-6, 0, 4), 'DEF-shin.01.L': (22, 0, 0), 'DEF-foot.L': (45, 0, 0),
         'DEF-thigh.01.R': (4, 0, -5), 'DEF-shin.01.R': (6, 0, 0), 'DEF-foot.R': (50, 0, 0)}
    return fingers(r, 25)


def p_supine():
    r = {'DEF-spine': (-3, 0, 0), 'DEF-chest': (-2, 0, 0), 'DEF-neck': (-10, 0, 12), 'DEF-head': (-12, 10, 22),
         'DEF-upper_arm.01.R': (-6, -22, 0), 'DEF-forearm.01.R': (-25, 0, 0),   # both arms down by his sides: on the aisle, clear of the washroom
         'DEF-upper_arm.01.L': (-6, 22, 0), 'DEF-forearm.01.L': (-25, 0, 0),
         'DEF-thigh.01.L': (0, 0, 6), 'DEF-thigh.01.R': (0, 0, -7), 'DEF-shin.01.L': (6, 0, 0), 'DEF-shin.01.R': (4, 0, 0),
         'DEF-foot.L': (-25, 0, 14), 'DEF-foot.R': (-25, 0, -16)}
    return fingers(r, 35)


def p_sit():
    r = {'DEF-spine': (10, 0, 0), 'DEF-chest': (4, 0, 3), 'DEF-neck': (8, 0, 4), 'DEF-head': (8, 16, 6),     # slumped, head fallen to one side, face still up
         'DEF-upper_arm.01.R': (6, -25, 0), 'DEF-forearm.01.R': (-30, 0, 0),
         'DEF-upper_arm.01.L': (6, 25, 0), 'DEF-forearm.01.L': (-30, 0, 0),
         'DEF-thigh.01.L': (-80, 0, 8), 'DEF-shin.01.L': (55, 0, 0), 'DEF-foot.L': (-20, 0, 0),
         'DEF-thigh.01.R': (-84, 0, -10), 'DEF-shin.01.R': (40, 0, 0), 'DEF-foot.R': (-25, 0, 0)}
    return fingers(r, 40)


def p_piano():
    # sat bolt upright on the piano stool, hands laid on the keys, head bowed right over them (carriage 3's rare scare)
    r = {'DEF-spine': (-4, 0, 0), 'DEF-chest': (12, 0, 0), 'DEF-neck': (28, 0, 0), 'DEF-head': (42, 0, 18),
         'DEF-upper_arm.01.R': (-38, -22, 0), 'DEF-forearm.01.R': (-62, 0, 0), 'DEF-hand.R': (22, 0, 0),
         'DEF-upper_arm.01.L': (-38, 22, 0), 'DEF-forearm.01.L': (-62, 0, 0), 'DEF-hand.L': (22, 0, 0),
         'DEF-thigh.01.L': (-86, 0, 10), 'DEF-shin.01.L': (84, 0, 0), 'DEF-foot.L': (6, 0, 0),
         'DEF-thigh.01.R': (-86, 0, -10), 'DEF-shin.01.R': (84, 0, 0), 'DEF-foot.R': (6, 0, 0)}
    return fingers(r, 22, 4)


CLIPS = [('Prone', p_prone), ('Supine', p_supine), ('Sit', p_sit), ('Piano', p_piano)]


def build():
    objs = load()
    arm = objs['HaleRig']
    ad = arm.animation_data_create()
    for name, fn in CLIPS:
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ad.action = act
        rots = fn()
        for f in (0, 1):
            pose(arm, f, rots)
        tr = ad.nla_tracks.new()
        tr.name = name
        tr.strips.new(name, 0, act)
        ad.action = None
    for pb in arm.pose.bones:                     # export in the rest pose
        pb.rotation_quaternion = (1, 0, 0, 0)
    hips = arm.data.bones['DEF-hips'].head_local
    chest = arm.data.bones['DEF-chest']
    return dict(meta={'clips': [c[0] for c in CLIPS], 'hipsHeight': round(hips.z, 3),
                      'credit': 'Secret Agent by Jonas Dichelle (Blend Swap #19271), CC-BY',
                      'pocket': [0.095, round(chest.head_local.z + 0.2, 3), -0.11]})


def preview():
    lights = [((1.5, -2.5, 2.5), (1.0, 0.9, 0.8), 400, 0.4), ((-1.5, -1.0, 1.6), (0.6, 0.7, 0.9), 150, 0.5)]
    return dict(cam_loc=(1.2, -3.2, 1.3), cam_target=(0, 0, 0.95), lights=lights, lens=40, samples=24)
