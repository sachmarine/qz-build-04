"""
ASSET: creature  ->  assets/models/creature.glb

THE MOURNER — an original creature for THE LAST TRAIN.
A gaunt figure about 2.4 m tall, stooped under the carriage ceiling, wrapped in
a sodden grey burial veil with a face pressed into the cloth from the inside —
eyes, nose and a long open mouth. Bare ashen arms hang to its knees and end in
long, slightly curled fingers. A tattered dark robe hides its legs, leaving
long bare feet.

Rigged with a 20-bone armature; skin weights are computed from distances to
the bones so every part deforms smoothly. Animation clips (exported as glTF
animations, played with THREE.AnimationMixer):
    Idle    2.4 s loop   breathing, head tilted, sudden neck twitches
    Walk    1.6 s loop   ~1.1 m/s, stooped, arms dangling with lag
    Run     0.8 s loop   ~3.3 m/s, lurching, both arms reaching forward
    Rattle  1.0 s loop   hands on a door handle ~0.7 m ahead, shaking it
    Crawl   0.6 s loop   the chase: drops onto all fours and gallops like an animal
The model faces Blender -Y (Three.js +Z); feet at the origin.
"""
import math
import random
import bmesh
from mathutils import Vector, Matrix, Quaternion, Euler
from lib import core as C

bpy = C.bpy
FPS = 30

# ----------------------------------------------------------------- skeleton
B = {
    'hips': ((0, 0, 1.22), (0, 0, 1.38), None),
    'spine': ((0, 0, 1.38), (0, 0.01, 1.66), 'hips'),
    'chest': ((0, 0.01, 1.66), (0, 0, 1.96), 'spine'),
    'neck': ((0, 0, 1.96), (0, -0.04, 2.12), 'chest'),
    'head': ((0, -0.04, 2.12), (0, -0.06, 2.40), 'neck'),
}
for side, s in (('L', 1), ('R', -1)):
    B.update({
        f'shoulder.{side}': ((s * 0.05, 0, 1.92), (s * 0.22, 0.02, 1.90), 'chest'),
        f'upperarm.{side}': ((s * 0.22, 0.02, 1.90), (s * 0.27, 0.03, 1.40), f'shoulder.{side}'),
        f'forearm.{side}': ((s * 0.27, 0.03, 1.40), (s * 0.30, 0.0, 0.92), f'upperarm.{side}'),
        f'hand.{side}': ((s * 0.30, 0.0, 0.92), (s * 0.31, -0.01, 0.78), f'forearm.{side}'),
        f'thigh.{side}': ((s * 0.11, 0, 1.24), (s * 0.12, 0, 0.68), 'hips'),
        f'shin.{side}': ((s * 0.12, 0, 0.68), (s * 0.12, 0.03, 0.10), f'thigh.{side}'),
        f'foot.{side}': ((s * 0.12, 0.03, 0.10), (s * 0.12, -0.17, 0.02), f'shin.{side}'),
    })


def make_armature():
    ad = bpy.data.armatures.new('MournerRig')
    arm = C.link(bpy.data.objects.new('Mourner', ad))
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (h, t, parent) in B.items():
        eb = ad.edit_bones.new(name)
        eb.head, eb.tail = h, t
        eb.roll = 0
        if parent:
            eb.parent = ad.edit_bones[parent]
            eb.use_connect = (Vector(ad.edit_bones[parent].tail) - Vector(h)).length < 1e-4
    bpy.ops.object.mode_set(mode='OBJECT')
    arm['tags'] = ['creature']
    return arm


