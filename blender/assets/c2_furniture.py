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
  Sideboard     lounge sideboard, 3 drawers          CardCatalogue  oak chest of little index drawers
  RollTopDesk   records roll-top desk, 2 drawer stacks  Bureau     painted signal-room chest of drawers
  ChartCabinet  low plan chest of shallow chart drawers  Partition  wooden screen between two seat bays
                (standing across the bay, x -1.30 .. -0.55, y = 0; boards hang on its faces)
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
    M['oak'] = C.pbr('PaleOak', 'wood', tile=0.5, seed=31, dark='#5a3f22', mid='#7d5a33', light='#a07a48')
    M['greenpaint'] = C.pbr('SignalGreenPaint', base=C.srgb('#1c3a2b'), rough=0.55)
    M['marble'] = C.pbr('SideboardMarble', base=C.srgb('#8f8a80'), rough=0.25)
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

    # --- LOUNGE: sideboard — marble top, three drawers, two cupboard doors, turned legs, a decanter
    sb = [rb('sb_body', (0.44, 1.3, 0.62), (-1.2, 0, 0.5), M['wood'], bevel=0.012, segs=2),
          rb('sb_top', (0.5, 1.38, 0.035), (-1.19, 0, 0.83), M['marble'], bevel=0.01, segs=2),
          rb('sb_back', (0.03, 1.3, 0.16), (-1.41, 0, 0.92), M['wood'], bevel=0.006)]
    for y in (-0.42, 0, 0.42):
        sb += [rb('sb_drawer', (0.02, 0.38, 0.14), (-0.975, y, 0.7), M['trim'], bevel=0.005),
               C.sphere('sb_knob', (-0.958, y, 0.7), 0.017, M['brass'], segs=10, rings=6)]
    for y in (-0.32, 0.32):
        sb += [rb('sb_door', (0.02, 0.6, 0.38), (-0.975, y, 0.39), M['trim'], bevel=0.006),
               rb('sb_doorpanel', (0.01, 0.48, 0.28), (-0.962, y, 0.39), M['wood'], bevel=0.004)]
    for y in (-0.6, 0.6):
        for x in (-1.38, -1.02):
            sb.append(tube('sb_leg', (x, y, 0.0), (x, y, 0.19), 0.025, M['trim'], segs=10))
    sb += [tube('sb_decanter', (-1.25, -0.35, 0.85), (-1.25, -0.35, 1.05), 0.055, M['glass'], segs=14),
           tube('sb_stopper', (-1.25, -0.35, 1.05), (-1.25, -0.35, 1.11), 0.018, M['glass'], segs=10),
           tube('sb_glass1', (-1.15, -0.18, 0.85), (-1.15, -0.18, 0.94), 0.03, M['glass'], segs=10),
           rb('sb_photo', (0.02, 0.16, 0.2), (-1.36, 0.35, 0.96), M['brass'], bevel=0.004, rot=(0, -0.2, 0))]
    item('Sideboard', sb)

    # --- LOUNGE: card catalogue — a tall pale-oak chest of little index drawers
    cc = [rb('cc_body', (0.42, 0.86, 1.4), (-1.21, 0, 0.74), M['oak'], bevel=0.012, segs=2),
          rb('cc_cap', (0.46, 0.92, 0.05), (-1.2, 0, 1.465), M['trim'], bevel=0.01, segs=2),
          rb('cc_plinth', (0.46, 0.92, 0.06), (-1.2, 0, 0.03), M['trim'], bevel=0.008)]
    for row in range(6):
        z = 0.22 + row * 0.205
        for col in range(3):
            y = -0.27 + col * 0.27
            cc += [rb('cc_drawer', (0.015, 0.24, 0.17), (-0.993, y, z), M['oak'], bevel=0.004),
                   rb('cc_label', (0.005, 0.07, 0.03), (-0.984, y, z + 0.04), M['brass']),
                   C.sphere('cc_pull', (-0.982, y, z - 0.02), 0.011, M['brass'], segs=8, rings=5)]
    item('CardCatalogue', cc)

    # --- RECORDS: roll-top desk — tambour hood over pigeonholes, a drawer stack each side
    rt = [rb('rt_top', (0.66, 1.24, 0.04), (-1.12, 0, 0.76), M['wood'], bevel=0.01, segs=2),
          rb('rt_back', (0.06, 1.2, 0.52), (-1.4, 0, 1.03), M['trim'], bevel=0.006),
          rb('rt_sideL', (0.4, 0.04, 0.5), (-1.22, -0.6, 1.02), M['trim'], bevel=0.006),
          rb('rt_sideR', (0.4, 0.04, 0.5), (-1.22, 0.6, 1.02), M['trim'], bevel=0.006)]
    for k in range(9):                                    # the curved slatted hood, rolled half open
        a = k / 8 * math.pi / 2
        rt.append(rb('rt_slat', (0.045, 1.16, 0.018), (-1.38 + 0.36 * (1 - math.cos(a)) * 0.55, 0, 0.8 + 0.5 * math.sin(a) * 0.9 + 0.05),
                     M['wood'], rot=(0, -a + math.pi / 2, 0), bevel=0.004))
    for r in range(2):
        for c in range(5):
            rt.append(rb('rt_hole', (0.2, 0.2, 0.012), (-1.28, -0.44 + c * 0.22, 0.9 + r * 0.16), M['wood']))
    for c in range(6):
        rt.append(rb('rt_div', (0.2, 0.012, 0.32), (-1.28, -0.55 + c * 0.22, 0.96), M['wood']))
    rt += [rb('rt_letter', (0.12, 0.004, 0.09), (-1.25, -0.33, 0.97), M['paper'], rot=(0, 0, 0.1)),
           rb('rt_letter2', (0.12, 0.004, 0.09), (-1.25, 0.11, 1.12), M['paper'])]
    for y in (-0.42, 0.42):
        rt.append(rb('rt_ped', (0.58, 0.36, 0.72), (-1.13, y, 0.37), M['trim'], bevel=0.01, segs=2))
        for z in (0.58, 0.36, 0.14):
            rt += [rb('rt_drawer', (0.02, 0.3, 0.18), (-0.835, y, z), M['wood'], bevel=0.005),
                   tube('rt_pull', (-0.82, y - 0.05, z), (-0.82, y + 0.05, z), 0.007, M['iron'], segs=8)]
    item('RollTopDesk', rt)

    # --- SIGNAL ROOM: bureau — painted green railway chest of drawers, graduated, with an enamel sign
    bu = [rb('bu_body', (0.48, 0.98, 1.24), (-1.19, 0, 0.66), M['greenpaint'], bevel=0.015, segs=2),
          rb('bu_top', (0.52, 1.04, 0.04), (-1.18, 0, 1.3), M['wood'], bevel=0.01, segs=2),
          rb('bu_base', (0.52, 1.04, 0.08), (-1.18, 0, 0.04), M['iron'], bevel=0.006)]
    for z, h in ((1.08, 0.24), (0.78, 0.27), (0.45, 0.3), (0.16, 0.2)):
        bu += [rb('bu_drawer', (0.02, 0.88, h - 0.04), (-0.945, 0, z), M['greenpaint'], bevel=0.006),
               rb('bu_rim', (0.012, 0.9, h - 0.02), (-0.952, 0, z), M['brass'], bevel=0.003)]
        for y in (-0.26, 0.26):
            bu.append(tube('bu_handle', (-0.925, y - 0.06, z), (-0.925, y + 0.06, z), 0.009, M['brass'], segs=8))
    bu += [rb('bu_sign', (0.006, 0.34, 0.1), (-0.94, 0, 1.22), M['paper'], bevel=0.003),
           tube('bu_lamp', (-1.25, 0.3, 1.32), (-1.25, 0.3, 1.5), 0.04, M['iron'], segs=12),
           C.sphere('bu_lampglass', (-1.25, 0.3, 1.44), 0.035, M['lampred'], segs=10, rings=6)]
    item('Bureau', bu)

    # --- SIGNAL ROOM: plan chest — wide, low, six shallow drawers for track charts, rolled charts on top
    pc = [rb('pc_body', (0.62, 1.4, 0.72), (-1.13, 0, 0.4), M['wood'], bevel=0.012, segs=2),
          rb('pc_top', (0.66, 1.44, 0.035), (-1.12, 0, 0.775), M['trim'], bevel=0.01, segs=2),
          rb('pc_kick', (0.6, 1.36, 0.06), (-1.13, 0, 0.03), M['iron'], bevel=0.005)]
    for i in range(6):
        z = 0.12 + i * 0.105
        pc += [rb('pc_drawer', (0.02, 1.3, 0.085), (-0.815, 0, z), M['trim'], bevel=0.004),
               rb('pc_label', (0.005, 0.12, 0.035), (-0.803, -0.35, z), M['paper']),
               tube('pc_pull', (-0.8, 0.25, z), (-0.8, 0.45, z), 0.007, M['brass'], segs=8)]
    for k, (x, y) in enumerate(((-1.2, -0.3), (-1.05, -0.12), (-1.25, 0.2))):
        pc.append(tube('pc_chart', (x, y - 0.32, 0.83 + 0.0 * k), (x, y + 0.32, 0.83), 0.04, M['paper'], segs=12))
    pc.append(rb('pc_ruler', (0.04, 0.6, 0.006), (-0.95, 0.4, 0.797), M['brass']))
    item('ChartCabinet', pc)

    # --- partition: a panelled wooden screen standing across a seat bay, boards can hang on either face
    pt = [rb('pt_panel', (0.75, 0.05, 1.72), (-0.925, 0, 0.88), M['wood'], bevel=0.01, segs=2),
          rb('pt_rail', (0.79, 0.07, 0.04), (-0.925, 0, 1.76), M['brass'], bevel=0.008),
          rb('pt_foot', (0.79, 0.09, 0.07), (-0.925, 0, 0.035), M['trim'], bevel=0.006),
          rb('pt_post', (0.05, 0.07, 1.78), (-0.53, 0, 0.89), M['trim'], bevel=0.008)]
    for s in (-1, 1):
        pt += [rb('pt_moulding', (0.62, 0.01, 0.6), (-0.925, s * 0.03, 0.45), M['trim'], bevel=0.004),
               rb('pt_moulding2', (0.62, 0.01, 0.78), (-0.925, s * 0.03, 1.25), M['trim'], bevel=0.004)]
    item('Partition', pt)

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
