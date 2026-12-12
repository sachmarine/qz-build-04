"""
Carriage 3's finer materials (the luxury lounge): used only by assets/carriage3.py and assets/c3_furniture.py,
so nothing else in the game is rebuilt when these change.

  lux_velvet   pale lavender velvet with a small, woven damask (a medallion in a diamond lattice): the pattern shows
               mostly as a change in sheen and pile, as real damask does, not as a printed squiggle
  lux_tufted   the same velvet, button-tufted: a diamond grid of deep buttoned dimples with the creases between them
  lux_linen    ivory table damask: a fine weave with a satin-woven motif, a little yellowed
  lux_frosted  frosted lamp glass: brighter in the middle, a soft rim (so a globe reads as a globe, not a flat disc)

Bump VERSION when a generator changes: it's part of every cache key.
"""
import numpy as np
from lib import core as C
from lib import textures as T

VERSION = 5


def _cells(u, v, k, offset=True):
    """Local coordinates (-0.5..0.5) inside a k x k grid of cells; every other row shifted half a cell."""
    gu, gv = u * k, v * k
    if offset:
        gu = gu + 0.5 * (np.floor(gv) % 2)
    return gu - np.floor(gu) - 0.5, gv - np.floor(gv) - 0.5


def lux_velvet(n=1024, seed=10, tone='#9d8bb8', worn='#bcaed2', k=6, v=VERSION):
    u, w = T.coords(n)
    base = T.velvet(n, seed, tone, worn, 0.0)
    cu, cv = _cells(u, w, k)
    r, th = np.hypot(cu, cv * 0.8), np.arctan2(cv, cu)
    petal = 0.2 + 0.05 * np.cos(4 * th) + 0.025 * np.cos(8 * th)            # a little four-lobed medallion
    medal = T.smoothstep(0.015, -0.01, r - petal) * (1 - T.smoothstep(0.035, 0.0, np.abs(r - 0.07)) * 0.6)
    lattice = T.smoothstep(0.03, 0.0, np.abs(np.abs(cu) + np.abs(cv) - 0.47))   # the fine diamond trellis
    motif = np.clip(medal + 0.7 * lattice, 0, 1)
    col = base['color'] * (1 - 0.1 * motif[..., None]) + 0.03 * motif[..., None]
    rough = np.clip(base['rough'] - 0.16 * motif, 0, 1)                        # satin-woven: glossier where the motif is
    height = base['height'] * 0.7 + 0.25 * motif
    return dict(color=np.clip(col, 0, 1), rough=rough, metal=base['metal'], height=height, hstrength=0.9)


def lux_tufted(n=1024, seed=11, tone='#9d8bb8', worn='#bcaed2', k=3, v=VERSION):
    u, w = T.coords(n)
    base = T.velvet(n, seed, tone, worn, 0.0)
    cu, cv = _cells(u, w, k)                                                # buttons in a diamond grid
    d = np.hypot(cu, cv)
    dimple = np.exp(-(d / 0.2) ** 2)                                        # the cushion pulled in to each button
    crease = T.smoothstep(0.045, 0.0, np.abs(np.abs(cu) - np.abs(cv)) * (1 - 1.6 * np.minimum(d, 0.5)))   # pleats running out to the next buttons
    crease = crease * T.smoothstep(0.05, 0.14, d)
    button = T.smoothstep(0.045, 0.03, d)
    height = (1 - dimple) * 0.9 - 0.35 * crease + 0.15 * base['height'] + 0.5 * button
    col = base['color'] * (1 - 0.32 * dimple[..., None] - 0.22 * crease[..., None])
    col = col * (1 - button[..., None]) + T.hexc('#6e5d88') * button[..., None] * (0.8 + 0.2 * base['height'][..., None])
    rough = np.clip(base['rough'] - 0.1 * (1 - dimple) - 0.3 * button, 0, 1)
    return dict(color=np.clip(col, 0, 1), rough=rough, metal=base['metal'], height=height, hstrength=2.2)


def lux_linen(n=1024, seed=71, k=5, v=VERSION):
    u, w = T.coords(n)
    weave = 0.5 * (0.5 + 0.5 * np.sin(2 * np.pi * u * n / 3)) + 0.5 * (0.5 + 0.5 * np.sin(2 * np.pi * w * n / 3))
    cu, cv = _cells(u, w, k)
    r, th = np.hypot(cu, cv), np.arctan2(cv, cu)
    motif = T.smoothstep(0.012, -0.01, r - (0.17 + 0.06 * np.cos(6 * th)))
    motif = np.maximum(motif, T.smoothstep(0.025, 0.0, np.abs(np.abs(cu) + np.abs(cv) - 0.47)) * 0.7)
    age = T.smoothstep(0.45, 0.95, T.fbm(n, 2.4, seed))
    col = T.hexc('#bdb39b') * (0.95 + 0.05 * weave[..., None]) * (1 + 0.04 * motif[..., None])
    col = T.lerp(col, T.hexc('#b9a988'), 0.45 * age)
    rough = 0.88 - 0.22 * motif                                             # the motif is satin-woven: it catches the light
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.6 * weave + 0.3 * motif, hstrength=0.6)


T.GENERATORS.update(lux_velvet=lux_velvet, lux_tufted=lux_tufted, lux_linen=lux_linen)


def lux_materials(m):
    """Replace carriage 3's soft furnishings and lamp glass with the finer versions (m: a materials dict)."""
    m['velvet'] = C.pbr('LuxVelvet', 'lux_velvet', v=VERSION, tile=0.45, sheen=0.55, sheen_tint=(0.88, 0.8, 1.0))
    m['tufted'] = C.pbr('LuxTufted', 'lux_tufted', v=VERSION, tile=0.36, sheen=0.5, sheen_tint=(0.88, 0.8, 1.0))
    m['curtain'] = C.pbr('LuxCurtain', 'lux_velvet', v=VERSION, tile=0.4, sheen=0.45, sheen_tint=(0.82, 0.74, 0.96),
                         tone='#7e6c9c', worn='#a393bf', seed=12, k=5)
    # lamp glass: warm and frosted, glowing but not burnt out to a white disc
    m['lantern'] = C.pbr('LuxLanternGlass', base=C.srgb('#6e5232'), rough=0.6, emission=(1.0, 0.55, 0.22), emission_strength=0.9)
    m['wclamp'] = C.pbr('LuxWcLampGlass', base=C.srgb('#d9a868'), rough=0.5, emission=(1.0, 0.52, 0.2), emission_strength=0.85)
    m['bulb'] = C.pbr('LuxBulb', base=C.srgb('#f0cf98'), rough=0.4, emission=(1.0, 0.66, 0.34), emission_strength=2.2)
    return m
