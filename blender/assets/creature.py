"""
ASSET: creature  ->  assets/models/creature.glb

THE MOURNER — an original creature for THE LAST TRAIN. (Clips: Idle, Notice, Walk, Run, Rattle, Scare, Loom, Twist.)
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
    Run     0.53 s loop  ~3.4 m/s chase sprint: rigid lean, head locked on you, arms trailing
    Rattle  1.0 s loop   hands on a door handle ~0.7 m ahead, shaking it
    Scare   0.4 s loop   the kill: lunges into your face, arms wide, head shaking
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
    DRESS, SKIN, GLOVE, THREAD, METAL, INK, HAIR, VOID, SBLOOD, STEETH, SGRIN = 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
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
    SXY, SZ = 0.93, 0.92                                             # head size relative to the original sketch
    hz = lambda z: 2.05 + (z - 2.05) * SZ
    head = [(hz(z), rx * SXY, ry * SXY, cy * SXY) for z, rx, ry, cy in
            [(2.53, .02, .02, .0), (2.50, .07, .075, .0), (2.45, .095, .105, .0), (2.37, .105, .118, .0),
             (2.29, .1, .115, -.004), (2.21, .088, .104, -.008), (2.14, .07, .09, -.01), (2.09, .05, .065, -.004), (2.05, .038, .045, 0)]]

    def face(a, z, x, y):
        d = a - FRONT
        z = 2.05 + (z - 2.05) / SZ                                       # features placed in the sketch's heights
        g = lambda dd, dz, sd, sz: math.exp(-((dd / sd) ** 2 + (dz / sz) ** 2))
        k = 0.05 * g(d, z - 2.43, 0.09, 0.1) + 0.03 * g(d, z - 2.33, 0.05, 0.08)                  # raised seam ridge
        k -= 0.34 * g(d - .37, z - 2.312, .15, .04) ** 0.7 + 0.37 * g(d + .39, z - 2.305, .16, .042) ** 0.7   # deep, empty eye sockets, not quite a matching pair
        k += 0.035 * (g(d - .37, z - 2.37, .2, .018) + g(d + .39, z - 2.365, .2, .018))             # a hard brow ridge over each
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
        r = max(0.006, 0.106 * SXY * math.sin(math.pi * min(1.0, t ** 0.88)) ** 0.62)
        hrows.append((z, r, r * 1.1, -0.006 * SXY * math.sin(math.pi * t)))
        z -= 0.004
    body.lathe(hrows, ('head', 'neck'), SKIN, seg=64, shape=face)
    for i in range(9):                                                         # cross-stitches over the seam
        z = hz(2.49 - i * 0.026)
        ry = next(ry for (zz, rx, ry, cy) in hrows if zz <= z)
        yz = -(ry * (1 + 0.04) + 0.004)
        body.tube([(-0.009, yz + 0.002, z + 0.003), (0, yz, z), (0.009, yz + 0.002, z - 0.003)], [.0018, .002, .0018], ('head',), THREAD, seg=4)

    # ---- surface helper: a point on the face, pushed out (or in) along the head's normal
    def surf(a, z, push=0.0):
        row = min(hrows, key=lambda r: abs(r[0] - z))
        _, rx, ry, cy = row
        x, y = rx * math.cos(a), cy + ry * math.sin(a)
        dx, dy, _ = face(a, z, x, y)
        n = Vector((math.cos(a) * ry, math.sin(a) * rx, 0)).normalized()
        return Vector((x + dx, y + dy, z)) + n * push, n

    # no eyes at all: each socket is lined with a matte black void that follows the hollow (nothing raised, nothing shiny)
    for s, dc, zc, rd, rz in ((1, .37, 2.312, .17, .042), (-1, .39, 2.305, .18, .046)):
        N = 16
        grid = {}
        for i in range(N + 1):
            for j in range(N + 1):
                u, w = 2 * i / N - 1, 2 * j / N - 1
                if u * u + w * w > 1.0001:
                    continue
                a = FRONT + s * dc + u * rd
                zz = zc + w * rz
                q, _ = surf(a, 2.05 + (zz - 2.05) * SZ, 0.003)
                grid[(i, j)] = body.v(q, ('head',))
        for i in range(N):
            for j in range(N):
                vs = [grid.get(k) for k in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
                if all(vs):
                    body.face(vs[::-1] if s > 0 else vs, VOID)
    # ink tears run from the bottom of each empty socket
    for s in (1, -1):
        # ink tears running from each pit down the cheek to the jaw, ending in a drip
        rs = random.Random(40 + s)
        pts, rad = [], []
        for i in range(9):
            t = i / 8
            a = FRONT + s * (0.36 - 0.06 * t) + rs.uniform(-0.025, 0.025)
            q, _ = surf(a, hz(2.29) - t * (hz(2.29) - hz(2.1)), 0.0018)
            pts.append(q); rad.append(0.0032 - 0.0012 * t)
        body.tube(pts, rad, ('head',), INK, seg=6, squash=2.2)
        q, n = surf(FRONT + s * 0.3, hz(2.095), 0.004)
        body.tube([q + Vector((0, 0, .006)), q, q - Vector((0, 0, .008))], [.004, .0065, .001], ('head',), INK, seg=8)
    # hairline cracks through the porcelain
    for seed, a0, z0, steps in ((11, 0.25, 2.47, 9), (12, -0.5, 2.42, 7), (13, 0.85, 2.36, 6), (14, -1.1, 2.27, 5)):
        rs = random.Random(seed); a, z = FRONT + a0, z0
        pts = []
        for i in range(steps):
            q, _ = surf(a, hz(z), 0.0009); pts.append(q)
            a += rs.uniform(-0.12, 0.12) + 0.05 * (1 if a0 > 0 else -1); z -= rs.uniform(0.015, 0.03)
        body.tube(pts, [0.0016] * (steps - 1) + [0.0005], ('head',), INK, seg=4)
    # the mouth: sewn shut with coarse black thread
    for i in range(8):
        d = -0.24 + i * (0.48 / 7)
        a = FRONT + d
        top, _ = surf(a + 0.02, hz(2.165) + 0.013, 0.0015)
        mid, _ = surf(a, hz(2.165), 0.003)
        bot, _ = surf(a - 0.02, hz(2.165) - 0.013, 0.0015)
        body.tube([top, mid, bot], [.0024, .0028, .0024], ('head',), THREAD, seg=5)

    # --- the scare face (hidden; the game shows it for one jump scare): blood running from both sockets,
    #     and a wide grin torn through the stitches, full of small teeth
    for s, dc in ((1, .37), (-1, .39)):
        rs = random.Random(70 + s)
        for k in range(3):
            pts, rad = [], []
            a0 = FRONT + s * (dc + rs.uniform(-0.1, 0.1))
            z0 = 2.272 + rs.uniform(-0.006, 0.006)
            n = 10
            for i in range(n):
                t = i / (n - 1)
                a = a0 + s * 0.025 * math.sin(t * 5 + k) + rs.uniform(-0.01, 0.01)
                z = z0 - t * (0.17 + 0.08 * k + rs.uniform(0, 0.04))
                q, _ = surf(a, hz(z), 0.0028)
                pts.append(q); rad.append((0.0055 - 0.003 * t) * (1.0 if k == 0 else 0.75))
            body.tube(pts, rad, ('head',), SBLOOD, seg=6, squash=1.8)
            body.tube([pts[-1] + Vector((0, 0, .004)), pts[-1], pts[-1] - Vector((0, 0, .006))], [rad[-1], rad[-1] * 1.6, .0008], ('head',), SBLOOD, seg=6)   # the drop at the end
        q, _ = surf(FRONT + s * dc, hz(2.285), 0.0035)
        body.tube([q + Vector((0, 0, .01)), q, q - Vector((0, 0, .01))], [.012, .016, .01], ('head',), SBLOOD, seg=8, squash=2.5)   # pooled in the socket
    gpts, grad = [], []
    for i in range(15):
        d = -0.56 + i * (1.12 / 14)
        q, _ = surf(FRONT + d, hz(2.17 + 0.1 * (d / 0.56) ** 2), 0.0035)
        gpts.append(q); grad.append(0.004 + 0.007 * (1 - abs(d) / 0.56))
    body.tube(gpts, grad, ('head',), SGRIN, seg=8, squash=2.4)
    for i in range(1, 14):
        d = -0.56 + i * (1.12 / 14)
        zc = 2.17 + 0.1 * (d / 0.56) ** 2
        for side in (1, -1):
            q, _ = surf(FRONT + d, hz(zc + side * 0.006), 0.0055)
            tip, _ = surf(FRONT + d, hz(zc - side * 0.002), 0.0055)
            body.tube([q, tip], [0.0024, 0.0006], ('head',), STEETH, seg=5)

    # long, wet black hair from the back of the skull, hanging past the shoulders
    for i in range(54):
        rs = random.Random(900 + i)
        a = FRONT + math.pi + rs.uniform(-1.75, 1.75)
        z = hz(rs.uniform(2.27, 2.52))
        root, n = surf(a, z, -0.012)
        side = math.cos(a)                          # -1..1: which side of the head
        ln = rs.uniform(0.55, 0.95)
        pts = [root]
        p = root + n * 0.016
        for k in range(1, 9):
            t = k / 8
            if p.z > 2.06:                           # hug the skull on the way down
                p = Vector((p.x * 1.0 + side * 0.006, p.y + 0.012, p.z - ln / 8))
            else:                                    # then hang over the shoulders and back
                p = Vector((p.x + side * 0.012 + rs.uniform(-.01, .01), max(p.y, 0.07) + rs.uniform(0, .012), p.z - ln / 8))
            pts.append(p.copy())
        rad = [0.0075 - 0.0055 * (k / 8) for k in range(9)]
        body.tube(pts, rad, ('head', 'neck', 'chest', 'spine'), HAIR, seg=5)

    # --- long neck and a high collar
    body.tube([(0, 0, 1.95), (0, -.005, 2.06)], [.035, .032], ('neck', 'head'), SKIN, seg=12)
    body.lathe([(2.06, .045, .045, 0), (2.0, .05, .05, 0), (1.94, .06, .058, 0)], ('neck', 'chest'), DRESS, seg=24)

    # --- bodice: tight waist, narrow shoulders
    bod = [(1.95, .07, .06, 0), (1.9, .17, .09, 0), (1.8, .16, .1, 0), (1.62, .13, .095, 0), (1.45, .1, .08, 0), (1.32, .11, .085, 0), (1.22, .14, .1, 0)]
    body.lathe(rows(bod, 0.03), ('chest', 'spine', 'hips', 'neck'), DRESS, seg=32,
               shape=lambda a, z, x, y: (0, 0.012 * math.sin(a * 14) * (1 if z < 1.85 else 0), 0))        # seams

    # lace ruffle at the collar
    body.lathe([(2.075, .052, .05, 0), (2.04, .07, .066, 0), (2.0, .1, .092, 0), (1.975, .12, .108, 0)], ('neck', 'chest'), DRESS, seg=72,
               shape=lambda a, z, x, y: (x * 0.16 * math.sin(a * 22) * (2.08 - z) * 10, y * 0.16 * math.sin(a * 22) * (2.08 - z) * 10, 0.0))
    # a cameo brooch at the throat, and jet buttons down the front
    body.tube([(0, -0.07, 1.985), (0, -0.088, 1.985)], [0.026, 0.024], ('chest', 'neck'), INK, seg=20, squash=1.25)
    body.tube([(0, -0.084, 1.985), (0, -0.094, 1.985)], [0.019, 0.016], ('chest', 'neck'), SKIN, seg=20, squash=1.25)
    for i in range(10):
        z = 1.9 - i * 0.06
        ry = next(r[2] for r in rows(bod, 0.01) if r[0] <= z)
        y = -ry - 0.006
        body.tube([(0, y + 0.006, z), (0, y - 0.004, z)], [0.008, 0.007], ('chest', 'spine', 'hips'), INK, seg=10)
    # a sash at the waist with long ribbon tails down the back
    body.lathe([(1.36, .115, .09, 0), (1.33, .122, .096, 0), (1.3, .118, .092, 0)], ('spine', 'hips'), INK, seg=40)
    for s in (1, -1):
        body.tube([(s * .03, .1, 1.33), (s * .06, .14, 1.1), (s * .05, .2, .8), (s * .08, .25, .55)], [.022, .026, .028, .03],
                  ('hips', 'spine'), INK, seg=8, squash=0.15)

    # --- skirt: sweeps to the floor, ragged hem, a train dragging behind her
    sk = []
    for i in range(22):
        t = i / 21
        sk.append((1.24 - t * 1.24, 0.14 + 0.19 * t ** 1.3, 0.11 + 0.19 * t ** 1.3, 0.07 * t ** 2))   # slim enough to stand between the seats without touching them
    body.lathe(sk, ('hips',), DRESS, seg=56, tatter=0.55, seed=5,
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
              C.pbr('MournerSteel', base=(0.55, 0.55, 0.56), rough=0.28, metal=1.0),
              C.pbr('MournerInk', base=(0.004, 0.004, 0.005), rough=0.08),
              C.pbr('MournerHair', base=(0.012, 0.01, 0.01), rough=0.32),
              C.pbr('MournerVoid', base=(0.0, 0.0, 0.0), rough=1.0),
              C.pbr('MournerScareBlood', base=(0.32, 0.0, 0.01), rough=0.1),
              C.pbr('MournerScareTeeth', base=(0.78, 0.72, 0.6), rough=0.4),
              C.pbr('MournerScareGrin', base=(0.03, 0.0, 0.0), rough=0.3)):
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


def clip_run(f, n=16):
    """The chase: gliding far too smoothly, head cocked hard over and locked on you, one arm reaching for you with
    the claws spread and trembling, the other hanging dead. Wrong, lopsided, and fast. Twitches twice a cycle."""
    p = 2 * math.pi * f / n
    r = legs(p, 14, 52, lift=8)                                 # hidden under the skirt: no bounce shows
    jerk = 1 if f in (3, 11) else 0
    trem = 3 if f % 2 else -3
    r.update({'hips': (0, 2 * math.sin(p), 3 * math.sin(p)),
              'spine': (24, 0, -3), 'chest': (10, 0, 4),
              'neck': (-12, 10 + 8 * jerk, 0), 'head': (-8, 26 + 12 * jerk, 8 * jerk * (1 if f == 3 else -1))})
    # her right arm reaches straight for you
    r['shoulder.R'] = (0, 10, 4)
    r['upperarm.R'] = (-86 + trem, 0, 10)
    r['forearm.R'] = (-6, 0, 0)
    r['hand.R'] = (-26 + 2 * trem, 0, 0)
    # her left arm hangs dead, swinging loose and late
    sw = math.sin(p - 0.9)
    r['shoulder.L'] = (0, -8, 0)
    r['upperarm.L'] = (-30 + 12 * sw, -4, 4)
    r['forearm.L'] = (-4 - 8 * max(0.0, -sw), 0, 0)
    r['hand.L'] = (8 + 12 * math.sin(p - 1.6), 0, 0)
    return r, (0, 0, -0.05 + 0.012 * math.cos(2 * p))


def clip_scare(f, n=12):
    """The kill: lunging into your face, arms thrown wide, head shaking violently."""
    sh = 1 if f % 2 else -1
    r = {'spine': (24, 0, 0), 'chest': (14, 0, 3 * sh), 'neck': (-6 + 4 * sh, 0, 0), 'head': (-22 + 5 * sh, 6 * sh, 18 + 6 * sh)}
    for side, s in (('L', 1), ('R', -1)):
        r[f'shoulder.{side}'] = (0, 0, 10 * s)
        r[f'upperarm.{side}'] = (-100 + 4 * sh, 0, 38 * s)
        r[f'forearm.{side}'] = (-28, 0, 0)
        r[f'hand.{side}'] = (-34 + 10 * sh, 0, 0)
        r[f'thigh.{side}'] = (-16, 0, 0)
        r[f'shin.{side}'] = (26, 0, 0)
        r[f'foot.{side}'] = (-10, 0, 0)
    return r, (0, 0, -0.05)


def clip_loom(f, n=12):
    """Bent double over you on the floor, face pointing down at you, arms reaching down either side."""
    sh = 1 if f % 2 else -1
    r = {'spine': (58, 0, 0), 'chest': (30, 0, 3 * sh), 'neck': (14 + 3 * sh, 0, 0), 'head': (26 + 4 * sh, 5 * sh, 16 + 5 * sh)}
    for side, s in (('L', 1), ('R', -1)):
        r[f'shoulder.{side}'] = (0, 0, 8 * s)
        r[f'upperarm.{side}'] = (-72 + 4 * sh, 0, 30 * s)
        r[f'forearm.{side}'] = (-20, 0, 0)
        r[f'hand.{side}'] = (-30 + 10 * sh, 0, 0)
        r[f'thigh.{side}'] = (-20, 0, 0)
        r[f'shin.{side}'] = (32, 0, 0)
        r[f'foot.{side}'] = (-12, 0, 0)
    return r, (0, 0, -0.08)


def clip_twist(f, n=30):
    """Standing still in front of you: the head slowly cracks over sideways, much too far... then snaps back."""
    k = min(1.0, f / 14)
    jit = (3 if f % 3 == 0 else -2)
    roll = 98 * k * k + jit if f < 15 else (-22 + (4 if f % 2 else -4))
    r = {'spine': (10, 0, 0), 'chest': (6, 0, 0), 'neck': (6, roll * 0.3, 0), 'head': (4, roll * 0.7, 0)}      # Y = ear toward shoulder
    for side, s in (('L', 1), ('R', -1)):
        tw = 24 if (f + (4 if s > 0 else 11)) % 9 < 2 else 0
        r[f'shoulder.{side}'] = (0, 0, (6 if s > 0 else -3))
        r[f'upperarm.{side}'] = (2, -4 * s, 0)
        r[f'forearm.{side}'] = (-8, 0, 0)
        r[f'hand.{side}'] = (-10 + tw, 0, 0)
        r[f'thigh.{side}'] = (-4, 0, 0)
        r[f'shin.{side}'] = (8, 0, 0)
        r[f'foot.{side}'] = (-4, 0, 0)
    return r, (0, 0, -0.02)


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


def clip_bridge(f, n=20):
    """Bent over backwards: belly up, head hanging upside down and looking the way she crawls (+Y,
    the way her BACK faces when she stands), scuttling backwards on hands and feet."""
    p = 2 * math.pi * f / n
    a, b = math.sin(p), math.sin(p + math.pi)
    r = {'hips': (-62 + 3 * math.sin(2 * p), 4 * a, 0),
         'spine': (-46 + 4 * math.sin(p + 0.6), 0, 4 * a),
         'chest': (-38 + 4 * math.sin(p + 1.2), 0, -4 * a),
         'neck': (-26, 0, 0), 'head': (-40 + 5 * math.sin(2 * p + 0.4), 10 * math.sin(p * 0.5), 6 * b)}
    for side, s, ph in (('L', 1, 0.0), ('R', -1, math.pi)):
        c = math.sin(p + ph)                          # +1: limb reaching forward (+Y), -1: pushed back
        up = max(0.0, math.cos(p + ph))               # lifted while it swings
        r[f'shoulder.{side}'] = (0, 0, 0)
        r[f'upperarm.{side}'] = (160 - 22 * c, -10 * s, -18 * s)
        r[f'forearm.{side}'] = (6 + 30 * up, 0, 0)
        r[f'hand.{side}'] = (-70, 0, 0)
        # the opposite leg moves with this arm (a diagonal gait)
        d = math.sin(p + ph + math.pi)
        lift = max(0.0, math.cos(p + ph + math.pi))
        r[f'thigh.{side}'] = (32 - 16 * d, 0, -8 * s)
        r[f'shin.{side}'] = (40 + 10 * d + 26 * lift, 0, 0)
        r[f'foot.{side}'] = (-12, 0, 0)
    return r, (0, 0.02 + 0.02 * a, -0.40 + 0.02 * math.cos(2 * p))



def clip_sit(f, n=24):
    """Sitting at the piano: hips down on the stool, knees forward, leaning in, both hands on the keys, fingers picking at them."""
    p = f / n * 2 * math.pi
    r = {'spine': (14, 0, 0), 'chest': (8, 0, 0), 'neck': (6, 0, 0), 'head': (16 + 2 * math.sin(p), 0, 0)}
    for side, s in (('L', 1), ('R', -1)):
        bob = 9 * max(0.0, math.sin(p * 2 + (0 if s > 0 else 1.7)))
        r[f'shoulder.{side}'] = (0, 0, 4 * s)
        r[f'upperarm.{side}'] = (-38, 0, 14 * s)
        r[f'forearm.{side}'] = (-52, 0, 0)
        r[f'hand.{side}'] = (14 - bob, 0, 0)
        r[f'thigh.{side}'] = (-86, 0, -6 * s)
        r[f'shin.{side}'] = (84, 0, 0)
        r[f'foot.{side}'] = (-4, 0, 0)
    return r, (0, 0, -0.46)


def clip_sitturn(f, n=16):
    """Still sitting, she stops: the head cracks round, much too far, to look behind her (at you)."""
    k = min(1.0, f / 10)
    jit = (4 if f % 3 == 0 else -3) * (1 - k * 0.5)
    r, hips = clip_sit(0)
    r.update({'neck': (4, 0, 70 * k + jit * 0.5), 'head': (8, 6 * k, 105 * k * k + jit)})
    return r, hips


CLIPS = [('Idle', clip_idle, 96, 2), ('Notice', clip_notice, 24, 1), ('Walk', clip_walk, 48, 1), ('Run', clip_run, 16, 1), ('Rattle', clip_rattle, 30, 1),
         ('Scare', clip_scare, 12, 1), ('Loom', clip_loom, 12, 1), ('Twist', clip_twist, 30, 1), ('Crawl', clip_crawl, 18, 1), ('Bridge', clip_bridge, 20, 1), ('Sit', clip_sit, 24, 1), ('SitTurn', clip_sitturn, 16, 1)]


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
    return dict(meta={'height': 2.43, 'clips': [c[0] for c in CLIPS], 'walkSpeed': 1.1, 'runSpeed': 3.4, 'crawlSpeed': 3.6, 'bridgeSpeed': 1.6})


def preview():
    arm = bpy.data.objects['Mourner']
    for t in arm.animation_data.nla_tracks:
        t.mute = t.name != 'Walk'
    bpy.context.scene.frame_set(8)
    lights = [((1.0, -1.8, 2.7), (1.0, 0.7, 0.45), 700, 0.3), ((-1.4, -1.2, 1.4), (0.5, 0.6, 0.8), 250, 0.5),
              ((0, 1.2, 2.2), (1.0, 0.3, 0.2), 300, 0.3)]
    return dict(cam_loc=(1.0, -3.6, 1.35), cam_target=(0, 0, 1.2), lights=lights, lens=30, samples=40)