# --------------------------------------------------------------- mesh build
class Body:
    """bmesh builder that remembers which bones may influence each vertex."""

    def __init__(self):
        self.bm = bmesh.new()
        self.allowed = []

    def v(self, co, bones):
        self.allowed.append(bones)
        return self.bm.verts.new(co)

    def face(self, vs, mat):
        f = self.bm.faces.new(vs)
        f.material_index = mat
        f.smooth = True
        return f

    def tube(self, pts, radii, bones, mat, seg=10, squash=1.0, cap0=True, cap1=True):
        pts = [Vector(p) for p in pts]
        rings = []
        for i, (p, r) in enumerate(zip(pts, radii)):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
            n1 = t.cross(ref).normalized()
            n2 = t.cross(n1).normalized()
            rings.append([self.v(p + r * (math.cos(a) * n1 + squash * math.sin(a) * n2), bones)
                          for a in (2 * math.pi * k / seg for k in range(seg))])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                self.face((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]), mat)
        for ring, p, flip in ((rings[0], pts[0], True), (rings[-1], pts[-1], False)):
            if (flip and cap0) or (not flip and cap1):
                c = self.v(p, bones)
                for k in range(seg):
                    vs = (ring[k], ring[(k + 1) % seg], c)
                    self.face(vs[::-1] if not flip else vs, mat)
        return rings

    def lathe(self, rows, bones, mat, seg=48, shape=None, tatter=0.0, seed=0, cut=None):
        """rows: [(z, rx, ry, cy)] top to bottom. shape(a, z, x, y) -> (dx, dy, dz) tweak."""
        rnd = random.Random(seed)
        grid = []
        top = self.v((0, rows[0][3], rows[0][0] + 0.005), bones)
        for z, rx, ry, cy in rows:
            ring = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                x, y = rx * math.cos(a), cy + ry * math.sin(a)
                dx, dy, dz = shape(a, z, x, y) if shape else (0, 0, 0)
                ring.append(self.v((x + dx, y + dy, z + dz), bones))
            grid.append(ring)
        for k in range(seg):
            self.face((grid[0][(k + 1) % seg], grid[0][k], top), mat)
        n = len(grid)
        strips = [rnd.random() for _ in range(seg)]
        for i in range(n - 1):
            for k in range(seg):
                # tattered hem: drop faces in ragged vertical strips near the bottom
                if tatter and i >= n - 4 and strips[k] < tatter * (i - (n - 5)) / 4:
                    continue
                if cut and cut(2 * math.pi * (k + 0.5) / seg, rows[i + 1][0]):
                    continue
                self.face((grid[i][k], grid[i][(k + 1) % seg], grid[i + 1][(k + 1) % seg], grid[i + 1][k]), mat)
        return grid


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (p - (a + ab * t)).length


