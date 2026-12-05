"""
ASSET: c2_furniture  ->  assets/models/c2_furniture.glb

Furniture kit for carriage 2. Every item is modelled for the LEFT wall of a seat
bay, positioned relative to the bay centre (Blender y = 0), so the game can drop it
into any bay; for the right wall it rotates the item 180 degrees.
Wall-mounted boards are modelled facing Blender -Y (Three.js +Z) with their back at
the origin.

Top-level objects (the game clones them by name):
  BoothPair     two facing emerald benches          BoothTable   table between them
  Desk          conductor's desk with 3 drawers      DeskLamp     green banker's lamp glass
  Cabinet       iron filing cabinet, 4 drawers       Shelf        shelf of log books & boxes
  Suitcase      leather case for the luggage racks   Lantern      oil lantern for tables
  RelayPanel    signal relay cabinet; Relay_Lever_0..2 pivot at their bases; Relay_Lamp
  DiagramBoard  framed board, face = DiagramFace     NoticeBoard  cork board, face = NoticeFace
"""
import math
from mathutils import Matrix
from lib import core as C
from assets import carriage as base

bpy = C.bpy


def mats():
    base.THEME = 'emerald'
    M = base.materials()
    M['leather'] = C.pbr('OldLeather', 'velvet', tile=0.4, tone='#2a1a10', worn='#4a3020', seed=14)
    M['paper'] = C.pbr('BoardPaper', base=C.srgb('#b3a688'), rough=0.9)
    M['cork'] = C.pbr('Cork', 'wood', tile=0.3, seed=22, dark='#5a4026', mid='#7a5a36', light='#9a7a4a')
    M['greenglass'] = C.pbr('BankerGlass', base=C.srgb('#1f6a3c'), rough=0.2, emission=(0.35, 1.0, 0.5), emission_strength=1.2)
    M['flame'] = C.pbr('LanternFlame', base=C.srgb('#ffcf7a'), rough=0.4, emission=(1.0, 0.65, 0.3), emission_strength=6.0)
    M['lampred'] = C.pbr('RelayLamp', base=C.srgb('#3a0808'), rough=0.2, emission=(1.0, 0.1, 0.05), emission_strength=3.0)
    M['book'] = C.pbr('BookCloth', 'velvet', tile=0.2, tone='#3a2418', worn='#5a3a26', seed=16)
    return M


def group(name, objs, tag=None):
    """Join objs into one mesh object called name (tagged so finalize leaves it alone)."""
    for o in objs:
        o['tags'] = [tag or name]
    return name


