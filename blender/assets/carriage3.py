"""
ASSET: carriage3  ->  assets/models/carriage3.glb

Carriage 3 (THE LOUNGE): the same carriage as carriage.py, re-dressed in pale
lavender velvet with ivory, brass and dark polished wood: tied-back lavender
drapes, brass wall lanterns, a lavender runner. As in carriage 2, the seating
and furniture are NOT baked in: the game places them from c3_furniture.glb so
each of the three cars (Hale's car, the Lounge, the Library) is furnished
differently.

The luxury finish (only here, so carriages 1 and 2 never change with it): the finer damask velvet and frosted
lamp glass from blender/luxtex.py, gilt beads along the ceiling ribs and a gilt cornice line down both walls.
"""
from assets import carriage as base
from lib import core as C
import luxtex


def _lux_materials(orig):
    def materials():
        m = luxtex.lux_materials(orig())
        m['gilt'] = C.pbr('Gilt', 'brass', tile=0.3)
        return m
    return materials


def _lux_ceiling(orig):
    def ceiling(M):
        objs = orig(M)
        R = base.ARCH_R
        bead = base.arch_points(36, R - 0.045) + list(reversed(base.arch_points(36, R - 0.056)))   # a gilt bead down the middle of each rib
        for k in range(len(base.BAYS) + 1):
            y = base.BAYS[0] - base.PITCH / 2 + k * base.PITCH
            y = max(min(y, base.BULK - 0.04), -base.BULK + 0.04)
            objs.append(C.sweep('rib_gilt', bead, y - 0.011, y + 0.011, M['gilt'], closed=True, smooth=50))
        for s in (-1, 1):                                 # the cornice: a gilt moulding where the walls meet the ceiling
            x, z = s * (base.W - 0.012), base.CORNICE_Z - 0.03
            prof = [(x - 0.012, z - 0.018), (x + 0.012, z - 0.018), (x + 0.012, z + 0.018), (x - 0.012, z + 0.018)]
            objs.append(C.sweep('cornice_gilt', prof, -base.BULK, base.BULK, M['gilt'], closed=True, smooth=40))
        return objs
    return ceiling


def build():
    base.THEME = 'lavender'
    base.BENCHES = False
    om, oc = base.materials, base.ceiling
    base.materials, base.ceiling = _lux_materials(om), _lux_ceiling(oc)
    try:
        info = base.build()
    finally:
        base.materials, base.ceiling = om, oc
    info['meta']['theme'] = 'lavender'
    return info


def post():
    base.post()


def preview():
    pv = base.preview()
    pv['samples'] = 32
    return pv