def build_mesh(arm):
    body = Body()
    SKIN, SHROUD, ROBE = 0, 1, 2
    rnd = random.Random(7)

    # --- veil over head and shoulders, with a face pressed through it
    def veil_rows():
        prof = [(2.48, .02, .02, -.07), (2.46, .05, .06, -.066), (2.42, .075, .088, -.062), (2.36, .09, .105, -.06),
                (2.29, .095, .112, -.058), (2.22, .09, .108, -.055), (2.16, .075, .095, -.045), (2.10, .08, .095, -.03),
                (2.04, .15, .11, -.01), (1.98, .24, .13, 0), (1.92, .28, .14, 0), (1.85, .29, .15, 0),
                (1.70, .28, .16, 0), (1.55, .27, .17, 0), (1.40, .27, .18, 0), (1.15, .28, .19, 0)]
        zs = []
        z = 2.48
        while z > 1.15 - 1e-6:
            zs.append(z)
            z -= 0.011 if z > 2.08 else 0.04
        zs.append(1.15)
        rows = []
        for z in zs:
            for (za, *ra), (zb, *rb) in zip(prof, prof[1:]):
                if zb <= z <= za:
                    t = (za - z) / (za - zb)
                    rows.append((z, *[x + (y - x) * t for x, y in zip(ra, rb)]))
                    break
        return rows

    def face_relief(a, z, x, y):
        front = max(0.0, -math.sin(a))            # -Y is the face
        g = lambda dx, dz, sx, sz: math.exp(-((dx / sx) ** 2 + (dz / sz) ** 2))
        k = 0.0
        if 2.10 < z < 2.45 and front > 0.3:
            k -= 0.34 * (g(x - 0.04, z - 2.335, .02, .018) + g(x + 0.04, z - 2.335, .02, .018))     # eye sockets
            k += 0.14 * g(x, z - 2.285, .015, .03)                                                   # nose
            k -= 0.40 * g(x, z - 2.195, .019, .055)                                                  # long gaping mouth
            k += 0.06 * (g(x - 0.065, z - 2.26, .025, .03) + g(x + 0.065, z - 2.26, .025, .03))      # cheekbones
        fold = 0.0
        if z < 2.0:   # hanging folds, heavier toward the hem
            fold = (0.035 + 0.05 * (2.0 - z)) * math.sin(9 * a + 1.7 * math.sin(3 * a)) * (0.6 + 0.4 * math.sin(5 * a))
        dz = 0.0
        if z < 1.3:    # ragged hem, longer at the back
            dz = -0.14 * rnd.random() - 0.22 * max(0.0, math.sin(a))
        s = k * front + fold
        return (x * s, (y + 0.06) * s, dz)

    veil_bones = ('head', 'neck', 'chest', 'spine', 'shoulder.L', 'shoulder.R', 'upperarm.L', 'upperarm.R')
    body.lathe(veil_rows(), veil_bones, SHROUD, seg=48, shape=face_relief, tatter=0.6, seed=3,
               cut=lambda a, z: abs(math.cos(a)) > 0.66 + 0.12 * math.sin(z * 47 + a * 3) and z < 1.8 - 0.05 * math.sin(a * 11))          # side slits: the arms hang free

    # --- robe from the waist down
    robe_rows = []
    for i in range(14):
        t = i / 13
        robe_rows.append((1.34 - t * 1.02, 0.15 + 0.14 * t, 0.12 + 0.13 * t, 0.0))
    rr = random.Random(11)
    body.lathe(robe_rows, ('hips', 'spine', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R'), ROBE, seg=36,
               shape=lambda a, z, x, y: (x * 0.06 * math.sin(7 * a), y * 0.06 * math.sin(7 * a),
                                         (-0.1 * rr.random() if z < 0.45 else 0.0)), tatter=0.5, seed=5)

    # --- emaciated torso (mostly hidden) and limbs
    body.tube([(0, 0, 1.18), (0, 0.01, 1.5), (0, 0.01, 1.8), (0, 0, 1.98)], [.11, .095, .13, .08],
              ('hips', 'spine', 'chest', 'neck'), SKIN, seg=12, squash=0.7)
    for side, s in (('L', 1), ('R', -1)):
        ab = (f'shoulder.{side}', f'upperarm.{side}', f'forearm.{side}', f'hand.{side}', 'chest')
        body.tube([(s * .15, .01, 1.91), (s * .245, .025, 1.65), (s * .27, .03, 1.40), (s * .285, .015, 1.16), (s * .30, 0, .93)],
                  [.05, .038, .042, .03, .024], ab, SKIN, seg=10)
        body.tube([(s * .30, 0, .945), (s * .305, -.005, .86), (s * .31, -.01, .79)], [.024, .032, .028],
                  (f'hand.{side}', f'forearm.{side}'), SKIN, seg=10, squash=0.45)
        for j, yo in enumerate((-.033, -.011, .011, .033)):
            ln = 1.0 - 0.12 * abs(j - 1.5)
            x0 = s * 0.31
            pts = [(x0, yo - .01, .785), (x0 + s * .006, yo - .015, .785 - .12 * ln),
                   (x0 - s * .004, yo - .025, .785 - .21 * ln), (x0 - s * .018, yo - .03, .785 - .27 * ln)]
            body.tube(pts, [.0105, .009, .007, .0025], (f'hand.{side}',), SKIN, seg=6)
        body.tube([(s * .295, -.03, .87), (s * .285, -.06, .79), (s * .275, -.075, .73)], [.011, .009, .004],
                  (f'hand.{side}',), SKIN, seg=6)
        lb = ('hips', f'thigh.{side}', f'shin.{side}', f'foot.{side}')
        body.tube([(s * .11, 0, 1.24), (s * .118, 0, .96), (s * .12, 0, .68), (s * .12, .015, .40), (s * .12, .03, .11)],
                  [.06, .05, .045, .036, .03], lb, SKIN, seg=10)
        body.tube([(s * .12, .06, .045), (s * .12, -.03, .035), (s * .12, -.17, .018)], [.035, .038, .02],
                  (f'foot.{side}', f'shin.{side}'), SKIN, seg=8, squash=0.5)

    me = bpy.data.meshes.new('MournerMesh')
    body.bm.to_mesh(me)
    allowed = body.allowed
    body.bm.free()
    for m in (C.pbr('MournerSkin', 'skin', tile=0.35), C.pbr('MournerShroud', 'shroud', tile=0.6),
              C.pbr('MournerRobe', 'shroud', tile=0.5, seed=91, base_tint=(0.45, 0.42, 0.42))):
        me.materials.append(m)
    obj = C.link(bpy.data.objects.new('MournerBody', me))
    obj['tags'] = ['creature']

    # --- skin weights: inverse-distance to allowed bones, best 3, normalised
    segs = {n: (Vector(h), Vector(t)) for n, (h, t, _) in B.items()}
    groups = {n: obj.vertex_groups.new(name=n) for n in B}
    for v, bones in zip(me.vertices, allowed):
        ws = sorted(((1.0 / (seg_dist(v.co, *segs[b]) + 0.015) ** 4, b) for b in bones), reverse=True)[:3]
        tot = sum(w for w, _ in ws)
        for w, b in ws:
            groups[b].add([v.index], w / tot, 'REPLACE')
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    obj.parent = arm
    return obj


# --------------------------------------------------------------- animation
def _rest_rot(arm, name):
    return arm.data.bones[name].matrix_local.to_3x3().to_quaternion()


def pose(arm, frame, rots, hips_loc=(0, 0, 0)):
    """rots: {bone: (x, y, z) degrees}, rotations about ARMATURE axes at the bone (FK, relative to parent).
    +X pitches a bone toward the face (-Y) for upward bones and toward the back for downward bones."""
    for name in B:
        pb = arm.pose.bones[name]
        x, y, z = rots.get(name, (0, 0, 0))
        q_world = Euler((math.radians(x), math.radians(y), math.radians(z)), 'XYZ').to_quaternion()
        r = _rest_rot(arm, name)
        pb.rotation_quaternion = r.inverted() @ q_world @ r
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=name)
    hb = arm.pose.bones['hips']
    hb.location = _rest_rot(arm, 'hips').inverted() @ Vector(hips_loc)
    hb.keyframe_insert('location', frame=frame, group='hips')