def build():
    M = mats()
    rb, tube = C.rbox, C.tube
    X = base.BENCH_X
    groups = {}

    def item(name, parts):
        for p in parts:
            p['tags'] = [name]
        groups[name] = name

    # --- booth pair (two facing benches, aisle side +X), reusing carriage 1's bench model
    parts = base.bench_parts(M)
    booth = []
    for tag, mtx in (('A', Matrix.Translation((X, -base.BENCH_OFF, 0))),
                     ('B', Matrix.Translation((X, base.BENCH_OFF, 0)) @ Matrix.Scale(-1, 4, (0, 1, 0)))):
        for pt in parts:
            booth.append(C.duplicate(pt, pt.name + tag, mtx))
    for pt in parts:
        bpy.data.objects.remove(pt)
    item('BoothPair', booth)

    # --- table between the benches: top, brass edge, pedestal, wall bracket
    item('BoothTable', [
        rb('t_top', (0.62, 0.5, 0.04), (-1.08, 0, 0.72), M['wood'], bevel=0.012, segs=2),
        rb('t_edge', (0.64, 0.52, 0.012), (-1.08, 0, 0.695), M['brass'], bevel=0.004),
        tube('t_leg', (-0.92, 0, 0.0), (-0.92, 0, 0.7), 0.03, M['iron'], segs=10),
        rb('t_foot', (0.26, 0.26, 0.03), (-0.92, 0, 0.015), M['iron'], bevel=0.01),
        rb('t_bracket', (0.03, 0.3, 0.12), (-base.W + 0.02, 0, 0.66), M['brass'], bevel=0.006)])

    # --- conductor's desk with three drawers on the aisle side
    desk = [rb('d_top', (0.62, 1.1, 0.045), (-1.1, 0, 0.78), M['wood'], bevel=0.012, segs=2),
            rb('d_body', (0.55, 1.02, 0.7), (-1.12, 0, 0.4), M['trim'], bevel=0.01, segs=2)]
    for k, y in enumerate((-0.33, 0, 0.33)):
        desk.append(rb('d_drawer', (0.02, 0.3, 0.17), (-0.835, y, 0.6), M['wood'], bevel=0.005))
        desk.append(tube('d_pull', (-0.82, y - 0.05, 0.6), (-0.82, y + 0.05, 0.6), 0.008, M['brass'], segs=8))
    desk += [rb('d_ledger', (0.22, 0.3, 0.03), (-1.05, -0.25, 0.82), M['book'], bevel=0.004),
             rb('d_papers', (0.24, 0.32, 0.004), (-1.0, 0.18, 0.805), M['paper'], rot=(0, 0, 0.2)),
             tube('dl_stem', (-1.25, 0.35, 0.8), (-1.25, 0.35, 1.08), 0.01, M['brass'], segs=8),
             rb('dl_base', (0.12, 0.18, 0.03), (-1.25, 0.35, 0.815), M['brass'], bevel=0.008)]
    item('Desk', desk)
    shade = tube('DeskLamp', (-1.25, 0.25, 1.1), (-1.25, 0.47, 1.1), 0.055, M['greenglass'], segs=16)
    item('DeskLamp', [shade])

    # --- filing cabinet (4 drawers facing the aisle)
    cab = [rb('c_body', (0.42, 0.44, 1.22), (-1.2, 0, 0.61), M['iron'], bevel=0.01, segs=2)]
    for k in range(4):
        z = 0.18 + k * 0.29
        cab.append(rb('c_drawer', (0.02, 0.38, 0.25), (-0.985, 0, z), M['iron'], bevel=0.004))
        cab.append(tube('c_pull', (-0.965, -0.05, z + 0.06), (-0.965, 0.05, z + 0.06), 0.009, M['brass'], segs=8))
        cab.append(rb('c_label', (0.006, 0.08, 0.04), (-0.973, 0, z - 0.04), M['paper']))
    item('Cabinet', cab)

    # --- shelf of log books
    sh = [rb('s_frame', (0.3, 0.92, 1.7), (-1.29, 0, 0.85), M['trim'], bevel=0.01, segs=2)]
    for k in range(4):
        z = 0.2 + k * 0.4
        sh.append(rb('s_board', (0.3, 0.9, 0.025), (-1.27, 0, z), M['wood']))
        y = -0.4
        while y < 0.38:
            w = 0.05 + 0.04 * ((k * 7 + int(y * 50)) % 3) / 2
            h = 0.24 + 0.08 * ((k * 3 + int(y * 31)) % 3) / 2
            sh.append(rb('s_book', (0.22, w, h), (-1.28, y + w / 2, z + 0.012 + h / 2), M['book'], bevel=0.004))
            y += w + 0.008
    item('Shelf', sh)

    # --- suitcase for the luggage racks
    item('Suitcase', [rb('su_body', (0.3, 0.5, 0.17), (-1.2, 0, 1.98), M['leather'], bevel=0.02, segs=2),
                      rb('su_band', (0.31, 0.04, 0.175), (-1.2, -0.12, 1.98), M['brass']),
                      rb('su_band2', (0.31, 0.04, 0.175), (-1.2, 0.12, 1.98), M['brass']),
                      tube('su_handle', (-1.05, -0.06, 2.07), (-1.05, 0.06, 2.07), 0.01, M['brass'], segs=8)])

    # --- oil lantern for tables
    item('Lantern', [tube('l_base', (-1.05, 0.12, 0.74), (-1.05, 0.12, 0.76), 0.05, M['brass'], segs=12),
                     tube('l_glass', (-1.05, 0.12, 0.76), (-1.05, 0.12, 0.9), 0.04, M['glass'], segs=12),
                     tube('l_top', (-1.05, 0.12, 0.9), (-1.05, 0.12, 0.93), 0.05, M['brass'], segs=12),
                     tube('l_handle', (-1.05, 0.08, 0.96), (-1.05, 0.16, 0.96), 0.006, M['brass'], segs=6)])
    flame = C.sphere('LanternFlame', (-1.05, 0.12, 0.8), 0.016, M['flame'], scale=(1, 1, 1.8), segs=8, rings=6)
    item('LanternFlame', [flame])

    # --- wall-mounted things (face Blender -Y, back on the origin)
    D = -0.0
    relay = [rb('r_cab', (0.62, 0.16, 0.92), (0, D - 0.08, 0), M['iron'], bevel=0.012, segs=2),
             rb('r_frame', (0.66, 0.02, 0.96), (0, D - 0.162, 0), M['brass'], bevel=0.006),
             rb('r_face', (0.56, 0.01, 0.86), (0, D - 0.168, 0), M['iron'])]
    for i, x in enumerate((-0.18, 0, 0.18)):
        relay.append(rb('r_slot', (0.05, 0.012, 0.3), (x, D - 0.175, -0.12), M['trim']))
        for k, z in enumerate((-0.25, -0.12, 0.01)):
            relay.append(rb('r_tick', (0.03, 0.01, 0.012), (x + 0.045, D - 0.176, z), M['brass']))
            for n in range(k + 1):    # 1, 2, 3 brass pips next to each notch
                relay.append(C.sphere('r_pip', (x + 0.075, D - 0.177, z - 0.008 + n * 0.012), 0.004, M['brass'], segs=6, rings=4))
        relay.append(rb('r_label', (0.12, 0.006, 0.035), (x, D - 0.176, 0.16), M['paper']))
    relay += [tube('r_gauge', (0.18, D - 0.17, 0.32), (0.18, D - 0.2, 0.32), 0.06, M['brass'], segs=20),
              tube('r_dial', (0.18, D - 0.2, 0.32), (0.18, D - 0.203, 0.32), 0.05, M['paper'], segs=20),
              tube('r_lampring', (-0.18, D - 0.17, 0.32), (-0.18, D - 0.19, 0.32), 0.04, M['brass'], segs=14),
              rb('r_plate', (0.3, 0.008, 0.05), (0, D - 0.176, 0.4), M['brass'])]
    item('RelayPanel', relay)
    lamp = C.sphere('Relay_Lamp', (-0.18, D - 0.19, 0.32), 0.03, M['lampred'], scale=(1, 0.7, 1), segs=12, rings=6)
    item('Relay_Lamp', [lamp])
    for i, x in enumerate((-0.18, 0, 0.18)):
        lv = [tube(f'rl{i}_arm', (x, D - 0.19, -0.12), (x, D - 0.19, 0.12), 0.012, M['iron'], segs=10),
              C.sphere(f'rl{i}_knob', (x, D - 0.19, 0.14), 0.03, M['red'], segs=12, rings=6)]
        item(f'Relay_Lever_{i}', lv)

    item('DiagramBoard', [rb('db_frame', (0.86, 0.03, 0.66), (0, -0.015, 0), M['trim'], bevel=0.01, segs=2),
                          rb('db_glass', (0.8, 0.004, 0.6), (0, -0.034, 0), M['glass'])])
    item('DiagramFace', [rb('DiagramFace', (0.8, 0.004, 0.6), (0, -0.031, 0), M['paper'])])
    item('NoticeBoard', [rb('nb_cork', (0.4, 0.02, 0.5), (0, -0.01, 0), M['cork'], bevel=0.006),
                         rb('nb_frame', (0.44, 0.015, 0.54), (0, -0.004, 0), M['trim'], bevel=0.005)])
    item('NoticeFace', [rb('NoticeFace', (0.3, 0.003, 0.4), (0, -0.022, 0), M['paper'], rot=(0, 0.03, 0))])
    for x, z in ((-0.12, 0.17), (0.12, 0.17)):
        C.sphere('pin', (x, -0.026, z), 0.008, M['red'], segs=6, rings=4)['tags'] = ['NoticeBoard']
    return dict(groups=groups, meta={'kit': 'carriage2'})


def post():
    objs = bpy.data.objects
    for i, x in enumerate((-0.18, 0, 0.18)):
        C.set_origin(objs[f'Relay_Lever_{i}'], (x, -0.19, -0.12))
    # every item at the scene root, no stray static mesh
    st = objs.get('C2_furniture_Static')
    if st and len(st.data.polygons) == 0:
        bpy.data.objects.remove(st)
