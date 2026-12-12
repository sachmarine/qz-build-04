"""
ASSET: carriage  ->  assets/models/carriage.glb

An abandoned vintage passenger carriage interior, 15 m long.
Burgundy velvet bench seats in facing pairs, mahogany panelling with raised
wainscot panels, brass-trimmed rounded windows with grimy rain-streaked glass,
brass luggage racks, an arched painted ceiling with timber ribs, hanging amber
lamps, varnished plank floor with an aisle runner, bulkheads with arched
doorways, sliding doors, vestibules with exterior doors and gangway bellows.

Gameplay markers exported with the model (read by src/world/carriage.js):
  LAMP_n            light positions (game drives a pooled set of real lights)
  COL_*             collision boxes (empty scale = half extents)
  SPAWN_PANEL_n     low wall spots between facing seats where the override panel may appear
  WC_A/B_DOOR, WC_A/B_INSIDE, WashroomDoor_A/B   washroom hiding spots
  SIGN_FRONT/REAR   carriage number plates
  DOOR_FRONT/REAR   doorway centres;  DoorLeaf_Front/Rear  sliding door meshes
  EXT_DOOR_n        exterior vestibule doors (future gameplay)
  EMERGENCY_BRAKE   communication-cord handle (future gameplay)
"""
import math
from mathutils import Matrix, Vector
from lib import core as C

# ----------------------------------------------------------- dimensions (m)
L_HALF = 7.5            # carriage half length (carriages are placed 15 m apart)
W = 1.45                # inner wall face, |x|
WALL_T = 0.06
CORNICE_Z = 2.05        # top of side wall / spring of the ceiling arch
PEAK_Z = 2.72           # ceiling apex
PITCH = 1.9
BAYS = [(-3 + i) * PITCH for i in range(7)]          # window / seat-bay centres
BULK = 6.75             # bulkhead inner face |y|
BENCH_X = -(W - 0.545)  # left bench centre
BENCH_OFF = 0.64        # bench centre offset from bay centre
WIN_W, WIN_H, WIN_Z = 1.08, 0.78, 1.36
DOOR_W, DOOR_H = 0.82, 2.0
THEME = 'burgundy'       # 'emerald' for carriage 2 (set by carriage2.py)
BENCHES = True           # carriage 2 places its own furniture from the game
WC_BAY = 6               # front-left bay is a washroom (and, rotated, the rear-right bay)

# ceiling arch (circle through (-W, CORNICE_Z), (0, PEAK_Z), (W, CORNICE_Z))
_SAG = PEAK_Z - CORNICE_Z
ARCH_R = (W * W + _SAG * _SAG) / (2 * _SAG)
ARCH_CZ = PEAK_Z - ARCH_R


def ceil_z(x):
    return ARCH_CZ + math.sqrt(max(ARCH_R * ARCH_R - x * x, 0.0))


