"""
ASSET: c3_furniture  ->  assets/models/c3_furniture.glb

Furniture kit for carriage 3, THE LOUNGE: pale lavender velvet, ivory linen,
dark polished mahogany and brass. As with carriage 2, every wall item is modelled
for the LEFT wall of a seat bay, relative to the bay centre (Blender y = 0); the
game rotates it 180 degrees for the right wall. Aisle items (the dining table,
the chandelier, Hale, the rug) are modelled about x = 0.
Wall-mounted boards (paintings, the lever) face Blender -Y with their back at the
origin, like carriage 2's boards.

Top-level objects (the game clones them by name):
  BoothPair, BoothTable   lavender booth + table (carriage 1's bench)
  UprightPiano            old upright piano against the wall; PianoKey_0..12 = the one
                          octave that still plays (C5..C6), each pivoting at its back
  PianoStool, QuillInk    stool; quill pen standing in an inkwell (knocked over)
  BarCounter, BarBack     counter you can crouch behind; low back cabinet of bottles
  BarStool, MusicBox, MusicBoxLid (pivot at the hinge)
  DiningTable             long narrow table, ivory cloth to 0.2 m off the floor (hollow
                          underneath: you can hide there), with its place settings
  DiningChair             faces +X (towards the table when on the -X side)
  Candelabra, CandleFlames
  Chandelier              brass frame; the game adds the bulbs (at the arm tips)
  Sofa, Armchair          lavender velvet, facing the aisle (+X)
  Bookshelf, WritingDesk, Songbook (a fat plum-coloured book, lying flat)
  PaintingFrame           gilt frame; PaintingFace is the canvas (the game paints it)
  RugPulled               a rug dragged into folds
  Hale                    the passenger: lying on his back along +Y (head +Y), one arm
                          reaching past his head. HaleNote = the folded note in his pocket
  HaleCase, HaleCaseLid   his suitcase (lid pivots at the back hinge), TeaCup
  C3Lever, C3Lever_Handle the uncoupling lever (the handle pivots at its base)
"""
import math
import bmesh
from mathutils import Matrix, Vector
from lib import core as C
from assets import carriage as base
import luxtex

bpy = C.bpy


def mats():
    base.THEME = 'lavender'
    M = luxtex.lux_materials(base.materials())          # the finer damask velvet, tufted backs, frosted lamp glass
    M['leather'] = C.pbr('OldLeather', 'velvet', tile=0.4, tone='#2a1a10', worn='#4a3020', seed=14)
    M['paper'] = C.pbr('OldPaper', base=C.srgb('#cbbd9c'), rough=0.9)
    M['ebony'] = C.pbr('PianoEbony', 'wood', tile=0.6, seed=41, dark='#0b0706', mid='#1a110c', light='#2c1c13')
    M['ivory'] = C.pbr('KeyIvory', base=C.srgb('#e4dcc6'), rough=0.3)
    M['blackkey'] = C.pbr('KeyBlack', base=C.srgb('#0c0b0b'), rough=0.25)
    M['cloth'] = C.pbr('LuxTableDamask', 'lux_linen', v=luxtex.VERSION, tile=0.6)
    M['lace'] = C.pbr('LuxLace', base=C.srgb('#e8dfca'), rough=0.85)
    M['china'] = C.pbr('China', base=C.srgb('#e9e4da'), rough=0.15)
    M['amber'] = C.pbr('AmberGlass', base=C.srgb('#7a4210'), rough=0.08, alpha=False)
    M['bottlegreen'] = C.pbr('BottleGreen', base=C.srgb('#1f4a26'), rough=0.08)
    M['clear'] = C.pbr('ClearGlass', base=C.srgb('#b9c6c8'), rough=0.05, metal=0.3)
    M['wax'] = C.pbr('CandleWax', base=C.srgb('#e8e0c8'), rough=0.6)
    M['flame'] = C.pbr('CandleFlame', base=C.srgb('#ffcf7a'), rough=0.4, emission=(1.0, 0.65, 0.3), emission_strength=6.0)
    M['crystal'] = C.pbr('Crystal', base=C.srgb('#d8d4e6'), rough=0.03, metal=0.5)
    M['book'] = C.pbr('BookCloth', 'velvet', tile=0.2, tone='#3a2418', worn='#5a3a26', seed=16)
    M['book2'] = C.pbr('BookCloth2', 'velvet', tile=0.2, tone='#2c2a40', worn='#4a4660', seed=18)
    M['plum'] = C.pbr('PlumCloth', 'velvet', tile=0.2, tone='#4a1d3a', worn='#6a3354', seed=19)
    M['gilt'] = C.pbr('Gilt', 'brass', tile=0.3)
    M['canvas'] = C.pbr('Canvas', base=C.srgb('#6b6070'), rough=0.9)
    M['rug'] = C.pbr('PlumRug', 'velvet', tile=0.3, tone='#3b2440', worn='#6a4a70', damask=1.0, seed=24)
    M['skin'] = C.pbr('PaleSkin', base=C.srgb('#b8a492'), rough=0.6)
    M['grey'] = C.pbr('GreyHair', base=C.srgb('#9a9a98'), rough=0.8)
    M['coat'] = C.pbr('TweedCoat', 'velvet', tile=0.3, tone='#3a3632', worn='#55504a', seed=27)
    M['trousers'] = C.pbr('Trousers', 'velvet', tile=0.3, tone='#26252a', worn='#3a3940', seed=28)
    M['shirt'] = C.pbr('Shirt', base=C.srgb('#d6d0c2'), rough=0.8)
    M['shoe'] = C.pbr('ShoeLeather', base=C.srgb('#1a120c'), rough=0.35)
    M['lid'] = C.pbr('EyelidShadow', base=C.srgb('#6a5246'), rough=0.7)
    M['enamel'] = C.pbr('LavenderEnamel', base=C.srgb('#8c78ac'), rough=0.25, metal=0.1)
    M['ink'] = C.pbr('Ink', base=C.srgb('#0a0a12'), rough=0.1)
    M['feather'] = C.pbr('Feather', base=C.srgb('#e6e0d0'), rough=0.9)
    return M