def legs(p, amp, knee, lift=0.0):
    r = {}
    for side, ph in (('L', 0.0), ('R', math.pi)):
        th = -amp * math.sin(p + ph)
        sh = 8 + knee * max(0.0, math.cos(p + ph))
        r[f'thigh.{side}'] = (th - lift, 0, 0)
        r[f'shin.{side}'] = (sh, 0, 0)
        r[f'foot.{side}'] = (-(th + sh) * 0.6, 0, 0)
    return r


def clip_walk(f, n=48):
    p = 2 * math.pi * f / n
    r = legs(p, 24, 40)
    tw = {29: -8, 30: -8, 31: -8}.get(f, 14)               # a sudden head tic
    r.update({'hips': (0, 4 * math.sin(p), 5 * math.sin(p)), 'spine': (18, 0, -3 * math.sin(p)),
              'chest': (14, 3 * math.sin(p + 1), 0), 'neck': (12, 0, 0), 'head': (18 + 4 * math.sin(2 * p), tw, 0)})
    for side, s in (('L', 1), ('R', -1)):
        ph = 0 if s > 0 else math.pi
        r[f'upperarm.{side}'] = (14 * math.sin(p + ph - 0.4), -6 * s, 0)
        r[f'forearm.{side}'] = (-12 - 10 * max(0.0, -math.sin(p + ph - 0.9)), 0, 0)
        r[f'hand.{side}'] = (-8 + 6 * math.sin(p + ph - 1.4), 0, 0)
    return r, (0, 0, -0.02 + 0.025 * math.cos(2 * p))


def clip_run(f, n=24):
    p = 2 * math.pi * f / n
    r = legs(p, 45, 70, lift=8)
    r.update({'hips': (0, 8 * math.sin(p), 10 * math.sin(p)), 'spine': (32, 0, -5 * math.sin(p)), 'chest': (22, 0, 0),
              'neck': (-12, 0, 0), 'head': (-8 + 6 * math.sin(2 * p), 10 * math.sin(p), 0)})
    for side, s in (('L', 1), ('R', -1)):
        ph = 0 if s > 0 else math.pi
        r[f'shoulder.{side}'] = (-10, 0, 0)
        r[f'upperarm.{side}'] = (-72 + 25 * math.sin(p + ph - 0.3), -10 * s, 0)
        r[f'forearm.{side}'] = (-15 - 12 * math.sin(p + ph), 0, 0)
        r[f'hand.{side}'] = (-20, 0, 0)
    return r, (0, 0, -0.07 + 0.05 * math.cos(2 * p))


