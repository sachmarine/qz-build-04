"""
ASSET: override_panel  ->  assets/models/override_panel.glb

The driver's emergency route override: a wall-mounted iron cabinet with a brass
frame, a pressure gauge, two indicator lamps, a stencilled brass plate and a
heavy red lever. Its back sits on the wall at the origin; it faces Blender -Y
(Three.js +Z). The game rotates it to match a SPAWN_PANEL marker.

Separate meshes the game animates:
  Lever        origin at the pivot, rotate about its local X
  Indicator_0  red lamp (off until the route is restored)
  Indicator_1  green lamp
  GaugeNeedle  origin at the dial centre, rotate about local Z(front axis)
"""
import math
from mathutils import Matrix, Vector
from lib import core as C

W, H, D = 0.44, 0.58, 0.13


def build():
    iron = C.pbr('PanelIron', 'iron', tile=0.5, seed=61)
    brass = C.pbr('AgedBrass', 'brass', tile=0.3)
    red = C.pbr('LeverRed', base=C.srgb('#7a1016'), rough=0.38, metal=0.3)
    ivory = C.pbr('DialFace', base=C.srgb('#b9ab8a'), rough=0.6, emission=(1.0, 0.75, 0.45), emission_strength=0.25)
    black = C.pbr('Bakelite', base=C.srgb('#0d0b0a'), rough=0.3)
    lamp_r = C.pbr('IndicatorRed', base=C.srgb('#40080a'), rough=0.2, emission=(1.0, 0.08, 0.05), emission_strength=0.0)
    lamp_g = C.pbr('IndicatorGreen', base=C.srgb('#0a2a12'), rough=0.2, emission=(0.2, 1.0, 0.35), emission_strength=0.0)

    front = -D  # front face y
    face = C.place(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))  # shape XY -> world XZ, extrude -Y

    def at_y(y):
        return Matrix.Translation((0, y, 0)) @ face

    C.rbox('cab', (W, D, H), (0, -D / 2, 0), iron, bevel=0.012, segs=3)
    C.shape('frame', C.rounded_rect(W + 0.03, H + 0.03, 0.03, 4), [C.rounded_rect(W - 0.05, H - 0.05, 0.02, 4)],
            depth=0.02, bevel=0.006, mat=brass, matrix=at_y(front - 0.002))
    C.rbox('faceplate', (W - 0.07, 0.01, H - 0.07), (0, front + 0.004, 0), iron, bevel=0.004)
    # rivets
    for sx in (-1, 1):
        for sz in (-1, 1):
            C.sphere('rivet', (sx * (W / 2 - 0.012), front - 0.008, sz * (H / 2 - 0.012)), 0.008, brass, segs=8, rings=4)
    # gauge
    gz = 0.13
    C.tube('bezel', (-0.075, front, gz), (-0.075, front - 0.03, gz), 0.075, brass, segs=28)
    C.tube('dial', (-0.075, front - 0.029, gz), (-0.075, front - 0.032, gz), 0.064, ivory, segs=28)
    for i in range(11):
        a = math.radians(225 - i * 27)
        x, z = -0.075 + 0.055 * math.cos(a), gz + 0.055 * math.sin(a)
        C.rbox('tick', (0.004, 0.003, 0.012), (x, front - 0.0335, z), black, rot=(0, -(a - math.pi / 2), 0))
    C.rbox('GaugeNeedle', (0.004, 0.003, 0.05), (-0.075, front - 0.036, gz + 0.022), red, tags=('needle',))
    C.sphere('hub', (-0.075, front - 0.037, gz), 0.007, brass, segs=10, rings=5)
    C.tube('gaugeglass', (-0.075, front - 0.031, gz), (-0.075, front - 0.037, gz), 0.066,
           C.pbr('PanelGlass', 'glass', tile=0.2, alpha=True), segs=28, tags=('glass',))
    # indicator lamps
    for i, (mat, x) in enumerate(((lamp_r, 0.07), (lamp_g, 0.14))):
        C.tube('lampring', (x, front, gz + 0.03), (x, front - 0.02, gz + 0.03), 0.026, brass, segs=18)
        s = C.sphere(f'Indicator_{i}', (x, front - 0.018, gz + 0.03), 0.02, mat, scale=(1, 0.7, 1), segs=14, rings=8,
                     tags=(f'ind{i}',))
    C.rbox('plate', (0.26, 0.006, 0.05), (0, front - 0.002, 0.0), brass, bevel=0.003)
    for i in range(6):   # embossed "letters" on the plate
        C.rbox('glyph', (0.022, 0.004, 0.022), (-0.09 + i * 0.036, front - 0.006, 0.0), black, bevel=0.002)
    # lever: pivot block + arm + red grip
    pz = -0.2
    C.rbox('pivotblock', (0.11, 0.05, 0.08), (0, front - 0.02, pz), iron, bevel=0.008, segs=2)
    C.tube('axle', (-0.07, front - 0.045, pz), (0.07, front - 0.045, pz), 0.012, brass, segs=12)
    C.tube('Lever_arm', (0, front - 0.06, pz), (0, front - 0.06, pz + 0.12), 0.014, iron, tags=('lever',))
    C.tube('Lever_grip', (-0.05, front - 0.06, pz + 0.13), (0.05, front - 0.06, pz + 0.13), 0.022, red, segs=16, tags=('lever',))
    C.sphere('Lever_cap', (0, front - 0.06, pz + 0.12), 0.02, red, segs=12, rings=6, tags=('lever',))
    # conduit to the ceiling
    C.tube('conduit', (0.16, -0.03, H / 2), (0.16, -0.03, H / 2 + 0.85), 0.018, iron, segs=10)
    C.tube('conduit2', (-0.17, -0.025, H / 2), (-0.17, -0.025, H / 2 + 0.85), 0.012, brass, segs=10)
    C.marker('LEVER_PIVOT', (0, front - 0.06, pz))
    return dict(groups={'lever': 'Lever', 'glass': 'PanelGlass', 'ind0': 'Indicator_0', 'ind1': 'Indicator_1',
                        'needle': 'GaugeNeedle'},
                meta={'leverPivot': [0, pz, D + 0.06]})


def post():
    """Move animated parts' origins to their pivots so the game can simply rotate them."""
    objs = C.bpy.data.objects
    C.set_origin(objs['Lever'], (0, -D - 0.06, -0.2))
    C.set_origin(objs['GaugeNeedle'], (-0.075, -D - 0.036, 0.13))


def preview():
    lights = [((0.3, -0.9, 0.4), (1.0, 0.7, 0.45), 30, 0.2), ((-0.5, -0.6, -0.2), (0.5, 0.6, 0.8), 6, 0.3)]
    return dict(cam_loc=(0.42, -1.5, 0.22), cam_target=(0, 0, 0), lights=lights, lens=50, samples=48)