def lathe(name, prof, at, mat, segs=16, smooth=60):
    """Solid of revolution about Z. prof: [(radius, z), ...] bottom to top; at: (x, y, z) of the base."""
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        ring = [bm.verts.new((at[0] + r * math.cos(2 * math.pi * i / segs), at[1] + r * math.sin(2 * math.pi * i / segs), at[2] + z))
                for i in range(segs)]
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            bm.faces.new((a[i], a[(i + 1) % segs], b[(i + 1) % segs], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    return C._finish(name, bm, mat, smooth)


def build():
    M = mats()
    rb, tube, sph = C.rbox, C.tube, C.sphere
    X = base.BENCH_X
    groups = {}

    def item(name, parts):
        for p in parts:
            p['tags'] = [name]
        groups[name] = name

    # ------------------------------------------------------------ booths (carriage 1's bench, in lavender)
    parts = base.bench_parts(M)
    booth = []
    for tag, mtx in (('A', Matrix.Translation((X, -base.BENCH_OFF, 0))),
                     ('B', Matrix.Translation((X, base.BENCH_OFF, 0)) @ Matrix.Scale(-1, 4, (0, 1, 0)))):
        for pt in parts:
            d = C.duplicate(pt, pt.name + tag, mtx)
            if pt.name.startswith('b_back'):
                d.data.materials.clear(); d.data.materials.append(M['tufted'])   # button-tufted
            booth.append(d)
    for pt in parts:
        bpy.data.objects.remove(pt)
    item('BoothPair', booth)
    item('BoothTable', [
        rb('t_top', (0.62, 0.5, 0.04), (-1.08, 0, 0.72), M['wood'], bevel=0.012, segs=2),
        rb('t_edge', (0.64, 0.52, 0.012), (-1.08, 0, 0.695), M['brass'], bevel=0.004),
        rb('t_doily', (0.3, 0.3, 0.003), (-1.1, 0, 0.742), M['linen']),
        tube('t_leg', (-0.92, 0, 0.0), (-0.92, 0, 0.7), 0.03, M['iron'], segs=10),
        rb('t_foot', (0.26, 0.26, 0.03), (-0.92, 0, 0.015), M['iron'], bevel=0.01),
        rb('t_bracket', (0.04, 0.3, 0.1), (-1.42, 0, 0.66), M['brass'], bevel=0.006)])

    # ------------------------------------------------------------ the piano (left wall, keyboard to +X)
    px0 = -1.43                      # back against the wall
    pn = [rb('p_body', (0.36, 1.5, 1.28), (px0 + 0.18, 0, 0.64), M['ebony'], bevel=0.015, segs=2),
          rb('p_top', (0.42, 1.56, 0.04), (px0 + 0.21, 0, 1.30), M['ebony'], bevel=0.012, segs=2),
          rb('p_front', (0.03, 1.38, 0.5), (px0 + 0.375, 0, 1.0), M['ebony'], bevel=0.01, segs=2),
          rb('p_panel', (0.012, 1.2, 0.34), (px0 + 0.392, 0, 1.0), M['wood'], bevel=0.006),
          rb('p_lower', (0.03, 1.38, 0.5), (px0 + 0.375, 0, 0.3), M['ebony'], bevel=0.01, segs=2),
          rb('p_keybed', (0.3, 1.5, 0.06), (px0 + 0.45, 0, 0.70), M['ebony'], bevel=0.008, segs=2),
          rb('p_slip', (0.02, 1.34, 0.05), (px0 + 0.61, 0, 0.71), M['ebony'], bevel=0.005),
          rb('p_fall', (0.08, 1.34, 0.05), (px0 + 0.40, 0, 0.80), M['ebony'], bevel=0.01, segs=2),
          rb('p_stand', (0.02, 0.6, 0.22), (px0 + 0.40, 0, 1.0), M['wood'], bevel=0.004, rot=(0, -0.25, 0)),
          rb('p_sheet', (0.004, 0.42, 0.28), (px0 + 0.425, 0, 1.02), M['paper'], rot=(0, -0.25, 0)),
          rb('p_sheet2', (0.004, 0.42, 0.28), (px0 + 0.428, -0.12, 1.02), M['paper'], rot=(0.05, -0.25, -0.08))]
    for s in (-1, 1):
        pn += [rb('p_cheek', (0.32, 0.06, 0.1), (px0 + 0.46, s * 0.72, 0.76), M['ebony'], bevel=0.015, segs=2),
               tube('p_leg', (px0 + 0.55, s * 0.7, 0.0), (px0 + 0.55, s * 0.7, 0.66), 0.03, M['ebony'], segs=10),
               tube('p_candle', (px0 + 0.40, s * 0.62, 1.12), (px0 + 0.47, s * 0.62, 1.12), 0.008, M['brass'], segs=8),
               lathe('p_cup', [(0.02, 0), (0.03, 0.02), (0.02, 0.03)], (px0 + 0.47, s * 0.62, 1.11), M['brass'], segs=10),
               tube('p_pedal', (px0 + 0.38, s * 0.05, 0.05), (px0 + 0.48, s * 0.05, 0.05), 0.012, M['brass'], segs=8)]
    # the keyboard: white keys the whole width, one octave (C5..C6) as separate keys that move
    kw = 0.0235
    n_white = 52
    k0 = -n_white * kw / 2
    kz = 0.735
    play_from = 30                          # white key index of C5
    white_names = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
    for i in range(n_white):
        if play_from <= i <= play_from + 7:
            continue
        y = k0 + (i + 0.5) * kw
        pn.append(rb('p_wk', (0.14, kw - 0.002, 0.022), (px0 + 0.53, y, kz), M['ivory'], bevel=0.002))
        if i % 7 in (0, 1, 3, 4, 5) and i < n_white - 1 and not (play_from - 1 <= i <= play_from + 7):
            pn.append(rb('p_bk', (0.085, 0.013, 0.02), (px0 + 0.505, y + kw / 2, kz + 0.018), M['blackkey'], bevel=0.002))
    item('UprightPiano', pn)
    # PianoKey_0..12 = C5 C#5 D5 D#5 E5 F5 F#5 G5 G#5 A5 A#5 B5 C6. Blender y increases to the LEFT of a player
    # facing the piano from the aisle (+X looking to -X is facing it: left hand = -Y... we keep notes running +Y)
    keys = []
    order = [(0, 'w', 0), (1, 'b', 0), (2, 'w', 1), (3, 'b', 1), (4, 'w', 2), (5, 'w', 3), (6, 'b', 3), (7, 'w', 4),
             (8, 'b', 4), (9, 'w', 5), (10, 'b', 5), (11, 'w', 6), (12, 'w', 7)]
    for n, kind, wi in order:
        y = k0 + (play_from + wi + 0.5) * kw
        if kind == 'w':
            o = rb(f'PianoKey_{n}', (0.14, kw - 0.002, 0.022), (px0 + 0.53, y, kz), M['ivory'], bevel=0.002)
        else:
            o = rb(f'PianoKey_{n}', (0.085, 0.013, 0.02), (px0 + 0.505, y + kw / 2, kz + 0.018), M['blackkey'], bevel=0.002)
        item(f'PianoKey_{n}', [o])
        keys.append((n, y if kind == 'w' else y + kw / 2))
    item('PianoStool', [rb('ps_seat', (0.34, 0.5, 0.07), (-0.62, 0, 0.5), M['velvet'], bevel=0.02, segs=3, crown=0.02, sub=1),
                        rb('ps_frame', (0.36, 0.52, 0.04), (-0.62, 0, 0.455), M['ebony'], bevel=0.01)] +
         [tube('ps_leg', (-0.62 + sx * 0.14, sy * 0.21, 0), (-0.62 + sx * 0.15, sy * 0.22, 0.44), 0.018, M['ebony'], segs=8)
          for sx in (-1, 1) for sy in (-1, 1)])
    # quill standing in its inkwell (the game tips them over)
    item('QuillInk', [lathe('qi_well', [(0.028, 0), (0.032, 0.012), (0.03, 0.035), (0.014, 0.045), (0.016, 0.055)], (0, 0, 0), M['clear']),
                      lathe('qi_ink', [(0.026, 0.002), (0.028, 0.03)], (0, 0, 0), M['ink']),
                      tube('qi_shaft', (0, 0, 0.02), (0.03, 0.02, 0.24), 0.003, M['feather'], segs=6),
                      rb('qi_vane', (0.006, 0.03, 0.15), (0.022, 0.015, 0.17), M['feather'], bevel=0.002, rot=(0.0, 0.13, 0.0))])

    # ------------------------------------------------------------ the bar (counter front on the aisle edge)
    bar = [rb('b_counter', (0.34, 1.1, 1.0), (-0.63, 0, 0.5), M['wood'], bevel=0.012, segs=2),
           rb('b_top', (0.44, 1.18, 0.045), (-0.62, 0, 1.02), M['ebony'], bevel=0.012, segs=2),
           rb('b_rail', (0.02, 1.12, 0.02), (-0.43, 0, 0.18), M['brass'], bevel=0.004),
           rb('b_panel', (0.01, 1.0, 0.7), (-0.455, 0, 0.55), M['trim'], bevel=0.004)]
    for y in (-0.36, 0, 0.36):
        bar.append(rb('b_inset', (0.012, 0.3, 0.5), (-0.452, y, 0.55), M['velvet'], bevel=0.008, segs=2, crown=0.004))
    bar += [lathe('b_glass', [(0.03, 0), (0.035, 0.09), (0.04, 0.1)], (-0.58, 0.3 + i * 0.09, 1.045), M['clear'], segs=10)
            for i in range(2)]
    item('BarCounter', bar)
    bb = [rb('bb_cab', (0.2, 1.3, 0.85), (-1.35, 0, 0.425), M['wood'], bevel=0.01, segs=2),
          rb('bb_top', (0.24, 1.34, 0.03), (-1.34, 0, 0.865), M['ebony'], bevel=0.008)]
    for i in range(11):
        y = -0.58 + i * 0.116
        mat = M['amber'] if i % 3 else M['bottlegreen']
        h = 0.26 + 0.06 * ((i * 5) % 3)
        bb.append(lathe('bb_bottle', [(0.032, 0), (0.036, 0.02), (0.036, h * 0.6), (0.014, h * 0.78), (0.011, h), (0.013, h + 0.01)],
                        (-1.34 + 0.03 * ((i * 7) % 3 - 1), y, 0.88), mat, segs=12))
    item('BarBack', bb)
    item('BarStool', [lathe('bs_seat', [(0.0, 0.0), (0.17, 0.0), (0.18, 0.04), (0.16, 0.08), (0.0, 0.085)], (0, 0, 0.66), M['velvet'], segs=20),
                      tube('bs_post', (0, 0, 0.02), (0, 0, 0.66), 0.025, M['brass'], segs=10),
                      tube('bs_ring', (0, 0, 0.25), (0, 0, 0.26), 0.13, M['brass'], segs=16),
                      lathe('bs_foot', [(0.2, 0), (0.18, 0.025), (0.04, 0.04)], (0, 0, 0), M['brass'], segs=20)])
    # music box (sits on the back cabinet top at the -Y end)
    item('MusicBox', [rb('mb_box', (0.14, 0.2, 0.08), (-1.33, -0.48, 0.92), M['wood'], bevel=0.008, segs=2),
                      rb('mb_inlay', (0.1, 0.16, 0.002), (-1.33, -0.48, 0.961), M['enamel']),
                      tube('mb_drum', (-1.33, -0.53, 0.94), (-1.33, -0.43, 0.94), 0.015, M['brass'], segs=12),
                      tube('mb_key', (-1.4, -0.48, 0.92), (-1.43, -0.48, 0.92), 0.004, M['brass'], segs=6)])
    item('MusicBoxLid', [rb('mb_lid', (0.145, 0.205, 0.02), (-1.33, -0.48, 0.97), M['wood'], bevel=0.006, segs=2),
                         rb('mb_lidinlay', (0.1, 0.15, 0.002), (-1.33, -0.48, 0.981), M['enamel'])])

    # ------------------------------------------------------------ the dining table (aisle centre, along Y)
    TW, TL, TZ, HEM = 0.8, 1.9, 0.76, 0.2
    tb = [rb('dt_top', (TW, TL, 0.035), (0, 0, TZ - 0.02), M['wood'], bevel=0.008),
          rb('dt_clothtop', (TW + 0.06, TL + 0.06, 0.006), (0, 0, TZ + 0.003), M['cloth'])]
    for s in (-1, 1):       # cloth skirts, slightly flared, open underneath
        tb.append(rb('dt_skirtx', (0.006, TL + 0.1, TZ - HEM), (s * (TW / 2 + 0.035), 0, (TZ + HEM) / 2), M['cloth'], rot=(0, s * 0.025, 0)))
        tb.append(rb('dt_skirty', (TW + 0.1, 0.006, TZ - HEM), (0, s * (TL / 2 + 0.035), (TZ + HEM) / 2), M['cloth'], rot=(-s * 0.025, 0, 0)))
        tb.append(rb('dt_hemx', (0.004, TL + 0.1, 0.05), (s * (TW / 2 + 0.035 + 0.013), 0, HEM + 0.03), M['lace'], rot=(0, s * 0.025, 0)))
        tb.append(rb('dt_hemy', (TW + 0.1, 0.004, 0.05), (0, s * (TL / 2 + 0.035 + 0.013), HEM + 0.03), M['lace'], rot=(-s * 0.025, 0, 0)))
        for sy in (-1, 1):
            tb.append(tube('dt_leg', (s * 0.3, sy * 0.8, 0), (s * 0.3, sy * 0.8, TZ - 0.04), 0.025, M['wood'], segs=8))
    for sx in (-1, 1):      # place settings
        for y in (-0.6, 0, 0.6):
            x = sx * 0.24
            tb.append(lathe('dt_plate', [(0.0, 0), (0.1, 0.0), (0.12, 0.012), (0.115, 0.016), (0.0, 0.006)], (x, y, TZ + 0.006), M['china'], segs=20))
            tb.append(lathe('dt_wine', [(0.03, 0), (0.008, 0.01), (0.006, 0.08), (0.03, 0.1), (0.035, 0.15), (0.033, 0.155)],
                            (x * 0.55, y + 0.14, TZ + 0.006), M['clear'], segs=10))
            tb.append(rb('dt_napkin', (0.08, 0.12, 0.01), (x + sx * 0.14, y, TZ + 0.011), M['linen'], bevel=0.003))
            tb.append(rb('dt_fork', (0.006, 0.17, 0.004), (x + sx * 0.14, y - 0.03, TZ + 0.02), M['brass']))
    item('DiningTable', tb)
    ch = [rb('dc_seat', (0.44, 0.42, 0.06), (0, 0, 0.47), M['velvet'], bevel=0.02, segs=3, crown=0.015, sub=1),
          rb('dc_frame', (0.44, 0.42, 0.04), (0, 0, 0.43), M['wood'], bevel=0.008),
          rb('dc_backpad', (0.03, 0.33, 0.34), (-0.205, 0, 0.79), M['tufted'], bevel=0.012, segs=2, crown=0.012)]
    for sy in (-1, 1):                                    # the back: two stiles, raked back a little, and a bottom rail
        ch.append(tube('dc_stile', (-0.2, sy * 0.19, 0.46), (-0.235, sy * 0.19, 1.02), 0.015, M['wood'], segs=10))
    ch.append(tube('dc_rail', (-0.21, -0.19, 0.6), (-0.21, 0.19, 0.6), 0.014, M['wood'], segs=8))
    arc = [(-0.235, y, 0.99 + 0.07 * math.cos(math.pi * y / 0.42)) for y in [(-0.2 + 0.4 * i / 8) for i in range(9)]]
    for a, b in zip(arc, arc[1:]):                        # the crest rail: an arch over the top
        ch.append(tube('dc_crest', a, b, 0.016, M['wood'], segs=10))
    ch.append(lathe('dc_finial', [(0.0, 0), (0.018, 0.012), (0.012, 0.03), (0.0, 0.05)], (-0.235, 0, 1.055), M['gilt'], segs=10))
    for sx in (-1, 1):
        for sy in (-1, 1):                                # turned legs
            ch.append(lathe('dc_leg', [(0.013, 0.0), (0.017, 0.03), (0.012, 0.1), (0.021, 0.19), (0.014, 0.25), (0.019, 0.34),
                                       (0.023, 0.39), (0.022, 0.42)], (sx * 0.18, sy * 0.17, 0), M['wood'], segs=12))
    item('DiningChair', ch)
    # the candle on the table: a brass chamberstick and a white candle (blender/source/candle_src.blend), scaled to the table.
    # (its own node materials don't survive glTF: the game's brass / wax / flame are used instead; the flame moves in the game)
    import os
    src = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'source', 'candle_src.blend')
    with bpy.data.libraries.load(src, link=False) as (lib, dst):
        dst.objects = [n for n in lib.objects if n in ('Vela base', 'Vela 2', 'Cube', 'Sphere')]
    got = {o.name.split('.')[0]: o for o in dst.objects if o}
    for o in got.values():
        bpy.context.scene.collection.objects.link(o)
    for o in got.values():                                              # (a game candle: one level of smoothing is plenty)
        for m in o.modifiers:
            if m.type == 'SUBSURF': m.levels = m.render_levels = 0 if o.name.startswith('Sphere') else 1
    dg = bpy.context.evaluated_depsgraph_get()
    for o in got.values():                                              # bake its modifiers (subsurf, displace, geometry nodes) into plain meshes
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear(); o.data = me; o.data.materials.clear()
    S = 0.08
    mins = min((o.matrix_world @ Vector(c)).z for o in got.values() if o.name != 'Sphere' for c in o.bound_box)
    for o in got.values():
        o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)
        o.data.transform(Matrix.Translation((0, 0, TZ + 0.006)) @ Matrix.Scale(S, 4) @ Matrix.Translation((0, 0, -mins)))
    got['Vela base'].data.materials.append(M['brass']); got['Vela 2'].data.materials.append(M['wax'])
    if 'Cube' in got: got['Cube'].data.materials.append(M['wick'] if 'wick' in M else C.pbr('CandleWick', base=C.srgb('#1a1410'), rough=0.9))
    got['Sphere'].data.materials.append(M['flame'])
    for o in got.values():
        for f in o.data.polygons: f.use_smooth = True
    cb = [got['Vela base'], got['Vela 2']] + ([got['Cube']] if 'Cube' in got else [])
    flames = [got['Sphere']]
    item('Candelabra', cb)
    item('CandleFlames', flames)

    # ------------------------------------------------------------ chandelier (game adds the bulbs at the arm tips)
    chn = [tube('chn_chain', (0, 0, 2.72), (0, 0, 2.42), 0.008, M['gilt'], segs=6),
           lathe('chn_canopy', [(0.12, 0), (0.08, 0.03), (0.0, 0.04)], (0, 0, 2.66), M['gilt'], segs=16),
           lathe('chn_hub', [(0.0, 0), (0.05, 0.03), (0.07, 0.12), (0.05, 0.2), (0.02, 0.26), (0.03, 0.3)], (0, 0, 2.12), M['gilt'], segs=16),
           lathe('chn_finial', [(0.0, 0), (0.025, 0.04), (0.0, 0.1)], (0, 0, 2.03), M['gilt'], segs=10)]
    for tier, (r, z, n) in enumerate(((0.42, 2.2, 12), (0.24, 2.34, 8))):
        for i in range(n):
            a = 2 * math.pi * (i + 0.5 * tier) / n
            x, y = r * math.cos(a), r * math.sin(a)
            mx, my = 0.55 * x, 0.55 * y
            chn.append(tube('chn_arm', (0, 0, z - 0.02), (mx, my, z - 0.07), 0.006, M['gilt'], segs=6))
            chn.append(tube('chn_arm2', (mx, my, z - 0.07), (x, y, z), 0.006, M['gilt'], segs=6))
            chn.append(lathe('chn_cup', [(0.012, 0), (0.022, 0.025)], (x, y, z), M['gilt'], segs=8))
            chn.append(sph('chn_drop', (0.8 * x, 0.8 * y, z - 0.12), 0.012, M['crystal'], scale=(1, 1, 2.2), segs=6, rings=4))
            chn.append(tube('chn_wire', (0.8 * x, 0.8 * y, z - 0.09), (0.75 * x, 0.75 * y, z - 0.06), 0.0015, M['crystal'], segs=4))
    chn.append(tube('chn_ring', (0, 0, 2.15), (0, 0, 2.165), 0.44, M['gilt'], segs=32, caps=False))
    item('Chandelier', chn)

    # ------------------------------------------------------------ sofa + armchair (against the left wall, facing +X)
    def seat(name, ln):
        p = [rb(name + '_base', (0.62, ln, 0.3), (-1.12, 0, 0.22), M['wood'], bevel=0.012, segs=2),
             rb(name + '_seat', (0.56, ln - 0.14, 0.14), (-1.08, 0, 0.44), M['velvet'], bevel=0.04, segs=3, sub=2, crown=0.03, smooth=70),
             rb(name + '_back', (0.16, ln - 0.06, 0.52), (-1.36, 0, 0.72), M['tufted'], bevel=0.05, segs=3, sub=2, crown=0.02, smooth=70, rot=(0, -0.12, 0)),
             tube(name + '_roll', (-1.4, -ln / 2 + 0.05, 0.99), (-1.4, ln / 2 - 0.05, 0.99), 0.05, M['velvet'], segs=14),
             tube(name + '_piping', (-0.8, -ln / 2 + 0.1, 0.505), (-0.8, ln / 2 - 0.1, 0.505), 0.009, M['gilt'], segs=8),    # gilt cord along the seat's front edge
             tube(name + '_piping2', (-0.8, -ln / 2 + 0.1, 0.375), (-0.8, ln / 2 - 0.1, 0.375), 0.007, M['gilt'], segs=8)]
        for s in (-1, 1):
            p.append(rb(name + '_arm', (0.6, 0.1, 0.32), (-1.12, s * (ln / 2 - 0.05), 0.55), M['velvet'], bevel=0.04, segs=3, crown=0.01))
            p.append(tube(name + '_scroll', (-0.83, s * (ln / 2 - 0.05), 0.68), (-0.83, s * (ln / 2 - 0.05), 0.69), 0.055, M['velvet'], segs=14))
            for t in (-1, 1):
                p.append(lathe(name + '_foot', [(0.025, 0), (0.03, 0.04), (0.035, 0.07)], (-1.12 + t * 0.26, s * (ln / 2 - 0.08), 0), M['brass'], segs=8))
        return p
    item('Sofa', seat('so', 1.5))
    item('Armchair', seat('ac', 0.78))

    # ------------------------------------------------------------ library
    bs = [rb('sh_case', (0.36, 1.5, 1.95), (-1.27, 0, 0.975), M['wood'], bevel=0.01, segs=2)]
    for z in (0.08, 0.5, 0.92, 1.34):
        bs.append(rb('sh_board', (0.33, 1.42, 0.025), (-1.255, 0, z), M['trim'], bevel=0.004))
        y, k = -0.68, 0
        while y < 0.66:
            k += 1
            w = 0.035 + 0.03 * ((k * 7 + int(z * 13)) % 4) / 3
            h = 0.25 + 0.1 * ((k * 3 + int(z * 31)) % 4) / 3
            lean = 0.12 if (k * 11 + int(z * 7)) % 9 == 0 else 0
            bs.append(rb('sh_book', (0.24, w, h), (-1.28, y + w / 2, z + 0.013 + h / 2), M['book' if k % 3 else 'book2'], bevel=0.003, rot=(lean, 0, 0)))
            y += w + 0.004 + (0.06 if k % 13 == 0 else 0)
    bs.append(rb('sh_crown', (0.4, 1.56, 0.05), (-1.27, 0, 1.97), M['trim'], bevel=0.01, segs=2))
    item('Bookshelf', bs)
    dk = [rb('wd_top', (0.6, 1.2, 0.04), (-1.13, 0, 0.76), M['wood'], bevel=0.01, segs=2),
          rb('wd_leather', (0.44, 0.8, 0.004), (-1.1, 0, 0.782), M['plum']),
          rb('wd_ped', (0.56, 0.4, 0.72), (-1.15, -0.38, 0.36), M['wood'], bevel=0.008, segs=2),
          rb('wd_back', (0.04, 1.1, 0.5), (-1.41, 0, 1.02), M['wood'], bevel=0.006)]
    for z in (0.15, 0.39, 0.62):
        dk.append(rb('wd_drawer', (0.012, 0.34, 0.2), (-0.865, -0.38, z), M['trim'], bevel=0.005))
        dk.append(sph('wd_knob', (-0.855, -0.38, z), 0.012, M['brass'], segs=8, rings=5))
    for s in (-1, 1):
        dk.append(tube('wd_leg', (-0.9, 0.55, 0), (-0.9, 0.55, 0.74), 0.022, M['wood'], segs=8)) if s > 0 else None
    dk = [d for d in dk if d is not None]
    dk += [tube('wd_lampbase', (-1.25, 0.4, 0.78), (-1.25, 0.4, 0.8), 0.06, M['brass'], segs=14),
           tube('wd_lampstem', (-1.25, 0.4, 0.8), (-1.25, 0.4, 1.12), 0.008, M['brass'], segs=8),
           lathe('wd_shade', [(0.14, 0), (0.12, 0.04), (0.07, 0.14), (0.065, 0.15)], (-1.25, 0.4, 1.02), M['velvet'], segs=16)]
    item('WritingDesk', dk)
    item('Songbook', [rb('sb_cover', (0.24, 0.32, 0.05), (0, 0, 0.025), M['plum'], bevel=0.006, segs=2),
                      rb('sb_pages', (0.225, 0.31, 0.04), (0.008, 0, 0.025), M['paper']),
                      rb('sb_title', (0.12, 0.16, 0.002), (0, 0, 0.051), M['gilt'])])

    # ------------------------------------------------------------ paintings (face -Y, back at the origin)
    pf = []
    W2, H2, F = 0.62, 0.48, 0.06
    for s in (-1, 1):
        pf.append(rb('pf_side', (F, 0.04, H2 + 2 * F), (s * (W2 / 2 + F / 2), -0.02, 0), M['gilt'], bevel=0.012, segs=2))
        pf.append(rb('pf_topb', (W2, 0.04, F), (0, -0.02, s * (H2 / 2 + F / 2)), M['gilt'], bevel=0.012, segs=2))
        for t in (-1, 1):
            pf.append(sph('pf_rosette', (s * (W2 / 2 + F / 2), -0.045, t * (H2 / 2 + F / 2)), 0.022, M['gilt'], segs=10, rings=6))
    item('PaintingFrame', pf)
    item('PaintingFace', [rb('PaintingFace', (W2, 0.004, H2), (0, -0.012, 0), M['canvas'])])

    # ------------------------------------------------------------ the rug, dragged into folds
    bm = bmesh.new()
    nx, ny, RW, RL = 24, 40, 1.0, 1.8
    vs = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x = (i / nx - 0.5) * RW
            y = (j / ny - 0.5) * RL
            t = j / ny
            fold = 0.07 * math.exp(-((t - 0.72) / 0.06) ** 2) * (1 - 0.6 * abs(i / nx - 0.4)) + 0.04 * math.exp(-((t - 0.82) / 0.04) ** 2)
            pull = 0.12 * math.exp(-((t - 0.7) / 0.2) ** 2) * (i / nx)
            row.append(bm.verts.new((x + 0.08 * fold, y - pull * 0.3, 0.006 + fold)))
        vs.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
            f.smooth = True
    item('RugPulled', [C._finish('RugPulled', bm, M['rug'], 60)])

    # ------------------------------------------------------------ Hale: on his back, head +Y, right arm reaching past his head
    hz = 0.12                                # body centre height (same face-up or face-down)
    h = []
    # coat: a rounded chest and belly, shoulders, a collar; the coat skirt spread under his hips
    h.append(sph('h_chest', (0, 0.26, hz), 0.21, M['coat'], scale=(1.0, 1.0, 0.52), segs=24, rings=14))
    h.append(sph('h_belly', (0, 0.0, hz - 0.01), 0.19, M['coat'], scale=(0.95, 1.05, 0.55), segs=24, rings=14))
    for s_ in (-1, 1):
        h.append(sph('h_shoulder', (s_ * 0.17, 0.36, hz), 0.075, M['coat'], scale=(1.0, 1.0, 0.85), segs=14, rings=8))
    h.append(rb('h_coattail', (0.4, 0.34, 0.06), (0, -0.22, hz - 0.06), M['coat'], bevel=0.025, segs=2))
    h.append(rb('h_lapelL', (0.07, 0.24, 0.01), (-0.05, 0.3, hz + 0.106), M['coat'], bevel=0.004, rot=(0, 0.25, 0.18)))
    h.append(rb('h_lapelR', (0.07, 0.24, 0.01), (0.05, 0.3, hz + 0.106), M['coat'], bevel=0.004, rot=(0, -0.25, -0.18)))
    h.append(rb('h_shirt', (0.06, 0.2, 0.01), (0, 0.33, hz + 0.104), M['shirt'], bevel=0.003))
    h.append(rb('h_tie', (0.026, 0.17, 0.008), (0, 0.32, hz + 0.111), M['plum'], bevel=0.003))
    h.append(rb('h_collar', (0.14, 0.04, 0.03), (0, 0.44, hz + 0.05), M['shirt'], bevel=0.01))
    h.append(rb('h_pocket', (0.1, 0.01, 0.004), (0.1, 0.36, hz + 0.106), M['trousers']))
    for b_ in range(3):
        h.append(sph('h_button', (0.03, 0.15 - b_ * 0.1, hz + 0.1), 0.008, M['brass'], segs=6, rings=4))
    h.append(tube('h_neck', (0, 0.44, hz), (0, 0.53, hz), 0.048, M['skin'], segs=12))
    # head: an old man's face, eyes closed
    h.append(sph('h_head', (0, 0.64, hz), 0.1, M['skin'], scale=(0.82, 1.08, 0.95), segs=24, rings=16))
    h.append(sph('h_jaw', (0, 0.58, hz + 0.02), 0.07, M['skin'], scale=(0.95, 0.9, 0.9), segs=16, rings=10))
    h.append(sph('h_nose', (0, 0.625, hz + 0.093), 0.016, M['skin'], scale=(0.75, 1.5, 1.0), segs=10, rings=6))
    for s_ in (-1, 1):
        h.append(sph('h_lid', (s_ * 0.033, 0.66, hz + 0.08), 0.017, M['skin'], scale=(1.3, 0.8, 0.55), segs=10, rings=6))
        h.append(rb('h_lash', (0.028, 0.003, 0.002), (s_ * 0.033, 0.655, hz + 0.089), M['lid'], rot=(0.2, 0, 0)))
        h.append(sph('h_ear', (s_ * 0.083, 0.635, hz), 0.022, M['skin'], scale=(0.35, 1.0, 1.25), segs=8, rings=6))
        h.append(rb('h_brow', (0.036, 0.008, 0.007), (s_ * 0.035, 0.682, hz + 0.082), M['grey'], bevel=0.002, rot=(0.35, 0, s_ * -0.1)))
        h.append(sph('h_cheek', (s_ * 0.045, 0.61, hz + 0.055), 0.03, M['skin'], scale=(1, 1, 0.7), segs=10, rings=6))
    h.append(rb('h_mouth', (0.034, 0.003, 0.002), (0, 0.578, hz + 0.084), M['lid'], rot=(0.5, 0, 0)))
    h.append(rb('h_moustache', (0.05, 0.012, 0.01), (0, 0.592, hz + 0.088), M['grey'], bevel=0.004, rot=(0.4, 0, 0)))
    # grey hair: thinning on top, fuller at the back and sides, lying flat
    h.append(sph('h_hair', (0, 0.675, hz - 0.026), 0.103, M['grey'], scale=(0.86, 1.06, 0.94), segs=22, rings=12))
    for s_ in (-1, 1):
        h.append(sph('h_sidehair', (s_ * 0.07, 0.655, hz - 0.01), 0.045, M['grey'], scale=(0.5, 1.2, 1.2), segs=10, rings=6))
    # arms: left along his side, right reaching past his head (towards the door he was running for)
    h.append(tube('h_armL', (-0.22, 0.38, hz), (-0.25, 0.08, hz - 0.01), 0.05, M['coat'], segs=10))
    h.append(tube('h_armL2', (-0.25, 0.08, hz - 0.01), (-0.24, -0.16, hz - 0.02), 0.045, M['coat'], segs=10))
    h.append(sph('h_handL', (-0.23, -0.23, hz - 0.03), 0.04, M['skin'], scale=(0.7, 1.2, 0.45), segs=10, rings=6))
    h.append(tube('h_armR', (0.2, 0.42, hz), (0.22, 0.7, hz + 0.0), 0.05, M['coat'], segs=10))
    h.append(tube('h_armR2', (0.22, 0.7, hz + 0.0), (0.2, 0.96, hz - 0.01), 0.045, M['coat'], segs=10))
    h.append(sph('h_handR', (0.19, 1.04, hz - 0.02), 0.042, M['skin'], scale=(0.75, 1.25, 0.45), segs=10, rings=6))
    for f in range(4):
        h.append(tube('h_finger', (0.17 + f * 0.013, 1.07, hz - 0.02), (0.165 + f * 0.016, 1.12, hz - 0.03), 0.008, M['skin'], segs=5))
    for s in (-1, 1):
        h.append(tube('h_leg', (s * 0.1, -0.15, hz), (s * 0.12, -0.6, hz - 0.01), 0.075, M['trousers'], segs=12))
        h.append(tube('h_shin', (s * 0.12, -0.6, hz - 0.01), (s * 0.14 + 0.03 * s, -1.02, hz - 0.03), 0.06, M['trousers'], segs=12))
        h.append(rb('h_shoe', (0.1, 0.22, 0.09), (s * 0.17 + 0.02 * s, -1.13, hz - 0.03), M['shoe'], bevel=0.035, segs=2, rot=(0, 0, s * 0.1)))
    item('Hale', h)
    item('HaleNote', [rb('HaleNote', (0.06, 0.008, 0.1), (0.1, 0.36, hz + 0.135), M['paper'], rot=(0.15, 0.12, 0))])

    # ------------------------------------------------------------ his suitcase (on the luggage rack, like carriage 2's)
    item('HaleCase', [rb('hc_body', (0.3, 0.5, 0.11), (-1.2, 0, 1.955), M['leather'], bevel=0.02, segs=2),
                      rb('hc_band', (0.31, 0.04, 0.115), (-1.2, -0.12, 1.955), M['brass']),
                      rb('hc_band2', (0.31, 0.04, 0.115), (-1.2, 0.12, 1.955), M['brass']),
                      rb('hc_label', (0.002, 0.09, 0.05), (-1.049, 0.0, 1.95), M['paper'])])
    item('HaleCaseLid', [rb('hc_lid', (0.3, 0.5, 0.06), (-1.2, 0, 2.04), M['leather'], bevel=0.02, segs=2),
                         tube('hc_handle', (-1.05, -0.06, 2.05), (-1.05, 0.06, 2.05), 0.01, M['brass'], segs=8),
                         rb('hc_latch', (0.012, 0.03, 0.03), (-1.05, -0.17, 2.02), M['brass']),
                         rb('hc_latch2', (0.012, 0.03, 0.03), (-1.05, 0.17, 2.02), M['brass'])])
    item('TeaCup', [lathe('tc_saucer', [(0.0, 0), (0.06, 0), (0.07, 0.008), (0.0, 0.004)], (0, 0, 0), M['china'], segs=16),
                    lathe('tc_cup', [(0.025, 0.004), (0.035, 0.02), (0.042, 0.055), (0.04, 0.06)], (0, 0, 0), M['china'], segs=16),
                    lathe('tc_tea', [(0.036, 0.04), (0.037, 0.041)], (0, 0, 0), M['ink'], segs=12)])

    # ------------------------------------------------------------ the uncoupling lever (faces -Y, back at origin)
    lv = [rb('lv_plate', (0.26, 0.03, 0.46), (0, -0.015, 0), M['brass'], bevel=0.008, segs=2),
          rb('lv_enamel', (0.2, 0.006, 0.36), (0, -0.032, 0.02), M['enamel'], bevel=0.004),
          rb('lv_slot', (0.03, 0.01, 0.26), (0, -0.037, 0.0), M['iron']),
          tube('lv_boss', (0, -0.03, -0.12), (0, -0.08, -0.12), 0.035, M['brass'], segs=14),
          tube('lv_gauge', (0, -0.03, 0.17), (0, -0.05, 0.17), 0.04, M['brass'], segs=16),
          tube('lv_dial', (0, -0.05, 0.17), (0, -0.052, 0.17), 0.033, M['paper'], segs=16)]
    for x, z in ((-0.1, 0.2), (0.1, 0.2), (-0.1, -0.2), (0.1, -0.2)):
        lv.append(sph('lv_rivet', (x, -0.032, z), 0.008, M['brass'], segs=6, rings=4))
    item('C3Lever', lv)
    item('C3Lever_Handle', [tube('lv_arm', (0, -0.08, -0.12), (0, -0.1, 0.12), 0.012, M['brass'], segs=10),
                            sph('lv_knob', (0, -0.1, 0.15), 0.035, M['ivory'], scale=(1, 1, 1.3), segs=14, rings=8)])
    return dict(groups=groups, meta={'kit': 'carriage3', 'pianoKeyY': [round(k[1], 4) for k in sorted(keys)]})


def post():
    objs = bpy.data.objects
    px0 = -1.43
    for i in range(13):                       # keys pivot at their back ends
        o = objs[f'PianoKey_{i}']
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        C.set_origin(o, (px0 + 0.44, sum(v.y for v in bb) / 8, 0.735))
    C.set_origin(objs['MusicBoxLid'], (-1.4, -0.48, 0.96))
    C.set_origin(objs['HaleCaseLid'], (-1.35, 0, 2.01))
    C.set_origin(objs['C3Lever_Handle'], (0, -0.08, -0.12))
    C.set_origin(objs['Hale'], (0, 0, 0.12))
    C.set_origin(objs['HaleNote'], (0, 0, 0.12))
    st = objs.get('C3_furniture_Static')
    if st and len(st.data.polygons) == 0:
        bpy.data.objects.remove(st)


def preview():
    lights = [((0.3, 0.6, 2.3), (1.0, 0.75, 0.5), 120, 0.3), ((1.2, -1.5, 1.6), (0.8, 0.8, 1.0), 60, 0.5)]
    return dict(cam_loc=(1.3, -2.2, 1.5), cam_target=(-0.6, 0, 0.7), lights=lights, lens=24, samples=24)