def clip_idle(f, n=72):
    p = 2 * math.pi * f / n
    tw = -22 if 50 <= f <= 53 else 16 + 3 * math.sin(p)
    r = {'spine': (20 + 2 * math.sin(p), 0, 0), 'chest': (12 + 3 * math.sin(p), 0, 0), 'neck': (15, 0, 0),
         'head': (25, tw, 0)}
    for side, s in (('L', 1), ('R', -1)):
        r[f'upperarm.{side}'] = (3 * math.sin(p + s), -4 * s, 0)
        r[f'forearm.{side}'] = (-10, 0, 0)
        r[f'hand.{side}'] = (-8 + 3 * math.sin(p + 1), 0, 0)
        r[f'thigh.{side}'] = (-6, 0, 0)
        r[f'shin.{side}'] = (12, 0, 0)
        r[f'foot.{side}'] = (-6, 0, 0)
    return r, (0, 0, -0.03)


def clip_rattle(f, n=30):
    """Upright, hands gripping a door handle about 0.7 m in front of it."""
    jit = 6 if f % 4 < 2 else -6
    r = {'spine': (8, 0, 0), 'chest': (6, 0, 0), 'neck': (4, 0, 0), 'head': (8, 18, 0)}
    for side, s in (('L', 1), ('R', -1)):
        r[f'shoulder.{side}'] = (0, 0, 3 * s * (1 if f % 4 < 2 else -1))
        r[f'upperarm.{side}'] = (-34, 0, -16 * s)
        r[f'forearm.{side}'] = (-62 + jit, 0, 0)
        r[f'hand.{side}'] = (-10 - jit, 0, 0)
        r[f'thigh.{side}'] = (-4, 0, 0)
        r[f'shin.{side}'] = (8, 0, 0)
        r[f'foot.{side}'] = (-4, 0, 0)
    return r, (0, 0, -0.02)


def clip_crawl(f, n=18):
    """Four-legged gallop: torso near horizontal, arms as forelegs, head up and forward."""
    p = 2 * math.pi * f / n
    fore, hind = math.sin(p), math.sin(p + 2.2)
    r = {'hips': (0, 4 * math.sin(p), 0), 'spine': (62 + 8 * math.sin(p + 0.5), 0, 0), 'chest': (30 + 6 * math.sin(p + 1), 0, 0),
         'neck': (-48, 0, 0), 'head': (-34 + 8 * math.sin(2 * p), 8 * math.sin(p), 0)}
    for side, s, ph in (('L', 1, 0.0), ('R', -1, 0.45)):
        a = math.sin(p + ph)
        r[f'shoulder.{side}'] = (0, 0, 0)
        r[f'upperarm.{side}'] = (-104 + 32 * a, -8 * s, 0)
        r[f'forearm.{side}'] = (12 + 30 * max(0.0, math.cos(p + ph)), 0, 0)
        r[f'hand.{side}'] = (40 - 20 * a, 0, 0)
        h = math.sin(p + 2.2 + ph)
        r[f'thigh.{side}'] = (-70 + 34 * h, 0, 8 * s)
        r[f'shin.{side}'] = (75 - 25 * h, 0, 0)
        r[f'foot.{side}'] = (-25, 0, 0)
    return r, (0, 0, -0.40 + 0.07 * math.cos(2 * p))


CLIPS = [('Idle', clip_idle, 72, 3), ('Walk', clip_walk, 48, 1), ('Run', clip_run, 24, 1), ('Rattle', clip_rattle, 30, 1),
         ('Crawl', clip_crawl, 18, 1)]


def animate(arm):
    bpy.context.scene.render.fps = FPS
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    ad = arm.animation_data_create()
    for name, fn, n, step in CLIPS:
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ad.action = act
        frames = sorted(set(list(range(0, n, step)) + [n]))
        for f in frames:
            rots, loc = fn(f % n, n)
            pose(arm, f, rots, loc)
        track = ad.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, act)
        ad.action = None


def build():
    arm = make_armature()
    build_mesh(arm)
    animate(arm)
    return dict(meta={'height': 2.43, 'clips': [c[0] for c in CLIPS], 'walkSpeed': 1.1, 'runSpeed': 3.3, 'crawlSpeed': 3.6})


def preview():
    arm = bpy.data.objects['Mourner']
    for t in arm.animation_data.nla_tracks:
        t.mute = t.name != 'Walk'
    bpy.context.scene.frame_set(8)
    lights = [((1.0, -1.8, 2.7), (1.0, 0.7, 0.45), 700, 0.3), ((-1.4, -1.2, 1.4), (0.5, 0.6, 0.8), 250, 0.5),
              ((0, 1.2, 2.2), (1.0, 0.3, 0.2), 300, 0.3)]
    return dict(cam_loc=(1.0, -3.6, 1.35), cam_target=(0, 0, 1.2), lights=lights, lens=30, samples=40)
