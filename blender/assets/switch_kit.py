"""
ASSET: switch_kit  ->  assets/models/switch_kit.glb

Everything the track-switch cutscene shows from OUTSIDE the train: the subway car,
its cab and tail ends, the gangway between cars, the track (rail, sleeper, switch rail),
the points machine, a ground signal, a caged wall lamp, a cable run, and two surface
tiles (ballast, tunnel concrete) the game uses as materials for its tunnel.

Axes (Blender): X across the track, Y along it, Z up. "Forward" (the way the train
runs) is Blender -Y, which is Three.js +Z. Every object's origin sits on its base.

  TrainCar     one 14.2 m car body: shell, windows, doors, roof gear, underframe, bogies
  CabEnd       the leading cab face, fitted to the car's -Y end (headlights, cab windows)
  TailEnd      the trailing end, fitted to the car's +Y end (red tail lamps)
  Gangway      the rubber bellows between two cars (origin at its centre)
  Rail         1 m of rail (origin at the foot)          Sleeper   concrete sleeper + fastenings
  SwitchBlade  6 m switch rail, origin at its heel, tip toward -Y
  PointMachine the motor that throws the points        GroundSignal  dwarf signal; lenses separate:
  SigLensRed / SigLensGreen   (the game swaps their glow)
  WallLamp     caged bulkhead lamp (glass separate: LampGlass)   CableRun   6 m of wall cables
  BallastTile / ConcreteTile  small planes that carry the tunnel's materials
"""
import math
from lib import core as C

L = 14.2                      # car length
HALF = L / 2
GAUGE = 0.7175                # half the rail gauge (to the rail centre)


def mats():
    M = {}
    M['paint'] = C.pbr('CarPaint', 'car_paint', tile=1.6, tone='#4e1814', seed=171)
    M['roof'] = C.pbr('CarRoof', 'iron', tile=1.2, seed=63)
    M['under'] = C.pbr('Underframe', 'iron', tile=0.8, seed=64)
    M['steel'] = C.pbr('RailSteel', 'iron', tile=0.5, seed=65)
    M['bright'] = C.pbr('RailHead', base=C.srgb('#9a9ca0'), rough=0.22, metal=1.0)
    M['rubber'] = C.pbr('Rubber', base=C.srgb('#0e0d0c'), rough=0.75)
    M['cream'] = C.pbr('LiveryCream', base=C.srgb('#b49d74'), rough=0.45, metal=0.1)
    M['chrome'] = C.pbr('Chrome', base=C.srgb('#c9ccd0'), rough=0.15, metal=1.0)
    M['lit'] = C.pbr('CarWindowLit', base=C.srgb('#2a1d12'), rough=0.08, emission=(1.0, 0.76, 0.46), emission_strength=3.0)
    M['unlit'] = C.pbr('CarWindowDark', base=C.srgb('#07080a'), rough=0.05, metal=0.2)
    M['cab'] = C.pbr('CabWindow', base=C.srgb('#100c08'), rough=0.06, emission=(0.9, 0.6, 0.3), emission_strength=0.6)
    M['head'] = C.pbr('HeadlightLens', base=C.srgb('#fff6dc'), rough=0.05, emission=(1.0, 0.95, 0.82), emission_strength=12.0)
    M['tail'] = C.pbr('TailLens', base=C.srgb('#3a0503'), rough=0.1, emission=(1.0, 0.03, 0.01), emission_strength=1.6)
    M['blind'] = C.pbr('DestBlind', base=C.srgb('#20150a'), rough=0.3, emission=(1.0, 0.62, 0.2), emission_strength=1.6)
    M['amber'] = C.pbr('DoorLamp', base=C.srgb('#3a2306'), rough=0.2, emission=(1.0, 0.6, 0.15), emission_strength=2.5)
    M['sleeper'] = C.pbr('SleeperConcrete', 'concrete', tile=1.0, seed=161, tone='#77736b')
    M['yellow'] = C.pbr('HazardYellow', base=C.srgb('#b08a1c'), rough=0.6)
    M['grey'] = C.pbr('MachineGrey', base=C.srgb('#4a4d48'), rough=0.55, metal=0.4)
    M['sigbody'] = C.pbr('SignalBlack', base=C.srgb('#141414'), rough=0.45, metal=0.3)
    M['red'] = C.pbr('SigLensRedMat', base=C.srgb('#ff2a1a'), rough=0.1, emission=(1.0, 0.12, 0.06), emission_strength=6.0)
    M['green'] = C.pbr('SigLensGreenMat', base=C.srgb('#0b2a12'), rough=0.1, emission=(0.2, 1.0, 0.4), emission_strength=0.0)
    M['lamp'] = C.pbr('LampGlass', base=C.srgb('#ffcc88'), rough=0.2, emission=(1.0, 0.68, 0.32), emission_strength=6.0)
    M['cable'] = C.pbr('CableSheath', base=C.srgb('#151413'), rough=0.6)
    M['ballast'] = C.pbr('Ballast', 'ballast', tile=1.0, seed=151)
    M['concrete'] = C.pbr('TunnelConcrete', 'concrete', tile=2.0, seed=162)
    return M


