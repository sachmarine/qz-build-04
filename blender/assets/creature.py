"""
ASSET: creature  ->  assets/models/creature.glb

THE MOURNER — an original creature for THE LAST TRAIN. (Clips: Idle, Notice, Walk, Run, Rattle, Crawl.)
A gaunt, emaciated figure about 2.4 m tall, stooped under the carriage ceiling.
Its body is oily black, ribs and spine showing, and wet tendrils hang from its
head, shoulders and hips down to the floor, trailing behind it. Its face is a
long cracked bone mask with hollow eye sockets and a gaping black mouth. Thin
arms hang below its knees and end in long clawed fingers.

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
    DRESS, SKIN, GLOVE, THREAD, METAL = 0, 1, 2, 3, 4
    rnd = random.Random(7)
    FRONT = 1.5 * math.pi                         # lathe angle that faces -Y (the face)

    def rows(prof, step):
        out, z = [], prof[0][0]
        while z > prof[-1][0] - 1e-6:
            for (za, *ra), (zb, *rb) in zip(prof, prof[1:]):
                if zb <= z <= za:
                    t = (za - z) / (za - zb)
                    out.append((z, *[x + (y - x) * t for x, y in zip(ra, rb)]))
                    break
            z -= step
        return out

    # --- head: bald porcelain egg, a stitched seam down the front, NO eyes, a mouth pressed shut
    SXY, SZ = 0.8, 0.84                                             # head size relative to the original sketch
    hz = lambda z: 2.05 + (z - 2.05) * SZ
    head = [(hz(z), rx * SXY, ry * SXY, cy * SXY) for z, rx, ry, cy in
            [(2.53, .02, .02, .0), (2.50, .07, .075, .0), (2.45, .095, .105, .0), (2.37, .105, .118, .0),
             (2.29, .1, .115, -.004), (2.21, .088, .104, -.008), (2.14, .07, .09, -.01), (2.09, .05, .065, -.004), (2.05, .038, .045, 0)]]

    def face(a, z, x, y):
        d = a - FRONT
        z = 2.05 + (z - 2.05) / SZ                                       # features placed in the sketch's heights
        g = lambda dd, dz, sd, sz: math.exp(-((dd / sd) ** 2 + (dz / sz) ** 2))
        k = 0.05 * g(d, z - 2.43, 0.09, 0.1) + 0.03 * g(d, z - 2.33, 0.05, 0.08)                  # raised seam ridge
        k -= 0.06 * (g(d - .38, z - 2.31, .2, .04) + g(d + .38, z - 2.31, .2, .04))                 # smooth, blind hollows
        k -= 0.05 * (g(d - .62, z - 2.2, .14, .06) + g(d + .62, z - 2.2, .14, .06))                 # gaunt cheeks
        k += 0.035 * g(d, z - 2.25, 0.06, 0.035)                                                      # a ghost of a nose
        k -= 0.03 * g(d, z - 2.165, 0.22, 0.006)                                                      # mouth pressed shut
        return (x * k, y * k, 0.0)

    # smooth egg profile (a polyline outline shows rings in the shading)
    top, bot = hz(2.535), hz(2.05)
    hrows = []
    z = top
    while z >= bot - 1e-6:
        t = (top - z) / (top - bot)
        r = max(0.03, 0.106 * SXY * math.sin(math.pi * min(1.0, t ** 0.88)) ** 0.62)
        hrows.append((z, r, r * 1.1, -0.006 * SXY * math.sin(math.pi * t)))
        z -= 0.004
    body.lathe(hrows, ('head', 'neck'), SKIN, seg=64, shape=face)
    for i in range(9):                                                         # cross-stitches over the seam
        z = hz(2.49 - i * 0.026)
        ry = next(ry for (zz, rx, ry, cy) in hrows if zz <= z)
        yz = -(ry * (1 + 0.04) + 0.004)
        body.tube([(-0.009, yz + 0.002, z + 0.003), (0, yz, z), (0.009, yz + 0.002, z - 0.003)], [.0018, .002, .0018], ('head',), THREAD, seg=4)

    # --- long neck and a high collar
    body.tube([(0, 0, 1.95), (0, -.005, 2.06)], [.035, .032], ('neck', 'head'), SKIN, seg=12)
    body.lathe([(2.06, .045, .045, 0), (2.0, .05, .05, 0), (1.94, .06, .058, 0)], ('neck', 'chest'), DRESS, seg=24)

    # --- bodice: tight waist, narrow shoulders
    bod = [(1.95, .07, .06, 0), (1.9, .17, .09, 0), (1.8, .16, .1, 0), (1.62, .13, .095, 0), (1.45, .1, .08, 0), (1.32, .11, .085, 0), (1.22, .14, .1, 0)]
    body.lathe(rows(bod, 0.03), ('chest', 'spine', 'hips', 'neck'), DRESS, seg=32,
               shape=lambda a, z, x, y: (0, 0.012 * math.sin(a * 14) * (1 if z < 1.85 else 0), 0))        # seams

    # --- skirt: sweeps to the floor, ragged hem, a train dragging behind her
    sk = []
    for i in range(22):
        t = i / 21
        sk.append((1.24 - t * 1.24, 0.14 + 0.36 * t ** 1.3, 0.11 + 0.3 * t ** 1.3, 0.12 * t ** 2))
    body.lathe(sk, ('hips', 'spine', 'thigh.L', 'thigh.R', 'shin.L', 'shin.R'), DRESS, seg=56, tatter=0.55, seed=5,
               shape=lambda a, z, x, y: (x * 0.07 * math.sin(9 * a + 2 * math.sin(3 * a)) * (1.2 - z),
                                         y * 0.07 * math.sin(9 * a + 2 * math.sin(3 * a)) * (1.2 - z),
                                         (-0.06 * rnd.random() if z < 0.15 else 0.0)))

    # --- arms: puffed shoulders, fitted sleeves, long gloved fingers
    for side, s in (('L', 1), ('R', -1)):
        ab = (f'shoulder.{side}', f'upperarm.{side}', 'chest')
        body.tube([(s * .14, .0, 1.92), (s * .21, .01, 1.88), (s * .25, .02, 1.78)], [.05, .075, .045], ab, DRESS, seg=14)       # puff
        body.tube([(s * .24, .025, 1.8), (s * .265, .03, 1.5), (s * .28, .02, 1.25), (s * .3, 0, .96)], [.038, .032, .03, .026],
                  (f'upperarm.{side}', f'forearm.{side}', f'hand.{side}'), DRESS, seg=12)
        body.tube([(s * .30, 0, .97), (s * .305, -.005, .86), (s * .31, -.01, .79)], [.022, .03, .026],
                  (f'hand.{side}', f'forearm.{side}'), GLOVE, seg=10, squash=0.45)
        for j, yo in enumerate((-.036, -.012, .012, .036)):
            ln = 1.45 * (1.0 - 0.1 * abs(j - 1.5))
            x0 = s * 0.31
            pts = [(x0, yo - .01, .785), (x0 + s * .008, yo - .016, .785 - .11 * ln), (x0 - s * .004, yo - .03, .785 - .2 * ln),
                   (x0 - s * .018, yo - .045, .785 - .27 * ln), (x0 - s * .026, yo - .06, .785 - .31 * ln)]
            body.tube(pts, [.0085, .0075, .006, .004, .0012], (f'hand.{side}',), GLOVE, seg=6)
        body.tube([(s * .295, -.03, .87), (s * .28, -.065, .78), (s * .27, -.09, .72)], [.0095, .007, .0015], (f'hand.{side}',), GLOVE, seg=6)
        # thin legs (mostly hidden by the skirt) so she still has something to crawl on
        lb = ('hips', f'thigh.{side}', f'shin.{side}', f'foot.{side}')
        body.tube([(s * .1, 0, 1.2), (s * .11, 0, .68), (s * .115, .02, .1)], [.045, .032, .02], lb, GLOVE, seg=8)
        body.tube([(s * .115, .05, .04), (s * .115, -.16, .015)], [.025, .006], (f'foot.{side}', f'shin.{side}'), GLOVE, seg=6, squash=0.5)

    # --- a long needle in her right hand, pins in her left shoulder
    body.tube([(-.32, -.06, .74), (-.33, -.12, .5), (-.335, -.15, .36)], [.004, .003, .0008], ('hand.R',), METAL, seg=6)
    for i in range(7):
        a = 0.3 + i * 0.32
        base = Vector((0.19 + 0.04 * math.cos(a), 0.02 * math.sin(a * 2), 1.9 + 0.03 * math.sin(a)))
        tip = base + Vector((0.05 + 0.04 * math.cos(a), -0.03 + 0.05 * math.sin(a), 0.08 + 0.03 * math.sin(a * 1.7)))
        body.tube([base, tip], [.0028, .0012], ('shoulder.L', 'chest'), METAL, seg=5)
        body.tube([tip, tip + (tip - base).normalized() * 0.008], [.006, .001], ('shoulder.L', 'chest'), METAL, seg=6)   # pin head

    # --- loose threads hanging from the dress (they sway in the game)
    def thread(p0, length, bones, seed):
        rs = random.Random(seed)
        pts, p = [], Vector(p0)
        for i in range(6):
            pts.append(p.copy())
            p = p + Vector((rs.uniform(-.012, .012), rs.uniform(-.012, .012), -length / 5))
            if p.z < 0.01:
                p.z = 0.01
        body.tube(pts, [.0025] * 5 + [.001], bones, THREAD, seg=4, cap0=False)

    sd = 300
    for i in range(14):                                               # from the waist and skirt seams
        a = rnd.uniform(0, 2 * math.pi)
        z = rnd.uniform(0.9, 1.3)
        rr = 0.14 + 0.3 * max(0.0, (1.24 - z) / 1.24) ** 1.3
        thread((rr * math.cos(a) * 1.04, rr * 0.82 * math.sin(a), z), rnd.uniform(0.25, 0.7), ('hips', 'spine'), sd); sd += 1
    for side, s in (('L', 1), ('R', -1)):                             # and from the sleeves
        for i in range(4):
            t = rnd.uniform(0.2, 0.9)
            thread((s * (0.25 + 0.05 * t), 0.02, 1.78 - 0.8 * t), rnd.uniform(0.15, 0.4), (f'upperarm.{side}', f'forearm.{side}'), sd); sd += 1

    me = bpy.data.meshes.new('MournerMesh')
    body.bm.to_mesh(me)
    allowed = body.allowed
    body.bm.free()
    for m in (C.pbr('MournerDress', 'velvet', tile=0.35, tone='#0e0b0c', worn='#221b1d', seed=31),
              C.pbr('MournerPorcelain', 'porcelain', tile=0.3),
              C.pbr('MournerGlove', 'tar', tile=0.5, seed=127),
              C.pbr('MournerThread', base=(0.012, 0.01, 0.01), rough=0.7),
              C.pbr('MournerSteel', base=(0.55, 0.55, 0.56), rough=0.28, metal=1.0)):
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
    """Broken, limping gait: the right leg drags, hips hitch, shoulders uneven, head hanging at a wrong angle."""
    p = 2 * math.pi * f / n
    r = {}
    for side, ph, amp, knee in (('L', 0.0, 26, 42), ('R', math.pi, 12, 14)):   # right leg barely lifts: it drags
        th = -amp * math.sin(p + ph)
        r[f'thigh.{side}'] = (th, 0, 0)
        r[f'shin.{side}'] = (8 + knee * max(0.0, math.cos(p + ph)), 0, 0)
        r[f'foot.{side}'] = (-th * 0.4 + (10 if side == 'R' else 0), 0, 0)
    hitch = max(0.0, math.sin(p)) ** 3                                   # a lurch each time the bad leg takes weight
    snap = {20: 1, 21: 1, 22: 0.6}.get(f, 0)                              # the head snaps upright, then falls again
    r.update({'hips': (0, 5 * math.sin(p), 9 * math.sin(p) + 6 * hitch),
              'spine': (22 + 4 * hitch, 0, -5 * math.sin(p)), 'chest': (16, 5 * math.sin(p + 1), 6),
              'neck': (20 - 18 * snap, 0, 10), 'head': (24 + 5 * math.sin(2 * p) - 20 * snap, 10 * math.sin(p * 0.5), 26 - 30 * snap)})
    for side, s in (('L', 1), ('R', -1)):
        ph = 0 if s > 0 else math.pi
        lag = p + ph - 0.7                                                 # arms swing late, like dead weight
        r[f'shoulder.{side}'] = (0, 0, (8 if s > 0 else -2))              # one shoulder higher than the other
        r[f'upperarm.{side}'] = (10 * math.sin(lag), -5 * s, 4 * s * math.sin(lag))
        r[f'forearm.{side}'] = (-8 - 12 * max(0.0, -math.sin(lag - 0.5)), 0, 0)
        r[f'hand.{side}'] = (-14 + 8 * math.sin(lag - 0.9) + (18 if (f + 7 * s) % 31 < 2 else 0), 0, 0)   # finger twitches
    return r, (0, 0, -0.03 + 0.02 * math.cos(2 * p) - 0.03 * hitch)


def clip_run(f, n=24):
    p = 2 * math.pi * f / n
    r = legs(p, 45, 70, lift=8)
    r.update({'hips': (0, 8 * math.sin(p), 10 * math.sin(p)), 'spine': (34, 0, -6 * math.sin(p)), 'chest': (22, 4 * math.sin(p), 0),
              'neck': (-12, 0, 8), 'head': (-8 + 8 * math.sin(2 * p), 12 * math.sin(p), 18)})
    for side, s in (('L', 1), ('R', -1)):
        ph = 0 if s > 0 else math.pi
        r[f'shoulder.{side}'] = (-10, 0, 0)
        r[f'upperarm.{side}'] = (-72 + 25 * math.sin(p + ph - 0.3), -10 * s, 0)
        r[f'forearm.{side}'] = (-15 - 12 * math.sin(p + ph), 0, 0)
        r[f'hand.{side}'] = (-20, 0, 0)
    return r, (0, 0, -0.07 + 0.05 * math.cos(2 * p))


def clip_idle(f, n=96):
    """Heavy breathing; the head slowly tilts too far, then snaps back; fingers twitch."""
    p = 2 * math.pi * f / n
    breath = math.sin(2 * p)
    t = f / n
    tilt = 20 + 45 * min(1.0, max(0.0, (t - 0.15) / 0.55)) if t < 0.72 else 8          # slow lean... then a snap
    r = {'spine': (22 + 3 * breath, 0, 0), 'chest': (12 + 5 * breath, 0, 3), 'neck': (16, 0, 6),
         'head': (26 + 2 * breath, 8 * math.sin(p), tilt)}
    for side, s in (('L', 1), ('R', -1)):
        r[f'shoulder.{side}'] = (0, 0, 4 * breath * s)
        r[f'upperarm.{side}'] = (3 * math.sin(p + s), -4 * s, 0)
        r[f'forearm.{side}'] = (-10, 0, 0)
        tw = 22 if (f + (9 if s > 0 else 40)) % 48 < 3 else 0                              # finger twitch
        r[f'hand.{side}'] = (-8 + 3 * math.sin(p + 1) + tw, 0, 0)
        r[f'thigh.{side}'] = (-6, 0, 0)
        r[f'shin.{side}'] = (12, 0, 0)
        r[f'foot.{side}'] = (-6, 0, 0)
    return r, (0, 0, -0.03 - 0.008 * breath)


def clip_notice(f, n=24):
    """It spots you: freezes, the head jerks toward you, the body shudders."""
    k = min(1.0, f / 4)                                                   # the jerk happens in the first frames
    shake = (4 if f % 2 else -4) * (1 - f / n)
    r = {'spine': (10 + shake, 0, 0), 'chest': (4, 0, shake), 'neck': (-4 * k, 0, 0),
         'head': (-14 * k + shake, 0, 24 * (1 - k) + 6 * k)}
    for side, s in (('L', 1), ('R', -1)):
        r[f'shoulder.{side}'] = (0, 0, 6 * s * k)
        r[f'upperarm.{side}'] = (-12 * k, -14 * s * k, 0)
        r[f'forearm.{side}'] = (-26 * k, 0, 0)
        r[f'hand.{side}'] = (-30 * k + shake * 2, 0, 0)                   # fingers spread and curl
        r[f'thigh.{side}'] = (-10 * k, 0, 0)
        r[f'shin.{side}'] = (18 * k, 0, 0)
        r[f'foot.{side}'] = (-8 * k, 0, 0)
    return r, (0, 0, -0.04 * k)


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
    """Spider-like four-beat gallop: long reaching arms, rippling spine, head twisted sideways."""
    p = 2 * math.pi * f / n
    r = {'hips': (0, 6 * math.sin(p), 5 * math.sin(2 * p)),
         'spine': (62 + 9 * math.sin(p + 0.5), 0, 6 * math.sin(p + 1.2)),            # a ripple runs up the spine
         'chest': (30 + 7 * math.sin(p + 1.3), 0, -6 * math.sin(p + 2.0)),
         'neck': (-50, 0, 0), 'head': (-34 + 6 * math.sin(2 * p), 6 * math.sin(p), 38)}  # head cocked sideways
    for side, s, ph in (('L', 1, 0.0), ('R', -1, 1.7)):                                 # uneven four-beat gait
        a = math.sin(p + ph)
        reach = max(0.0, math.cos(p + ph))
        r[f'shoulder.{side}'] = (0, 0, 6 * s * a)
        r[f'upperarm.{side}'] = (-112 + 36 * a, -14 * s, 6 * s * reach)
        r[f'forearm.{side}'] = (8 + 38 * reach, 0, 0)
        r[f'hand.{side}'] = (52 - 26 * a, 0, 0)                                         # wrists bend back as they land
        h = math.sin(p + 3.1 + ph * 0.6)
        r[f'thigh.{side}'] = (-72 + 36 * h, 0, 12 * s)
        r[f'shin.{side}'] = (78 - 28 * h, 0, 0)
        r[f'foot.{side}'] = (-25, 0, 0)
    return r, (0, 0, -0.40 + 0.06 * math.cos(2 * p))


CLIPS = [('Idle', clip_idle, 96, 2), ('Notice', clip_notice, 24, 1), ('Walk', clip_walk, 48, 1), ('Run', clip_run, 24, 1), ('Rattle', clip_rattle, 30, 1),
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