def arch_points(n=28, r=ARCH_R, x0=-W, x1=W):
    a0 = math.acos(max(-1, min(1, x0 / r)))
    a1 = math.acos(max(-1, min(1, x1 / r)))
    return [(r * math.cos(a0 + (a1 - a0) * i / n), ARCH_CZ + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


# --------------------------------------------------------------- materials
def materials():
    m = {}
    m['wood'] = C.pbr('Mahogany', 'wood', tile=1.4, seed=1, dark='#26120a', mid='#4a2414', light='#74401f')
    m['trim'] = C.pbr('MahoganyTrim', 'wood', tile=0.7, seed=7, dark='#140805', mid='#2c130a', light='#4a2412')
    if THEME == 'lavender':                      # carriage 3, the lounge: pale lavender velvet, ivory, brass
        m['velvet'] = C.pbr('LavenderVelvet', 'velvet', tile=0.5, sheen=0.45, sheen_tint=(0.85, 0.78, 1.0),
                            tone='#9d8bb8', worn='#bcaed2', damask=0.7)
        m['curtain'] = C.pbr('LavenderCurtain', 'velvet', tile=0.35, sheen=0.35, sheen_tint=(0.8, 0.72, 0.95),
                             tone='#7e6c9c', worn='#a393bf', damask=0.5, seed=12)
        m['lantern'] = C.pbr('WallLanternGlass', base=C.srgb('#f2d29a'), rough=0.3,
                             emission=(1.0, 0.72, 0.45), emission_strength=5.0)
        m['poster'] = C.pbr('PosterPaper', base=C.srgb('#8d8064'), rough=0.85)
        m['marble'] = C.pbr('WcMarble', base=C.srgb('#d9d3d8'), rough=0.18)
        m['marbleDark'] = C.pbr('WcMarbleDark', base=C.srgb('#1d1a20'), rough=0.2)
        m['towel'] = C.pbr('WcTowel', 'linen', tile=0.2)
        m['flower'] = C.pbr('WcFlower', base=C.srgb('#8a5aa8'), rough=0.6)
        m['leaf'] = C.pbr('WcLeaf', base=C.srgb('#2d4a2a'), rough=0.6)
        m['bulb'] = C.pbr('WcBulb', base=C.srgb('#f6dcae'), rough=0.3, emission=(1.0, 0.78, 0.5), emission_strength=4.0)
    elif THEME == 'emerald':
        m['velvet'] = C.pbr('EmeraldVelvet', 'velvet', tile=0.5, sheen=0.4, sheen_tint=(0.35, 0.7, 0.5),
                            tone='#123a2b', worn='#2f5546', damask=1.0)
        m['curtain'] = C.pbr('EmeraldCurtain', 'velvet', tile=0.35, sheen=0.3, sheen_tint=(0.3, 0.6, 0.45),
                             tone='#0d2a1f', worn='#1f4033', damask=0.6, seed=12)
        m['lantern'] = C.pbr('WallLanternGlass', base=C.srgb('#f2d29a'), rough=0.3,
                             emission=(1.0, 0.7, 0.38), emission_strength=5.0)
        m['poster'] = C.pbr('PosterPaper', base=C.srgb('#8d8064'), rough=0.85)
    else:
        m['velvet'] = C.pbr('BurgundyVelvet', 'velvet', tile=0.5, sheen=0.35, sheen_tint=(0.6, 0.25, 0.28))
    m['brass'] = C.pbr('AgedBrass', 'brass', tile=0.4)
    m['iron'] = C.pbr('PaintedIron', 'iron', tile=0.8)
    m['floor'] = C.pbr('FloorPlanks', 'floor', tile=1.6)
    if THEME == 'lavender':
        m['carpet'] = C.pbr('LavenderRunner', 'carpet', keep_uv=True, tone='#6e5d8a', border='#c9a85a',
                            band='#4a3d60', motifc='#9c8cb8')
    elif THEME == 'emerald':
        m['carpet'] = C.pbr('EmeraldRunner', 'carpet', keep_uv=True, tone='#0f2e22', border='#9a7a3e',
                            band='#081a12', motifc='#2c5a43')
    else:
        m['carpet'] = C.pbr('AisleRunner', 'carpet', keep_uv=True)
    m['ceiling'] = C.pbr('CeilingPaint', 'ceiling', tile=1.6)
    m['linen'] = C.pbr('Linen', 'linen', tile=0.3)
    m['glass'] = C.pbr('WindowGlass', 'glass', tile=1.1, alpha=True)
    m['lamp'] = C.pbr('LampGlass', base=C.srgb('#e8c58c'), rough=0.35,
                      emission=(1.0, 0.62, 0.28), emission_strength=4.0)
    m['red'] = C.pbr('SignalRed', base=C.srgb('#5e0c12'), rough=0.45, metal=0.2)
    m['mirror'] = C.pbr('AgedMirror', base=C.srgb('#6b6a62'), rough=0.16, metal=1.0)
    m['wclamp'] = C.pbr('WcLampGlass', base=C.srgb('#f0d6a8'), rough=0.3, emission=(1.0, 0.72, 0.42), emission_strength=6.0)
    m['porcelain'] = C.pbr('Porcelain', base=C.srgb('#b8b09a'), rough=0.18)
    m['rubber'] = C.pbr('Rubber', base=C.srgb('#0c0c0d'), rough=0.92)
    return m


# ------------------------------------------------------------------ bench
def bench_parts(M):
    """One double bench seat at the origin, facing +Y, aisle side = +X."""
    p = []
    rb = C.rbox
    p.append(rb('b_base', (1.0, 0.44, 0.32), (0, 0.0, 0.24), M['wood'], bevel=0.01, segs=2))
    p.append(rb('b_apron', (0.98, 0.02, 0.05), (0, 0.228, 0.36), M['trim'], bevel=0.006, segs=2))
    p.append(rb('b_kick', (0.96, 0.012, 0.06), (0, 0.228, 0.11), M['brass'], bevel=0.003))
    p.append(rb('b_plinth', (0.96, 0.40, 0.08), (0, -0.01, 0.04), M['iron'], bevel=0.005))
    p.append(rb('b_frame', (1.0, 0.06, 0.82), (0, -0.28, 0.79), M['wood'], bevel=0.012, segs=2))
    lean = -math.pi / 2 + 0.14
    for sx in (-1, 1):
        x = sx * 0.237
        p.append(rb('b_seat', (0.465, 0.50, 0.13), (x, 0.03, 0.465), M['velvet'],
                    bevel=0.035, segs=3, sub=2, crown=0.03, smooth=70))
        p.append(rb('b_back', (0.45, 0.56, 0.10), (x, -0.20, 0.85), M['velvet'],
                    bevel=0.035, segs=3, sub=2, crown=0.028, rot=(lean, 0, 0), smooth=70))
        p.append(rb('b_lace', (0.26, 0.15, 0.012), (x, -0.142, 1.05), M['linen'],
                    bevel=0.004, rot=(lean, 0, 0), smooth=60))
        # armrest: shaped side board, padded top, scrolled front
        ax = sx * 0.515
        p.append(rb('b_side', (0.035, 0.56, 0.58), (ax, -0.02, 0.37), M['trim'], bevel=0.012, segs=2))
        p.append(rb('b_armpad', (0.075, 0.44, 0.05), (ax, -0.01, 0.685), M['velvet'],
                    bevel=0.02, segs=3, sub=1, crown=0.01, smooth=70))
        p.append(C.tube('b_scroll', (ax - 0.03, 0.245, 0.665), (ax + 0.03, 0.245, 0.665), 0.034, M['trim'], segs=14))
    p.append(C.tube('b_roll', (-0.47, -0.255, 1.18), (0.47, -0.255, 1.18), 0.045, M['velvet'], segs=14))
    # brass grab handle on the aisle corner of the seat back
    p.append(C.tube('b_post1', (0.37, -0.275, 1.20), (0.37, -0.275, 1.27), 0.008, M['brass'], segs=8))
    p.append(C.tube('b_post2', (0.49, -0.275, 1.20), (0.49, -0.275, 1.27), 0.008, M['brass'], segs=8))
    p.append(C.tube('b_grip', (0.36, -0.275, 1.27), (0.50, -0.275, 1.27), 0.013, M['brass'], segs=10))
    return p


def place_benches(M):
    parts = bench_parts(M)
    placed = []
    for i, yb in enumerate(BAYS):
        A = Matrix.Translation((BENCH_X, yb - BENCH_OFF, 0))                               # faces +Y
        B = Matrix.Translation((BENCH_X, yb + BENCH_OFF, 0)) @ Matrix.Scale(-1, 4, (0, 1, 0))  # faces -Y
        for tag, mtx in (('A', A), ('B', B)):
            if i == WC_BAY:
                continue                                 # washroom occupies this bay
            for pt in parts:
                placed.append(C.duplicate(pt, f'{pt.name}_{i}{tag}', mtx))
    for pt in parts:
        C.bpy.data.objects.remove(pt)
    placed += C.mirror_copy_180(placed)          # right-hand side of the aisle
    # colliders: one per bench, both sides
    for i, yb in enumerate(BAYS):
        for yc in (yb - BENCH_OFF, yb + BENCH_OFF):
            for sx in (-1, 1):
                if i == WC_BAY:
                    continue
                C.marker(f'COL_bench_{sx:+d}_{yc:+.2f}', (sx * -BENCH_X, yc if sx < 0 else -yc, 0.6),
                         half=(0.54, 0.30, 0.6))
    return placed


# ------------------------------------------------------------------ walls
def left_wall_bay(M, yb):
    """Panelled wall section with a rounded window, for the LEFT wall at bay yb."""
    objs = []
    at = lambda x: C.place(C.WALL_LEFT, (x, yb, 0))
    win = C.rounded_rect(WIN_W, WIN_H, 0.08, 6, 0, WIN_Z)
    objs.append(C.shape('wall', C.rounded_rect(PITCH, CORNICE_Z, 0.0001, 1, 0, CORNICE_Z / 2), [win],
                        depth=WALL_T, mat=M['wood'], matrix=at(-W - WALL_T / 2)))
    objs.append(C.shape('winframe', C.rounded_rect(WIN_W + 0.17, WIN_H + 0.17, 0.12, 8, 0, WIN_Z),
                        [C.rounded_rect(WIN_W - 0.005, WIN_H - 0.005, 0.08, 6, 0, WIN_Z)],
                        depth=0.04, bevel=0.009, mat=M['trim'], matrix=at(-W + 0.02)))
    objs.append(C.shape('winbead', C.rounded_rect(WIN_W + 0.03, WIN_H + 0.03, 0.09, 6, 0, WIN_Z),
                        [C.rounded_rect(WIN_W - 0.02, WIN_H - 0.02, 0.07, 6, 0, WIN_Z)],
                        depth=0.05, bevel=0.004, mat=M['brass'], matrix=at(-W + 0.005)))
    objs.append(C.rbox('sill', (0.11, WIN_W + 0.24, 0.035), (-W + 0.05, yb, WIN_Z - WIN_H / 2 - 0.085),
                       M['trim'], bevel=0.01, segs=2))
    g = C.rbox('glass', (0.006, WIN_W + 0.02, WIN_H + 0.02), (-W - 0.012, yb, WIN_Z), M['glass'], tags=('glass',))
    objs.append(g)
    # raised wainscot panel below the window
    objs.append(C.shape('wpanel', C.rounded_rect(1.56, 0.58, 0.05, 4, 0, 0.47),
                        [C.rounded_rect(1.40, 0.42, 0.03, 4, 0, 0.47)],
                        depth=0.03, bevel=0.007, mat=M['trim'], matrix=at(-W + 0.012)))
    objs.append(C.rbox('wfield', (0.014, 1.38, 0.40), (-W + 0.006, yb, 0.47), M['wood'], bevel=0.005, segs=2))
    # coat hook on the pillar between windows
    hy = yb + PITCH / 2
    if THEME in ('emerald', 'lavender'):
        objs += curtains(M, yb)
        if hy < BULK - 0.3:
            objs += wall_lantern(M, hy)
    elif hy < BULK - 0.3:
        objs.append(C.rbox('hookplate', (0.012, 0.05, 0.09), (-W + 0.006, hy, 1.62), M['brass'], bevel=0.004))
        objs.append(C.tube('hook', (-W + 0.01, hy, 1.64), (-W + 0.075, hy, 1.67), 0.007, M['brass'], segs=8))
        objs.append(C.sphere('hookball', (-W + 0.078, hy, 1.672), 0.012, M['brass'], segs=10, rings=6))
    return objs


def curtains(M, yb):
    """Pair of tied-back velvet drapes either side of a window, with brass tassels."""
    import bmesh
    o = []
    for side in (-1, 1):
        y0 = yb + side * (WIN_W / 2 + 0.02)
        bm = bmesh.new()
        rows, cols = 14, 7
        verts = []
        for r in range(rows + 1):
            z = 1.98 - r * (1.98 - 0.86) / rows
            tie = math.exp(-((z - 1.22) / 0.16) ** 2)              # pinched at the tie-back
            width = 0.26 * (1 - 0.55 * tie)
            row = []
            for c in range(cols + 1):
                t = c / cols
                y = y0 - side * width * t
                x = -W + 0.07 + 0.025 * math.sin(t * math.pi * 3) + 0.03 * tie
                row.append(bm.verts.new((x, y, z)))
            verts.append(row)
        for r in range(rows):
            for c in range(cols):
                f = bm.faces.new((verts[r][c], verts[r][c + 1], verts[r + 1][c + 1], verts[r + 1][c]))
                f.smooth = True
        o.append(C._finish('curtain', bm, M['curtain'], 60))
        ty = y0 - side * 0.12
        o.append(C.sphere('tassel', (-W + 0.11, ty, 1.2), 0.025, M['brass'], segs=10, rings=6))
        o.append(C.tube('tasselcord', (-W + 0.11, ty, 1.2), (-W + 0.11, ty, 1.08), 0.012, M['brass'], segs=8))
    o.append(C.tube('curtainrod', (-W + 0.06, yb - WIN_W / 2 - 0.32, 1.99), (-W + 0.06, yb + WIN_W / 2 + 0.32, 1.99), 0.012, M['brass'], segs=8))
    return o


def wall_lantern(M, y):
    z = 1.55
    o = [C.rbox('wl_plate', (0.012, 0.07, 0.14), (-W + 0.006, y, z), M['brass'], bevel=0.004),
         C.tube('wl_arm', (-W + 0.01, y, z + 0.03), (-W + 0.12, y, z + 0.06), 0.008, M['brass'], segs=8),
         C.tube('wl_cap', (-W + 0.12, y, z + 0.16), (-W + 0.12, y, z + 0.13), 0.045, M['brass'], segs=12),
         C.tube('wl_glass', (-W + 0.12, y, z + 0.13), (-W + 0.12, y, z + 0.02), 0.035, M['lantern'], segs=12),
         C.tube('wl_base', (-W + 0.12, y, z + 0.02), (-W + 0.12, y, z - 0.01), 0.04, M['brass'], segs=12)]
    for s in (-1, 1):
        C.marker(f'WLAMP_{s:+d}_{y:+.2f}', (s * (-W + 0.2), s * y, z + 0.08), props={'kind': 'wall_lamp'})
    return o


def left_wall_run(M):
    objs = []
    for yb in BAYS:
        objs += left_wall_bay(M, yb)
    # filler wall between the last bay and each bulkhead
    y_end = BAYS[-1] + PITCH / 2
    for s in (-1, 1):
        ln = BULK - y_end + 0.02
        yc = s * (y_end + ln / 2)
        objs.append(C.rbox('wallfill', (WALL_T, ln, CORNICE_Z), (-W - WALL_T / 2, yc, CORNICE_Z / 2), M['wood']))
    # long mouldings
    y0, y1 = -BULK, BULK
    objs.append(C.sweep('chairrail', [(-W, 0.82), (-W + 0.025, 0.825), (-W + 0.03, 0.85), (-W + 0.02, 0.87),
                                      (-W + 0.03, 0.885), (-W, 0.9)], y0, y1, M['trim'], smooth=45))
    objs.append(C.sweep('skirting', [(-W, 0.0), (-W + 0.018, 0.0), (-W + 0.018, 0.1), (-W + 0.008, 0.115),
                                     (-W, 0.118)], y0, y1, M['trim']))
    cx = -W + 0.085
    objs.append(C.sweep('cornice', [(-W, 1.93), (-W + 0.022, 1.935), (-W + 0.028, 1.958), (-W + 0.05, 1.975),
                                    (-W + 0.058, 2.01), (cx - 0.01, 2.03), (cx, ceil_z(cx) - 0.004)],
                        y0, y1, M['trim'], smooth=50))
    # luggage rack: brackets at bay boundaries, longitudinal brass rods, cross slats
    rz = 1.88
    ry0, ry1 = BAYS[0] - PITCH / 2 + 0.05, BAYS[-1] + PITCH / 2 - 0.05
    for k in range(len(BAYS) + 1):
        y = BAYS[0] - PITCH / 2 + k * PITCH
        y = max(min(y, ry1), ry0)
        objs.append(C.rbox('rk_plate', (0.012, 0.045, 0.30), (-W + 0.006, y, rz - 0.12), M['brass'], bevel=0.004))
        objs.append(C.tube('rk_arm', (-W + 0.01, y, rz), (-W + 0.40, y, rz), 0.011, M['brass'], segs=8))
        objs.append(C.tube('rk_brace', (-W + 0.01, y, rz - 0.24), (-W + 0.33, y, rz - 0.005), 0.009, M['brass'], segs=8))
        objs.append(C.tube('rk_post', (-W + 0.40, y, rz), (-W + 0.40, y, rz + 0.06), 0.009, M['brass'], segs=8))
        objs.append(C.sphere('rk_knob', (-W + 0.40, y, rz + 0.065), 0.014, M['brass'], segs=10, rings=6))
    for x in (0.10, 0.19, 0.28, 0.37):
        objs.append(C.tube('rk_rod', (-W + x, ry0, rz + 0.012), (-W + x, ry1, rz + 0.012), 0.0075, M['brass'], segs=8))
    objs.append(C.tube('rk_lip', (-W + 0.40, ry0, rz + 0.06), (-W + 0.40, ry1, rz + 0.06), 0.012, M['brass'], segs=10))
    n = int((ry1 - ry0) / 0.11)
    for i in range(n + 1):
        y = ry0 + i * (ry1 - ry0) / n
        objs.append(C.tube('rk_slat', (-W + 0.06, y, rz + 0.004), (-W + 0.39, y, rz + 0.004), 0.004, M['brass'], segs=5, caps=False))
    # heating pipes along the floor
    for z, r in ((0.10, 0.022), (0.165, 0.018)):
        objs.append(C.tube('pipe', (-W + 0.05, -BULK, z), (-W + 0.05, BULK, z), r, M['iron'], segs=12))
    # communication cord running just under the cornice, eyelets at each bracket
    objs.append(C.tube('cord', (-W + 0.04, -BULK, 1.905), (-W + 0.04, BULK, 1.905), 0.004, M['iron'], segs=6))
    return objs


def emergency_handle(M):
    y, z = PITCH / 2, 1.5
    o = [C.rbox('eb_plate', (0.015, 0.16, 0.26), (-W + 0.008, y, z), M['red'], bevel=0.006, segs=2),
         C.rbox('eb_frame', (0.02, 0.18, 0.28), (-W + 0.004, y, z), M['brass'], bevel=0.004),
         C.tube('eb_chain', (-W + 0.03, y, 1.905), (-W + 0.03, y, z + 0.06), 0.005, M['iron'], segs=6),
         C.tube('eb_bar', (-W + 0.05, y - 0.06, z - 0.02), (-W + 0.05, y + 0.06, z - 0.02), 0.012, M['red'], segs=10),
         C.tube('eb_link', (-W + 0.02, y, z + 0.06), (-W + 0.05, y, z - 0.02), 0.005, M['brass'], segs=6)]
    C.marker('EMERGENCY_BRAKE', (-W + 0.06, y, z), props={'kind': 'emergency_brake'})
    return o


# ---------------------------------------------------------------- ceiling
def ceiling(M):
    objs = []
    pts = arch_points(36)
    objs.append(C.sweep('ceiling', list(reversed(pts)), -L_HALF, L_HALF, M['ceiling'], smooth=60))
    # timber ribs at each bay boundary
    inner = arch_points(36, ARCH_R - 0.045)
    outer = arch_points(36, ARCH_R - 0.003)
    rib = outer + list(reversed(inner))
    for k in range(len(BAYS) + 1):
        y = BAYS[0] - PITCH / 2 + k * PITCH
        y = max(min(y, BULK - 0.04), -BULK + 0.04)
        objs.append(C.sweep('rib', rib, y - 0.035, y + 0.035, M['trim'], closed=True, smooth=50))
    # centre beam the lamps hang from
    objs.append(C.sweep('beam', [(-0.09, PEAK_Z - 0.003), (-0.09, PEAK_Z - 0.035), (-0.07, PEAK_Z - 0.045),
                                 (0.07, PEAK_Z - 0.045), (0.09, PEAK_Z - 0.035), (0.09, PEAK_Z - 0.003)],
                        -BULK, BULK, M['trim'], smooth=40))
    return objs


def lamps(M):
    objs = []
    for i, yb in enumerate(BAYS):
        z0 = PEAK_Z - 0.045
        objs.append(C.rbox('lp_canopy', (0.13, 0.13, 0.025), (0, yb, z0 - 0.012), M['brass'], bevel=0.008, segs=2))
        objs.append(C.tube('lp_stem', (0, yb, z0 - 0.08), (0, yb, z0 - 0.02), 0.008, M['brass'], segs=8))
        objs.append(C.tube('lp_cup', (0, yb, z0 - 0.105), (0, yb, z0 - 0.08), 0.07, M['brass'], segs=20))
        gl = C.sphere(f'LampGlass_{i}', (0, yb, z0 - 0.105), 0.105, M['lamp'], scale=(1, 1, 0.75),
                      segs=24, rings=12, tags=('lamp',))
        C.keep_below(gl, z0 - 0.104)
        objs.append(gl)
        objs.append(C.sphere('lp_finial', (0, yb, z0 - 0.19), 0.014, M['brass'], segs=10, rings=6))
        C.marker(f'LAMP_{i}', (0, yb, z0 - 0.16), props={'kind': 'lamp', 'index': i})
    return objs


# ------------------------------------------------------------------- floor
def floor(M):
    objs = [C.rbox('floor', (2 * W + 0.02, 2 * BULK, 0.05), (0, 0, -0.025), M['floor'])]
    objs.append(C.flat_strip('runner', -0.38, 0.38, -BULK + 0.05, BULK - 0.05, 0.004, M['carpet'], tile_len=1.5))
    return objs


# ---------------------------------------------------- bulkhead + vestibule
def door_outline(w, h, rise=0.12, n=12, offset=0.0):
    """Arched doorway outline as an open polyline from bottom-left to bottom-right."""
    hw = w / 2 + offset
    top = h - rise + offset
    pts = [(-hw, 0.0), (-hw, top)]
    for i in range(1, n):
        t = i / n
        pts.append((-hw + 2 * hw * t, top + (rise) * math.sin(math.pi * t)))
    pts += [(hw, top), (hw, 0.0)]
    return pts


def bulkhead_front(M):
    """Front end wall (+Y side) seen from inside the carriage. Copied 180 deg for the rear."""
    objs = []
    yw = BULK + WALL_T / 2
    at = lambda y: C.place(C.WALL_END, (0, y, 0))
    arch = arch_points(30)
    door = door_outline(DOOR_W, DOOR_H)
    outline = [(-W, 0.0)] + door + [(W, 0.0), (W, CORNICE_Z)] + list(reversed(arch))[1:-1] + [(-W, CORNICE_Z)]
    # WALL_END extrudes toward -Y; our list goes clockwise when seen from inside -> fine for curves
    objs.append(C.shape('bulk', outline, depth=WALL_T, mat=M['wood'], matrix=at(yw)))
    # door frame (U-shaped architrave)
    outer = door_outline(DOOR_W, DOOR_H, offset=0.085)
    inner = door_outline(DOOR_W, DOOR_H, offset=0.0)
    objs.append(C.shape('arch', outer + list(reversed(inner)), depth=0.04, bevel=0.009,
                        mat=M['trim'], matrix=at(BULK - 0.012)))
    # raised panels + mirrors either side of the door
    for s in (-1, 1):
        cx = s * (DOOR_W / 2 + 0.085 + (W - DOOR_W / 2 - 0.085) / 2)
        pw = W - DOOR_W / 2 - 0.085 - 0.12
        objs.append(C.shape('bpanel', C.rounded_rect(pw, 0.58, 0.05, 4, cx, 0.47),
                            [C.rounded_rect(pw - 0.14, 0.44, 0.03, 4, cx, 0.47)],
                            depth=0.03, bevel=0.007, mat=M['trim'], matrix=at(BULK - 0.012)))
        if THEME == 'emerald' and s < 0:
            objs.append(C.rbox('posterframe', (pw - 0.04, 0.025, 0.74), (cx, BULK - 0.012, 1.36), M['brass'], bevel=0.006))
            objs.append(C.rbox('PosterFace', (pw - 0.12, 0.006, 0.66), (cx, BULK - 0.026, 1.36), M['poster'], tags=('poster',)))
            continue
        objs.append(C.shape('mframe', C.rounded_rect(pw - 0.02, 0.72, 0.14, 8, cx, 1.36),
                            [C.rounded_rect(pw - 0.12, 0.62, 0.10, 8, cx, 1.36)],
                            depth=0.035, bevel=0.008, mat=M['brass'], matrix=at(BULK - 0.014)))
        objs.append(C.shape('mirror', C.rounded_rect(pw - 0.11, 0.61, 0.10, 8, cx, 1.36), depth=0.008,
                            mat=M['mirror'], matrix=at(BULK - 0.006)))
    objs.append(C.rbox('plate', (0.36, 0.012, 0.09), (0, BULK - 0.012, DOOR_H + 0.17), M['brass'], bevel=0.005))
    C.marker('SIGN_FRONT', (0, BULK - 0.02, DOOR_H + 0.17), props={'kind': 'sign'})
    # colliders either side of the doorway
    hw = (W - DOOR_W / 2) / 2
    for s in (-1, 1):
        C.marker(f'COL_bulk_{s:+d}', (s * (DOOR_W / 2 + hw), yw, 1.0), half=(hw, 0.06, 1.0))
    C.marker('DOOR_FRONT', (0, BULK, 1.0), props={'kind': 'door', 'slide': DOOR_W})
    # override-panel spot in the space between carriages, on the bulkhead beside the doorway
    # (the -x side: the sliding door parks on the +x side)
    C.marker('SPAWN_PANEL_VEST', (-0.95, BULK + WALL_T + 0.005, 1.15), rot=(0, 0, math.pi), props={'kind': 'panel_spot', 'vestibule': 1})

    # sliding door leaf on the vestibule side, parked OPEN (game slides it)
    leaf = []
    ly = BULK + WALL_T + 0.025
    lat = C.place(C.WALL_END, (DOOR_W, ly, 0))
    lw = DOOR_W + 0.04
    lh = DOOR_H - 0.02
    leaf.append(C.shape('leaf', C.rounded_rect(lw, lh, 0.02, 2, 0, lh / 2),
                        [C.rounded_rect(0.5, 0.62, 0.06, 6, 0, 1.42)], depth=0.04, bevel=0.006,
                        mat=M['wood'], matrix=lat, tags=('door_front',)))
    leaf.append(C.rbox('leafglass', (0.52, 0.006, 0.64), (DOOR_W, ly, 1.42), M['glass'], tags=('door_front',)))
    for sy in (-1, 1):
        leaf.append(C.rbox('leafpanel', (0.5, 0.012, 0.6), (DOOR_W, ly + sy * 0.02, 0.5), M['trim'],
                           bevel=0.006, segs=2, tags=('door_front',)))
        leaf.append(C.tube('leafgrip', (DOOR_W - 0.33, ly + sy * 0.035, 0.95), (DOOR_W - 0.33, ly + sy * 0.035, 1.15),
                           0.012, M['brass'], segs=10, tags=('door_front',)))
    objs += leaf
    return objs


def vestibule_front(M):
    objs = []
    y0, y1 = BULK + WALL_T, L_HALF
    ln = y1 - y0
    yc = (y0 + y1) / 2
    objs.append(C.rbox('vfloor', (2 * W, ln, 0.05), (0, yc, -0.025), M['iron']))
    objs.append(C.rbox('vceil', (2 * W, ln, 0.04), (0, yc, CORNICE_Z + 0.02), M['iron']))
    for s in (-1, 1):
        # vestibule side wall with an exterior door (glazed upper half)
        objs.append(C.rbox('vwall', (WALL_T, ln, CORNICE_Z), (s * (W + WALL_T / 2), yc, CORNICE_Z / 2), M['iron']))
        objs.append(C.rbox('xdoor', (0.03, ln - 0.12, 1.92), (s * (W - 0.015), yc, 0.98), M['trim'], bevel=0.008, segs=2))
        objs.append(C.rbox('xdoorwin', (0.035, ln - 0.3, 0.5), (s * (W - 0.02), yc, 1.45), M['glass'], tags=('glass',)))
        objs.append(C.tube('xgrip', (s * (W - 0.05), yc - 0.2, 0.9), (s * (W - 0.05), yc - 0.2, 1.1), 0.012, M['brass']))
        C.marker(f'EXT_DOOR_{"L" if s < 0 else "R"}', (s * (W - 0.03), yc, 1.0), props={'kind': 'exterior_door'})
        # gangway portal + rubber bellows ribs
        objs.append(C.rbox('gport', ((W - 0.46), 0.04, CORNICE_Z), (s * (0.46 + (W - 0.46) / 2), y1 - 0.02, CORNICE_Z / 2), M['iron']))
        C.marker(f'COL_gang_{s:+d}', (s * (0.46 + (W - 0.46) / 2), y1 - 0.02, 1.0), half=((W - 0.46) / 2, 0.04, 1.0))
    objs.append(C.rbox('gporttop', (0.92, 0.04, CORNICE_Z - 2.0), (0, y1 - 0.02, 2.0 + (CORNICE_Z - 2.0) / 2), M['iron']))
    for k in range(3):
        yy = y1 - 0.05 + k * 0.025
        u = [(-0.5, 0.0), (-0.5, 2.06), (0.5, 2.06), (0.5, 0.0), (0.44, 0.0), (0.44, 2.0), (-0.44, 2.0), (-0.44, 0.0)]
        objs.append(C.shape('bellow', u, depth=0.018, bevel=0.007, mat=M['rubber'], matrix=C.place(C.WALL_END, (0, yy, 0))))
    return objs


# --------------------------------------------------------------- washroom
def washroom(M):
    """Lavatory compartment in the front-left bay. Door hinges on the bulkhead side and
    swings inward. Copied (rotated 180 deg) to the rear-right bay as washroom B."""
    o = []
    y0, y1 = BAYS[WC_BAY] - PITCH / 2 + 0.01, BULK       # 4.76 .. 6.75
    xf = -0.40                                           # aisle-side wall plane
    H = 2.06
    yc = (y0 + y1) / 2
    hl = (y1 - y0) / 2
    dc, dw, dh = 5.85, 0.64, 1.92                        # door centre (y), width, height
    lo, hi = dc - dw / 2 - yc, dc + dw / 2 - yc
    at = lambda x: C.place(C.WALL_LEFT, (x, yc, 0))
    o.append(C.rbox('wc_side', (W + xf, 0.05, H), ((xf - W) / 2, y0 + 0.025, H / 2), M['wood']))
    o.append(C.shape('wc_front', [(-hl, 0), (lo, 0), (lo, dh), (hi, dh), (hi, 0), (hl, 0), (hl, H), (-hl, H)],
                     depth=0.05, mat=M['wood'], matrix=at(xf)))
    o.append(C.shape('wc_arch', [(lo - 0.07, 0), (lo, 0), (lo, dh), (hi, dh), (hi, 0), (hi + 0.07, 0),
                                 (hi + 0.07, dh + 0.07), (lo - 0.07, dh + 0.07)],
                     depth=0.035, bevel=0.008, mat=M['trim'], matrix=at(xf + 0.03)))
    o.append(C.shape('wc_panel', C.rounded_rect(lo + hl - 0.16, 1.2, 0.04, 4, (-hl + lo) / 2, 1.0),
                     [C.rounded_rect(lo + hl - 0.28, 1.08, 0.03, 4, (-hl + lo) / 2, 1.0)],
                     depth=0.025, bevel=0.006, mat=M['trim'], matrix=at(xf + 0.03)))
    o.append(C.rbox('wc_cap', (0.09, 2 * hl + 0.02, 0.045), (xf, yc, H + 0.02), M['trim'], bevel=0.01, segs=2))
    o.append(C.rbox('wc_sign', (0.012, 0.3, 0.075), (xf + 0.03, dc, dh + 0.14), M['brass'], bevel=0.004))
    C.marker('WC_A_SIGN', (xf + 0.038, dc, dh + 0.14), rot=(0, 0, math.pi / 2), props={'kind': 'sign'})
    # wall sconce beside the door so washrooms are easy to spot
    ly, lz = dc - dw / 2 - 0.2, 1.72
    o.append(C.rbox('wc_sconceplate', (0.012, 0.07, 0.12), (xf + 0.03, ly, lz), M['brass'], bevel=0.004))
    o.append(C.tube('wc_sconcearm', (xf + 0.03, ly, lz), (xf + 0.12, ly, lz + 0.04), 0.008, M['brass'], segs=8))
    o.append(C.tube('wc_sconcecup', (xf + 0.12, ly, lz + 0.03), (xf + 0.12, ly, lz + 0.055), 0.04, M['brass'], segs=16))
    g = C.sphere('WcLampGlass', (xf + 0.12, ly, lz + 0.055), 0.065, M['wclamp'], scale=(1, 1, 1.25), segs=16, rings=10,
                 tags=('wclamp_A',))
    C.keep_below(g, lz + 0.135)
    o.append(g)
    C.marker('WC_A_LAMP', (xf + 0.2, ly, lz + 0.05), props={'kind': 'washroom_lamp'})
    # door leaf (tag wc_A) — hinge at y = dc + dw/2
    d = []
    d.append(C.rbox('wcd_leaf', (0.035, dw - 0.02, dh - 0.02), (xf, dc, dh / 2), M['wood'], bevel=0.006, segs=2, tags=('wc_A',)))
    for sx in (-1, 1):
        d.append(C.rbox('wcd_pan', (0.012, dw - 0.16, 0.62), (xf + sx * 0.02, dc, 1.35), M['trim'], bevel=0.008, segs=2, tags=('wc_A',)))
        for k in range(6):
            d.append(C.rbox('wcd_louvre', (0.01, dw - 0.18, 0.025), (xf + sx * 0.021, dc, 0.25 + k * 0.05),
                            M['trim'], rot=(0.5, 0, 0), tags=('wc_A',)))
        d.append(C.sphere('wcd_knob', (xf + sx * 0.05, dc - dw / 2 + 0.08, 1.0), 0.026, M['brass'], segs=12, rings=8, tags=('wc_A',)))
    d.append(C.rbox('wcd_ind', (0.01, 0.1, 0.03), (xf + 0.022, dc - dw / 2 + 0.08, 1.12), M['red'], tags=('wc_A',)))
    o += d
    # fittings: WC, cistern + chain, basin + tap, mirror
    tx, ty = -1.0, 6.42
    o.append(C.tube('wc_pedestal', (tx, ty, 0.0), (tx, ty, 0.3), 0.11, M['porcelain'], segs=18))
    bowl = C.sphere('wc_bowl', (tx, ty, 0.42), 0.2, M['porcelain'], scale=(1, 1.15, 0.75), segs=22, rings=12)
    C.keep_below(bowl, 0.421)
    o.append(bowl)
    o.append(C.shape('wc_seat', C.rounded_rect(0.38, 0.44, 0.17, 6, tx, ty), [C.rounded_rect(0.24, 0.3, 0.11, 6, tx, ty)],
                     depth=0.03, bevel=0.01, mat=M['trim'], matrix=Matrix.Translation((0, 0, 0.435))))
    o.append(C.rbox('wc_lid', (0.38, 0.03, 0.46), (tx, ty + 0.24, 0.68), M['trim'], bevel=0.01, segs=2, rot=(-0.12, 0, 0)))
    o.append(C.rbox('wc_cistern', (0.42, 0.18, 0.26), (tx, y1 - 0.1, 1.85), M['iron'], bevel=0.015, segs=2))
    o.append(C.tube('wc_pipe', (tx + 0.12, y1 - 0.08, 1.72), (tx + 0.12, ty + 0.12, 0.45), 0.018, M['brass'], segs=10))
    o.append(C.tube('wc_chain', (tx - 0.16, y1 - 0.12, 1.72), (tx - 0.16, y1 - 0.2, 1.25), 0.004, M['iron'], segs=6))
    o.append(C.sphere('wc_pull', (tx - 0.16, y1 - 0.2, 1.22), 0.025, M['porcelain'], scale=(1, 1, 1.6), segs=10, rings=6))
    bx, by = -1.2, y0 + 0.3
    basin = C.sphere('wc_basin', (bx, by, 0.85), 0.17, M['porcelain'], scale=(1.1, 0.9, 0.6), segs=20, rings=10)
    C.keep_below(basin, 0.851)
    o.append(basin)
    o.append(C.tube('wc_basinleg', (bx, by, 0), (bx, by, 0.76), 0.05, M['porcelain'], segs=14))
    o.append(C.tube('wc_tap', (-W + 0.03, by, 0.98), (bx + 0.05, by, 0.98), 0.012, M['brass'], segs=8))
    o.append(C.tube('wc_spout', (bx + 0.05, by, 0.98), (bx + 0.07, by, 0.92), 0.01, M['brass'], segs=8))
    if THEME == 'lavender':
        o += lux_washroom(M, y0, y1, xf, H, tx, ty, bx, by)
    else:
        o.append(C.rbox('wc_mframe', (0.48, 0.02, 0.6), (-0.95, y0 + 0.06, 1.45), M['brass'], bevel=0.008, segs=2))
        o.append(C.rbox('wc_mirror', (0.42, 0.012, 0.54), (-0.95, y0 + 0.07, 1.45), M['mirror']))
    C.marker('COL_wc_A', ((xf - W) / 2 + 0.03, yc, 1.0), half=((W + xf) / 2 + 0.03, hl, 1.0))
    C.marker('WC_A_DOOR', (xf + 0.32, dc, 1.0), props={'kind': 'washroom_door', 'hinge': [xf, dc + dw / 2]})
    C.marker('SPAWN_PANEL_WC_A', (-0.72, y0 + 0.06, 0.42), rot=(0, 0, math.pi), props={'kind': 'panel_spot', 'washroom': 1})
    C.marker('WC_A_INSIDE', (-0.95, 5.55, 0), rot=(0, 0, -math.pi / 2), props={'kind': 'washroom_inside'})
    return o


def lux_washroom(M, y0, y1, xf, H, tx, ty, bx, by):
    """Carriage 3's washrooms: the same little room, done up like the lounge: marble below a brass dado rail,
    lavender damask above, the usual washroom floor, a marble vanity, a gilt oval mirror with lamps either side,
    a towel ring, a vase of flowers."""
    o = []
    x0, x1 = -W, xf                                     # inside: outer wall .. door wall
    xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
    lx, ly = x1 - x0, y1 - y0
    # walls: outer wall, the bulkhead end, the partition end (marble low, damask high, brass rail between)
    for name, size, loc in (('wcl_out', (0.012, ly - 0.06, 1.0), (x0 + 0.008, ym, 0.5)),
                            ('wcl_end', (lx - 0.06, 0.012, 1.0), (xm, y1 - 0.008, 0.5)),
                            ('wcl_part', (lx - 0.06, 0.012, 1.0), (xm, y0 + 0.058, 0.5))):
        o.append(C.rbox(name, size, loc, M['marble'], bevel=0.003))
        big = (size[0], size[1], H - 1.06)
        o.append(C.rbox(name + 'p', big, (loc[0], loc[1], 1.06 + (H - 1.06) / 2), M['curtain']))
        rail = (max(size[0], 0.03), max(size[1], 0.03), 0.035)
        o.append(C.rbox(name + 'r', rail, (loc[0], loc[1], 1.03), M['brass'], bevel=0.008, segs=2))
        o.append(C.rbox(name + 'k', (max(size[0], 0.025), max(size[1], 0.025), 0.08), (loc[0], loc[1], 0.04), M['marbleDark'], bevel=0.004))
    # (the floor stays the carriage's own washroom floor)
    # marble vanity on brass legs around the basin
    o.append(C.rbox('wcl_vanity', (0.5, 0.46, 0.05), (bx + 0.03, by, 0.79), M['marble'], bevel=0.01, segs=2))
    o.append(C.rbox('wcl_vanityedge', (0.52, 0.48, 0.015), (bx + 0.03, by, 0.76), M['brass'], bevel=0.004))
    for sy in (-1, 1):
        o.append(C.tube('wcl_leg', (bx + 0.24, by + sy * 0.2, 0.0), (bx + 0.24, by + sy * 0.2, 0.76), 0.014, M['brass'], segs=10))
    o.append(C.tube('wcl_vase', (bx - 0.12, by + 0.16, 0.815), (bx - 0.12, by + 0.16, 0.95), 0.03, M['glass'], segs=12))
    for k in range(5):
        a = k * 1.25
        o.append(C.tube('wcl_stem', (bx - 0.12, by + 0.16, 0.9), (bx - 0.12 + 0.05 * math.cos(a), by + 0.16 + 0.05 * math.sin(a), 1.08), 0.003, M['leaf'], segs=4))
        o.append(C.sphere('wcl_bloom', (bx - 0.12 + 0.05 * math.cos(a), by + 0.16 + 0.05 * math.sin(a), 1.09), 0.022, M['flower'], segs=8, rings=6))
    o.append(C.rbox('wcl_soap', (0.08, 0.06, 0.012), (bx + 0.18, by - 0.15, 0.822), M['brass'], bevel=0.004))
    # gilt oval mirror, a little lamp either side of it
    mz, my = 1.5, y0 + 0.07
    o.append(C.shape('wcl_mframe', [(0.27 * math.cos(2 * math.pi * i / 32), mz + 0.34 * math.sin(2 * math.pi * i / 32)) for i in range(32)],
                     [[(0.22 * math.cos(2 * math.pi * i / 32), mz + 0.29 * math.sin(2 * math.pi * i / 32)) for i in range(32)]],
                     depth=0.03, bevel=0.01, mat=M['brass'], matrix=Matrix.Translation((-0.95, my, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    o.append(C.shape('wcl_mirror', [(0.225 * math.cos(2 * math.pi * i / 32), mz + 0.295 * math.sin(2 * math.pi * i / 32)) for i in range(32)],
                     depth=0.008, mat=M['mirror'], matrix=Matrix.Translation((-0.95, my + 0.006, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')))
    o.append(C.sphere('wcl_crest', (-0.95, my + 0.02, mz + 0.37), 0.035, M['brass'], scale=(1.4, 0.5, 1), segs=12, rings=6))
    for sx in (-1, 1):
        lx2 = -0.95 + sx * 0.36
        o.append(C.rbox('wcl_sconce', (0.05, 0.012, 0.09), (lx2, my + 0.006, mz + 0.05), M['brass'], bevel=0.004))
        o.append(C.tube('wcl_sconcearm', (lx2, my + 0.01, mz + 0.05), (lx2, my + 0.09, mz + 0.1), 0.006, M['brass'], segs=8))
        o.append(C.sphere('wcl_bulb', (lx2, my + 0.09, mz + 0.14), 0.032, M['bulb'], scale=(1, 1, 1.3), segs=12, rings=8))
    # towel ring with a folded lavender towel, by the door
    rx, ry = x1 - 0.03, y1 - 0.25
    o.append(C.tube('wcl_ringplate', (rx, ry, 1.2), (rx - 0.012, ry, 1.2), 0.025, M['brass'], segs=12))
    o.append(C.tube('wcl_ring', (rx - 0.06, ry - 0.07, 1.1), (rx - 0.06, ry + 0.07, 1.1), 0.006, M['brass'], segs=8))
    o.append(C.rbox('wcl_towel', (0.02, 0.16, 0.28), (rx - 0.06, ry, 0.95), M['velvet'], bevel=0.008, segs=2))
    # the flush: brass instead of iron, a brass grab rail
    o.append(C.rbox('wcl_cistern', (0.44, 0.2, 0.28), (tx, y1 - 0.1, 1.85), M['brass'], bevel=0.02, segs=2))
    o.append(C.tube('wcl_grab', (x0 + 0.04, ty - 0.2, 0.8), (x0 + 0.04, ty + 0.2, 0.8), 0.012, M['brass'], segs=10))
    return o


def panel_spots():
    """Low on the wall between facing benches (leg height) — 13 per carriage."""
    for i, yb in enumerate(BAYS):
        for s in (-1, 1):
            if (s < 0 and i == WC_BAY) or (s > 0 and i == len(BAYS) - 1 - WC_BAY):
                continue
            C.marker(f'SPAWN_PANEL_{i}{"L" if s < 0 else "R"}', (s * (W - 0.03), yb if s < 0 else yb, 0.42),
                     rot=(0, 0, -s * math.pi / 2), props={'kind': 'panel_spot'})


# -------------------------------------------------------------------- build
def build():
    M = materials()
    if BENCHES:
        place_benches(M)
    left = left_wall_run(M) + emergency_handle(M)
    C.mirror_copy_180(left)
    ceiling(M)
    lamps(M)
    floor(M)
    wc = washroom(M)
    for o in C.mirror_copy_180(wc):
        if 'wc_A' in o.get('tags', []):
            o['tags'] = ['wc_B']
        if 'wclamp_A' in o.get('tags', []):
            o['tags'] = ['wclamp_B']
    if BENCHES:
        panel_spots()
    front = bulkhead_front(M) + vestibule_front(M)
    rear = C.mirror_copy_180(front)
    for o in rear:
        if 'door_front' in o.get('tags', []):
            o['tags'] = ['door_rear']
        elif 'poster' in o.get('tags', []):
            o['tags'] = ['poster_r']
    # rear copies of the front-end markers (rotated 180 degrees about Z)
    for e in [o for o in C.bpy.context.scene.objects if o.type == 'EMPTY']:
        if e.name.startswith(('COL_bulk', 'COL_gang', 'DOOR_FRONT', 'EXT_DOOR', 'SIGN_FRONT', 'COL_wc_A', 'WC_A', 'SPAWN_PANEL_WC_A', 'SPAWN_PANEL_VEST')):
            name = {'DOOR_FRONT': 'DOOR_REAR', 'SIGN_FRONT': 'SIGN_REAR'}.get(e.name) or (e.name.replace('_A', '_B') if '_A' in e.name else e.name + '_R')
            C.marker(name, (-e.location.x, -e.location.y, e.location.z),
                     half=tuple(e.scale) if e.name.startswith('COL') else None,
                     rot=(0, 0, e.rotation_euler.z + math.pi),
                     props={k: e[k] for k in e.keys() if k != 'tags'})
    # side-wall colliders (whole length) – the game also clamps x
    for s in (-1, 1):
        C.marker(f'COL_wall_{s:+d}', (s * (W + 0.05), 0, 1.0), half=(0.05, L_HALF, 1.0))
    return dict(groups={'glass': 'Carriage_WindowGlass', 'door_front': 'DoorLeaf_Front', 'door_rear': 'DoorLeaf_Rear',
                        'wc_A': 'WashroomDoor_A', 'wc_B': 'WashroomDoor_B',
                        'wclamp_A': 'WcLampGlass_A', 'wclamp_B': 'WcLampGlass_B'},
                meta={'length': 2 * L_HALF, 'innerWidth': 2 * W, 'ceiling': PEAK_Z, 'eyeHeight': 1.6})


def post():
    # washroom doors pivot on their hinges (A on the left wall, B rotated 180 degrees)
    objs = C.bpy.data.objects
    C.set_origin(objs['WashroomDoor_A'], (-0.40, 6.17, 0))
    C.set_origin(objs['WashroomDoor_B'], (0.40, -6.17, 0))


def preview():
    """Camera + lights for the Cycles preview render (not exported)."""
    lights = [((0, yb, 2.45), (1.0, 0.62, 0.3), 22 if i != 4 else 4, 0.1) for i, yb in enumerate(BAYS)]
    lights.append(((0, -L_HALF - 0.3, 1.2), (1.0, 0.05, 0.03), 120, 0.3))     # distant red doorway
    lights.append(((0.0, 6.3, 1.7), (0.7, 0.8, 1.0), 6, 0.05))                 # faint fill (flashlight-ish)
    return dict(cam_loc=(0.12, 6.2, 1.6), cam_target=(-0.05, -6, 1.25), lights=lights, lens=17)