def build():
    M = mats()
    rb, tube = C.rbox, C.tube
    groups = {}

    def item(name, parts):
        for p in parts:
            p['tags'] = [name]
        groups[name] = name

    # ------------------------------------------------------------------ the car
    car = []
    # body shell: a subway profile with tumblehome and a curved roof, swept along the car
    half = [(1.38, 0.78), (1.45, 1.05), (1.46, 1.9), (1.44, 2.7), (1.36, 3.02), (1.2, 3.22), (0.85, 3.38), (0.4, 3.45), (0.0, 3.47)]
    prof = half + [(-x, z) for x, z in reversed(half[:-1])]
    car.append(C.sweep('car_shell', prof, -HALF, HALF, M['paint'], closed=True, smooth=35))
    roof_half = [(1.36, 3.02), (1.2, 3.22), (0.85, 3.38), (0.4, 3.45), (0.0, 3.47)]
    roof = [(x * 1.004, z + 0.004) for x, z in roof_half] + [(-x * 1.004, z + 0.004) for x, z in reversed(roof_half[:-1])]
    car.append(C.sweep('car_roofskin', roof, -HALF + 0.05, HALF - 0.05, M['roof'], smooth=35))
    for s in (-1, 1):
        car.append(rb('stripe', (0.012, L - 0.1, 0.06), (s * 1.462, 0, 1.36), M['cream']))
        car.append(rb('skirt', (0.04, L - 0.4, 0.16), (s * 1.39, 0, 0.82), M['under'], bevel=0.01))
        car.append(tube('gutter', (s * 1.37, -HALF + 0.1, 3.0), (s * 1.37, HALF - 0.1, 3.0), 0.025, M['roof'], segs=8))
        # three sets of double doors, windows between them
        for dy in (-4.75, 0.0, 4.75):
            for leaf in (-1, 1):
                y = dy + leaf * 0.33
                car.append(rb('door', (0.026, 0.64, 1.95), (s * 1.468, y, 1.78), M['paint'], bevel=0.008))
                car.append(rb('doorglass', (0.01, 0.44, 0.78), (s * 1.483, y, 2.18), M['lit'], bevel=0.02))
                car.append(rb('doorgasket', (0.008, 0.5, 0.84), (s * 1.478, y, 2.18), M['rubber'], bevel=0.03))
            car.append(rb('doorseam', (0.01, 0.02, 1.95), (s * 1.482, dy, 1.78), M['rubber']))
            car.append(C.sphere('doorlamp', (s * 1.46, dy, 2.92), 0.035, M['amber'], segs=10, rings=6))
            for e in (-1, 1):
                car.append(tube('grab', (s * 1.5, dy + e * 0.74, 1.3), (s * 1.5, dy + e * 0.74, 2.2), 0.016, M['chrome'], segs=8))
        for wy, ww, lit in ((-6.35, 0.95, True), (-2.37, 2.6, True), (2.37, 2.6, s > 0), (6.35, 0.95, True)):
            mat = M['lit'] if lit else M['unlit']
            car.append(rb('window', (0.01, ww, 0.92), (s * 1.474, wy, 2.12), mat, bevel=0.04))
            car.append(rb('wingasket', (0.008, ww + 0.08, 1.0), (s * 1.466, wy, 2.12), M['rubber'], bevel=0.06))
            if ww > 2:
                car.append(rb('mullion', (0.02, 0.05, 0.92), (s * 1.478, wy, 2.12), M['rubber']))
                car.append(rb('toplight', (0.012, ww - 0.1, 0.03), (s * 1.48, wy, 2.4), M['rubber']))
    # roof gear: two air-con pods with grilles and fans, vent strip along the middle
    for py in (-3.6, 3.6):
        car.append(rb('ac', (1.5, 2.1, 0.3), (0, py, 3.58), M['roof'], bevel=0.05, segs=2))
        for k in range(7):
            car.append(rb('grille', (1.36, 0.03, 0.05), (0, py - 0.9 + k * 0.3, 3.74), M['under']))
        for fx in (-0.4, 0.4):
            car.append(tube('fan', (fx, py, 3.72), (fx, py, 3.76), 0.24, M['under'], segs=20))
    for vy in range(-6, 7, 2):
        if abs(vy) in (2, 4):
            continue
        car.append(rb('vent', (0.36, 0.5, 0.08), (0, vy, 3.5), M['roof'], bevel=0.02))
    # underframe: equipment cases, air tanks, conduit
    for x, y, w, ln, h in ((0.75, -2.4, 0.6, 1.8, 0.42), (-0.7, -2.0, 0.7, 1.2, 0.38), (0.65, 1.2, 0.7, 2.2, 0.45), (-0.8, 2.3, 0.5, 1.4, 0.36), (0.0, -0.3, 0.6, 1.0, 0.3)):
        car.append(rb('case', (w, ln, h), (x, y, 0.75 - h / 2), M['under'], bevel=0.02))
    for x in (-0.25, 0.25):
        car.append(tube('tank', (x, -3.4, 0.5), (x, -1.6, 0.5), 0.17, M['under'], segs=14))
    car.append(tube('conduit', (-1.1, -6.5, 0.62), (-1.1, 6.5, 0.62), 0.04, M['cable'], segs=8))
    # bogies: frames, wheels with flanges, axle boxes, coil springs, brake blocks, current-collector shoes
    for by in (-5.0, 5.0):
        car.append(rb('bolster', (2.3, 0.5, 0.2), (0, by, 0.78), M['under'], bevel=0.02))
        for s in (-1, 1):
            car.append(rb('sideframe', (0.14, 2.9, 0.3), (s * 1.06, by, 0.55), M['under'], bevel=0.03, segs=2))
            car.append(rb('shoebeam', (0.08, 0.5, 0.08), (s * 1.42, by + 1.1, 0.3), M['under']))
            car.append(rb('shoe', (0.18, 0.26, 0.03), (s * 1.52, by + 1.1, 0.2), M['steel']))
            for ay in (-1.1, 1.1):
                y = by + ay
                car.append(tube('wheel', (s * (GAUGE - 0.065), y, 0.42), (s * (GAUGE + 0.065), y, 0.42), 0.42, M['under'], segs=24))
                car.append(tube('flange', (s * (GAUGE - 0.085), y, 0.42), (s * (GAUGE - 0.06), y, 0.42), 0.45, M['steel'], segs=24))
                car.append(tube('hub', (s * (GAUGE + 0.06), y, 0.42), (s * (GAUGE + 0.1), y, 0.42), 0.13, M['steel'], segs=12))
                car.append(rb('axlebox', (0.2, 0.3, 0.26), (s * 1.06, y, 0.42), M['under'], bevel=0.03))
                for k in range(3):
                    car.append(tube('coil', (s * 1.06, y - 0.06, 0.58 + k * 0.05), (s * 1.06, y + 0.06, 0.6 + k * 0.05), 0.075, M['steel'], segs=10))
                car.append(rb('brake', (0.1, 0.16, 0.3), (s * GAUGE, y + (0.48 if ay > 0 else -0.48), 0.42), M['under']))
            car.append(tube('axle', (-GAUGE, by - 1.1, 0.42), (GAUGE, by - 1.1, 0.42), 0.07, M['steel'], segs=10))
            car.append(tube('axle', (-GAUGE, by + 1.1, 0.42), (GAUGE, by + 1.1, 0.42), 0.07, M['steel'], segs=10))
    # end walls: corner posts, a coupler at each end
    for e in (-1, 1):
        y = e * HALF
        car.append(rb('endpost', (2.9, 0.04, 2.5), (0, y, 2.02), M['paint'], bevel=0.02))
        car.append(rb('anticlimb', (1.6, 0.1, 0.18), (0, y + e * 0.05, 0.9), M['under'], bevel=0.02))
        car.append(tube('coupler', (0, y, 0.75), (0, y + e * 0.4, 0.75), 0.07, M['steel'], segs=10))
        car.append(rb('couplerhead', (0.3, 0.12, 0.22), (0, y + e * 0.43, 0.75), M['steel'], bevel=0.02))
    item('TrainCar', car)

    # ------------------------------------------------------------------ the cab face (front = -Y)
    y0 = -HALF
    cab = [rb('mask', (2.94, 0.36, 1.25), (0, y0 - 0.15, 1.42), M['paint'], bevel=0.08, segs=3),
           rb('mask_top', (2.9, 0.3, 1.2), (0, y0 - 0.08, 2.65), M['paint'], bevel=0.12, segs=3, rot=(0.12, 0, 0)),
           rb('cabstripe', (2.96, 0.02, 0.07), (0, y0 - 0.34, 1.36), M['cream'])]
    for x in (-0.82, 0.82):
        cab += [rb('cabwin', (0.95, 0.02, 0.72), (x, y0 - 0.2, 2.6), M['cab'], bevel=0.05, rot=(0.12, 0, 0)),
                rb('cabgasket', (1.03, 0.015, 0.8), (x, y0 - 0.19, 2.6), M['rubber'], bevel=0.07, rot=(0.12, 0, 0)),
                tube('bezel', (x, y0 - 0.33, 1.0), (x, y0 - 0.42, 1.0), 0.15, M['chrome'], segs=20),
                tube('headlamp', (x, y0 - 0.42, 1.0), (x, y0 - 0.43, 1.0), 0.12, M['head'], segs=20),
                tube('marker', (x * 1.32, y0 - 0.33, 1.0), (x * 1.32, y0 - 0.38, 1.0), 0.05, M['tail'], segs=12),
                rb('wiper', (0.5, 0.01, 0.025), (x, y0 - 0.23, 2.3), M['rubber'], rot=(0, 0.5 if x < 0 else -0.5, 0))]
    cab += [rb('blind', (1.1, 0.02, 0.2), (0, y0 - 0.12, 3.18), M['blind'], bevel=0.02),
            rb('blindframe', (1.2, 0.015, 0.28), (0, y0 - 0.11, 3.18), M['rubber'], bevel=0.03),
            rb('cabdoor', (0.06, 0.02, 1.7), (0, y0 - 0.34, 1.9), M['rubber']),
            rb('plough', (2.6, 0.3, 0.12), (0, y0 - 0.35, 0.55), M['under'], bevel=0.03)]
    for x in (-1.3, 1.3):
        cab.append(tube('cabgrab', (x, y0 - 0.36, 1.2), (x, y0 - 0.36, 2.1), 0.016, M['chrome'], segs=8))
    item('CabEnd', cab)

    # ------------------------------------------------------------------ the tail end (+Y)
    y1 = HALF
    tail = [rb('tailmask', (2.92, 0.16, 2.3), (0, y1 + 0.06, 1.95), M['paint'], bevel=0.06, segs=2),
            rb('taildoor', (0.8, 0.02, 1.9), (0, y1 + 0.15, 1.9), M['paint'], bevel=0.01),
            rb('taildoorglass', (0.5, 0.015, 0.7), (0, y1 + 0.16, 2.3), M['unlit'], bevel=0.03)]
    for x in (-0.85, 0.85):
        tail += [tube('tailbezel', (x, y1 + 0.14, 1.0), (x, y1 + 0.2, 1.0), 0.1, M['chrome'], segs=16),
                 tube('taillamp', (x, y1 + 0.2, 1.0), (x, y1 + 0.21, 1.0), 0.08, M['tail'], segs=16)]
    item('TailEnd', tail)

    # ------------------------------------------------------------------ gangway bellows between cars
    gw = []
    for k in range(7):
        y = -0.36 + k * 0.12
        gw.append(rb('bellow', (1.25 + (0.06 if k % 2 else 0), 0.07, 2.2 + (0.06 if k % 2 else 0)), (0, y, 2.0), M['rubber'], bevel=0.03))
    item('Gangway', gw)

    # ------------------------------------------------------------------ track
    rail_prof = [(-0.07, 0.0), (0.07, 0.0), (0.07, 0.012), (0.012, 0.03), (0.009, 0.13), (0.035, 0.14), (0.037, 0.172),
                 (-0.037, 0.172), (-0.035, 0.14), (-0.009, 0.13), (-0.012, 0.03), (-0.07, 0.012)]
    item('Rail', [C.sweep('rail', rail_prof, -0.51, 0.51, M['steel'], closed=True, smooth=25),
                  rb('railhead', (0.07, 1.02, 0.01), (0, 0, 0.17), M['bright'])])
    sl = [rb('sleeper', (2.5, 0.26, 0.18), (0, 0, 0.09), M['sleeper'], bevel=0.02, segs=2)]
    for s in (-1, 1):
        sl += [rb('plate', (0.32, 0.2, 0.02), (s * GAUGE, 0, 0.19), M['steel']),
               rb('pad', (0.18, 0.18, 0.01), (s * GAUGE, 0, 0.205), M['rubber'])]
        for e in (-1, 1):
            sl.append(tube('clip', (s * GAUGE + e * 0.11, -0.05, 0.21), (s * GAUGE + e * 0.11, 0.05, 0.21), 0.02, M['steel'], segs=8))
    item('Sleeper', sl)
    blade_prof = [(-0.05, 0.0), (0.05, 0.0), (0.05, 0.012), (0.01, 0.03), (0.008, 0.13), (0.03, 0.14), (0.032, 0.17),
                  (-0.032, 0.17), (-0.03, 0.14), (-0.008, 0.13), (-0.01, 0.03), (-0.05, 0.012)]
    item('SwitchBlade', [C.sweep('blade', blade_prof, -6.0, 0.0, M['steel'], closed=True, smooth=25),
                         rb('bladehead', (0.05, 6.0, 0.008), (0, -3.0, 0.168), M['bright'])])
    pm = [rb('pm_base', (0.9, 1.1, 0.12), (0, 0, 0.06), M['sleeper'], bevel=0.02),
          rb('pm_case', (0.72, 0.92, 0.42), (0, 0, 0.33), M['grey'], bevel=0.04, segs=2),
          rb('pm_lid', (0.76, 0.96, 0.05), (0, 0, 0.57), M['grey'], bevel=0.02),
          tube('pm_motor', (-0.2, -0.3, 0.68), (-0.2, 0.3, 0.68), 0.12, M['grey'], segs=16),
          tube('pm_rod', (0.36, 0.0, 0.25), (1.2, 0.0, 0.25), 0.025, M['steel'], segs=8)]
    for k in range(6):
        pm.append(rb('pm_stripe', (0.02, 0.12, 0.08), (0.37, -0.36 + k * 0.15, 0.2), M['yellow'] if k % 2 else M['rubber'], rot=(0.6, 0, 0)))
    for bx in (-0.3, 0.3):
        for byy in (-0.4, 0.4):
            pm.append(C.sphere('pm_bolt', (bx, byy, 0.6), 0.018, M['steel'], segs=8, rings=4))
    item('PointMachine', pm)

    # ------------------------------------------------------------------ ground signal (lenses face -Y)
    sg = [rb('sg_plinth', (0.5, 0.5, 0.2), (0, 0, 0.1), M['sleeper'], bevel=0.02),
          tube('sg_post', (0, 0, 0.2), (0, 0, 0.62), 0.06, M['sigbody'], segs=12),
          rb('sg_head', (0.36, 0.3, 0.68), (0, 0, 0.98), M['sigbody'], bevel=0.08, segs=2),
          rb('sg_plate', (0.32, 0.02, 0.6), (0, -0.16, 0.98), M['rubber'], bevel=0.04)]
    for z in (1.13, 0.83):
        sg.append(C.sphere('sg_hood', (0, -0.16, z + 0.04), 0.12, M['sigbody'], scale=(1, 1.4, 0.6), segs=14, rings=6, cut_below=z + 0.04))
    item('GroundSignal', sg)
    item('SigLensRed', [C.sphere('lens_r', (0, -0.18, 1.13), 0.085, M['red'], scale=(1, 0.55, 1), segs=16, rings=8)])
    item('SigLensGreen', [C.sphere('lens_g', (0, -0.18, 0.83), 0.085, M['green'], scale=(1, 0.55, 1), segs=16, rings=8)])

    # ------------------------------------------------------------------ caged wall lamp (glass separate), cables
    wl = [rb('wl_back', (0.04, 0.26, 0.26), (0.02, 0, 0), M['sigbody'], bevel=0.02)]
    for k in range(4):
        a = k / 4 * math.pi
        wl.append(tube('wl_cage', (0.04, math.cos(a) * 0.1, math.sin(a) * 0.1), (0.16, math.cos(a) * 0.06, math.sin(a) * 0.06), 0.008, M['sigbody'], segs=6))
        wl.append(tube('wl_cage2', (0.04, -math.cos(a) * 0.1, -math.sin(a) * 0.1), (0.16, -math.cos(a) * 0.06, -math.sin(a) * 0.06), 0.008, M['sigbody'], segs=6))
    wl.append(tube('wl_ring', (0.155, 0, 0), (0.17, 0, 0), 0.07, M['sigbody'], segs=14))
    item('WallLamp', wl)
    item('LampGlass', [C.sphere('wl_glass', (0.1, 0, 0), 0.08, M['lamp'], scale=(0.9, 1, 1), segs=14, rings=8)])
    cb = []
    for k, (dz, r) in enumerate(((0.0, 0.035), (0.08, 0.028), (0.15, 0.03), (0.22, 0.022))):
        cb.append(tube('cable', (0.06 + (k % 2) * 0.03, -3.0, dz), (0.06 + (k % 2) * 0.03, 3.0, dz + 0.01 * math.sin(k)), r, M['cable'], segs=8))
    for by in (-2.25, -0.75, 0.75, 2.25):
        cb.append(rb('bracket', (0.14, 0.04, 0.3), (0.06, by, 0.11), M['under']))
    item('CableRun', cb)

    # ------------------------------------------------------------------ material carriers
    item('BallastTile', [rb('ballast_tile', (1.0, 1.0, 0.01), (0, 0, 0), M['ballast'])])
    item('ConcreteTile', [rb('concrete_tile', (1.0, 1.0, 0.01), (0, 0, 0), M['concrete'])])
    return {'groups': groups}
