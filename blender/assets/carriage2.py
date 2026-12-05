"""
ASSET: carriage2  ->  assets/models/carriage2.glb

Carriage 2 (THE SIGNAL CARRIAGE): the same carriage as carriage.py, re-dressed in
emerald damask velvet, with tied-back curtains, brass wall lanterns, an emerald
carpet runner and framed railway posters. The seating and props are NOT baked in:
the game arranges them from c2_furniture.glb so each of the three cars (Lounge,
Records, Signal room) gets its own furniture.
"""
from assets import carriage as base


def build():
    base.THEME = 'emerald'
    base.BENCHES = False
    info = base.build()
    info['groups'].update({'poster': 'PosterFace_Front', 'poster_r': 'PosterFace_Rear'})
    info['meta']['theme'] = 'emerald'
    return info


def post():
    base.post()


def preview():
    pv = base.preview()
    pv['samples'] = 32
    return pv
