"""
Procedural, tileable PBR texture generation for THE LAST TRAIN.

Everything here uses only numpy (bundled with Blender), so it runs identically
inside Blender's own Python on Windows and in the `bpy` pip module.

Each generator returns a dict of numpy float arrays in 0..1:
    color      (H, W, 3)  sRGB albedo
    rough      (H, W)     roughness
    metal      (H, W)     metallic
    height     (H, W)     used to derive a tangent-space normal map
    alpha      (H, W)     optional
All maps tile seamlessly because every noise field is built in frequency space
(FFT), which is periodic by construction.
"""
import numpy as np


# ----------------------------------------------------------------- noise core
def _freq_grid(n):
    f = np.fft.fftfreq(n) * n
    return np.meshgrid(f, f)  # fx, fy (cycles per tile)


def fbm(n, beta=2.0, seed=0, stretch=(1.0, 1.0), lo=1.0):
    """Periodic 1/f^beta noise normalised to 0..1.
    stretch=(sx, sy) > 1 squashes frequencies on that axis -> features elongate."""
    rng = np.random.default_rng(seed)
    white = rng.standard_normal((n, n))
    fx, fy = _freq_grid(n)
    k = np.sqrt((fx / stretch[0]) ** 2 + (fy / stretch[1]) ** 2)
    k[0, 0] = 1.0
    amp = 1.0 / np.maximum(k, lo) ** beta
    amp[0, 0] = 0.0
    out = np.real(np.fft.ifft2(np.fft.fft2(white) * amp))
    out -= out.min()
    out /= max(out.max(), 1e-9)
    return out


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    a = np.asarray(a, dtype=np.float64)
    b = np.asarray(b, dtype=np.float64)
    t = np.asarray(t, dtype=np.float64)
    if t.ndim == 2 and (a.ndim >= 1 and a.shape[-1] == 3 or b.ndim >= 1 and b.shape[-1] == 3):
        t = t[..., None]
    return a + (b - a) * t


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def coords(n):
    v, u = np.meshgrid(np.arange(n) / n, np.arange(n) / n, indexing='ij')
    return u, v  # u = horizontal (columns), v = vertical (rows)


# ------------------------------------------------------------- material maps
def wood(n=1024, seed=1, dark='#1c0d07', mid='#3a1b0e', light='#5e3119'):
    """Aged mahogany. Grain runs along U (horizontal)."""
    u, v = coords(n)
    warp = fbm(n, 2.6, seed, (6, 1))
    warp2 = fbm(n, 2.0, seed + 1, (3, 1))
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (14 * v + 1.6 * warp + 0.6 * warp2))
    rings = rings ** 2
    fine = fbm(n, 1.1, seed + 2, (40, 1))            # long thin pores
    patch = fbm(n, 3.0, seed + 3)
    t = np.clip(0.22 * rings + 0.5 * fine + 0.35 * (patch - 0.5) + 0.2, 0, 1)
    col = lerp(hexc(dark), hexc(mid), smoothstep(0.0, 0.55, t))
    col = lerp(col, hexc(light), smoothstep(0.55, 1.0, t) * 0.8)
    # grime: darker in low-frequency blotches
    grime = smoothstep(0.55, 0.85, fbm(n, 2.8, seed + 4))
    col = col * (1 - 0.35 * grime[..., None])
    pores = smoothstep(0.62, 0.9, fine)
    col = col * (1 - 0.25 * pores[..., None])
    rough = 0.36 + 0.22 * fine + 0.25 * grime + 0.08 * patch
    height = 0.6 * fine + 0.25 * rings - 0.4 * pores
    return dict(color=col, rough=np.clip(rough, 0, 1), metal=np.zeros_like(u), height=height, hstrength=0.55)


def velvet(n=512, seed=10, tone='#5a1320', worn='#7a3a40', damask=0.0):
    """Burgundy upholstery: weave + crushed-pile patches + wear."""
    u, v = coords(n)
    weave = (0.5 + 0.5 * np.sin(2 * np.pi * u * n / 4)) * (0.5 + 0.5 * np.sin(2 * np.pi * v * n / 4))
    pile = fbm(n, 1.6, seed)
    crush = fbm(n, 2.4, seed + 1, (1, 2.5))
    wear = smoothstep(0.6, 0.9, fbm(n, 3.0, seed + 2))
    col = hexc(tone) * (0.8 + 0.35 * pile[..., None] + 0.15 * (crush[..., None] - 0.5))
    col = lerp(col, hexc(worn), 0.55 * wear)
    col = col * (0.93 + 0.07 * weave[..., None])
    stains = smoothstep(0.78, 0.95, fbm(n, 2.2, seed + 3))
    col = col * (1 - 0.3 * stains[..., None])
    if damask:   # subtle repeating damask motif woven into the pile
        d = np.abs(np.sin(2 * np.pi * (u * 4 + 0.25 * np.sin(2 * np.pi * v * 4)))) * np.abs(np.sin(2 * np.pi * (v * 4 + 0.25 * np.sin(2 * np.pi * u * 4))))
        motif = smoothstep(0.55, 0.75, d)
        col = col * (1 - damask * 0.35 * motif[..., None])
        pile = pile + damask * 0.4 * motif
    rough = 0.82 + 0.1 * pile - 0.12 * wear
    height = 0.35 * weave + 0.5 * pile + 0.3 * crush
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u), height=height, hstrength=0.8)


def floor_planks(n=1024, seed=20, planks=8):
    """Varnished, worn dark planks. Planks run along U. Varnish = low roughness
    so the floor reflects the amber lamps; scuffs raise roughness."""
    u, v = coords(n)
    rng = np.random.default_rng(seed)
    idx = np.floor(v * planks).astype(int)
    tints = rng.uniform(0.75, 1.15, planks)
    offs = rng.uniform(0, 1, planks)
    # plank end joints at a random offset per plank (2 per tile)
    uu = (u + offs[idx]) % 0.5 / 0.5
    joint = 1 - smoothstep(0.0, 0.006, np.minimum(uu, 1 - uu))
    fv = (v * planks) % 1.0
    seam = 1 - smoothstep(0.0, 0.03, np.minimum(fv, 1 - fv))
    grain = fbm(n, 1.3, seed + 1, (30, 1))
    warp = fbm(n, 2.5, seed + 2, (5, 1))
    rings = (0.5 + 0.5 * np.sin(2 * np.pi * (planks * 2 * v + 3 * warp))) ** 2
    t = 0.45 * grain + 0.35 * rings + 0.2
    col = lerp(hexc('#1a120c'), hexc('#4a3424'), t) * tints[idx][..., None]
    scuff = smoothstep(0.5, 0.85, fbm(n, 1.4, seed + 3, (12, 1)))
    traffic = smoothstep(0.3, 0.7, fbm(n, 3.2, seed + 4))
    col = lerp(col, hexc('#5c5046'), 0.35 * scuff * traffic)
    dirt = smoothstep(0.6, 0.9, fbm(n, 2.6, seed + 5))
    col = col * (1 - 0.4 * dirt[..., None])
    col = col * (1 - 0.7 * np.maximum(seam, joint)[..., None])
    rough = 0.16 + 0.45 * scuff * traffic + 0.25 * dirt + 0.5 * np.maximum(seam, joint)
    height = 0.4 * grain + 0.2 * rings - 1.0 * np.maximum(seam, joint) - 0.2 * scuff
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u), height=height, hstrength=1.5)


def carpet_runner(n=512, seed=30, tone='#4b1219', border='#8a6a3a', band='#2a0a0e', motifc='#6e2a26'):
    """Aisle runner. V runs across the runner's width (0..1), U along its length."""
    u, v = coords(n)
    base = hexc(tone)
    border = hexc(border)
    pile = fbm(n, 1.4, seed)
    edge = np.minimum(v, 1 - v)
    stripe = smoothstep(0.075, 0.07, edge) * smoothstep(0.035, 0.04, edge)
    band_c = band
    band = 1 - smoothstep(0.03, 0.035, edge)
    # simple repeating diamond motif in the centre field
    dm = np.abs(((u * 8) % 1) - 0.5) + np.abs(((v * 3) % 1) - 0.5)
    motif = smoothstep(0.47, 0.44, dm) * smoothstep(0.38, 0.41, dm) * (edge > 0.1)
    col = base * (0.75 + 0.45 * pile[..., None])
    col = lerp(col, border * 0.8, 0.85 * stripe)
    col = lerp(col, hexc(band_c), 0.9 * band)
    col = lerp(col, hexc(motifc), 0.45 * motif)
    walk = smoothstep(0.15, 0.0, np.abs(v - 0.5) - 0.12) * smoothstep(0.35, 0.75, fbm(n, 2.5, seed + 1, (4, 1)))
    col = lerp(col, hexc('#4a3a35'), 0.5 * walk)
    rough = 0.9 + 0.08 * pile
    height = 0.6 * pile + 0.3 * motif
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u), height=height, hstrength=0.6)


def ceiling_paint(n=512, seed=40):
    u, v = coords(n)
    base = hexc('#9c8f72')
    stain = smoothstep(0.55, 0.9, fbm(n, 2.4, seed))
    soot = smoothstep(0.5, 0.95, fbm(n, 3.0, seed + 1, (3, 1)))
    grain = fbm(n, 0.9, seed + 2)
    col = base * (0.92 + 0.12 * grain[..., None])
    col = lerp(col, hexc('#6b5232'), 0.55 * stain)
    col = col * (1 - 0.45 * soot[..., None])
    crack = smoothstep(0.985, 1.0, 1 - np.abs(fbm(n, 1.8, seed + 3) - 0.5) * 2)
    col = col * (1 - 0.4 * crack[..., None])
    rough = 0.78 + 0.15 * stain
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.3 * grain - 0.6 * crack, hstrength=0.6)


def brass(n=512, seed=50):
    u, v = coords(n)
    tarnish = smoothstep(0.45, 0.85, fbm(n, 2.6, seed))
    brushed = fbm(n, 1.0, seed + 1, (25, 1))
    col = lerp(hexc('#b8925a'), hexc('#4d3f2a'), 0.85 * tarnish)
    col = col * (0.9 + 0.15 * brushed[..., None])
    rough = 0.22 + 0.45 * tarnish + 0.08 * brushed
    metal = 1.0 - 0.3 * tarnish
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=metal, height=0.3 * brushed, hstrength=0.3)


def iron(n=512, seed=60):
    u, v = coords(n)
    rust = smoothstep(0.55, 0.85, fbm(n, 2.4, seed))
    pit = fbm(n, 1.2, seed + 1)
    col = lerp(hexc('#1b1c1e'), hexc('#4a2b1a'), 0.7 * rust) * (0.85 + 0.25 * pit[..., None])
    rough = 0.45 + 0.4 * rust + 0.1 * pit
    metal = 0.85 - 0.6 * rust
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=metal, height=0.5 * pit + 0.4 * rust, hstrength=0.8)


def linen(n=256, seed=70):
    u, v = coords(n)
    weave = (0.5 + 0.5 * np.sin(2 * np.pi * u * n / 3)) * 0.5 + (0.5 + 0.5 * np.sin(2 * np.pi * v * n / 3)) * 0.5
    dirt = smoothstep(0.4, 0.9, fbm(n, 2.5, seed))
    col = hexc('#8c8166') * (0.9 + 0.1 * weave[..., None])
    col = lerp(col, hexc('#5a4c36'), 0.6 * dirt)
    return dict(color=np.clip(col, 0, 1), rough=np.full_like(u, 0.92), metal=np.zeros_like(u),
                height=weave, hstrength=0.5)


def rain_glass(n=512, seed=80):
    """Grimy window glass with rain streaks running down (V). Alpha carries the grime."""
    u, v = coords(n)
    rng = np.random.default_rng(seed)
    streak = np.zeros((n, n))
    for _ in range(70):
        x = rng.uniform(0, 1)
        w = rng.uniform(0.0015, 0.004)
        length_phase = rng.uniform(0, 1)
        d = np.abs(((u - x + 0.5) % 1.0) - 0.5)
        wob = 0.004 * np.sin(2 * np.pi * (v * rng.integers(1, 4) + rng.uniform(0, 1)))
        d = np.abs(((u - x - wob + 0.5) % 1.0) - 0.5)
        fade = (0.5 + 0.5 * np.sin(2 * np.pi * (v + length_phase))) ** 2
        streak = np.maximum(streak, smoothstep(w, 0.0, d) * fade)
    drops = smoothstep(0.88, 0.95, fbm(n, 0.6, seed + 1))
    grime = fbm(n, 2.6, seed + 2)
    col = lerp(hexc('#3d4a4c'), hexc('#8b9a96'), 0.5 * streak + 0.4 * drops)
    alpha = np.clip(0.18 + 0.25 * grime + 0.25 * streak + 0.3 * drops, 0, 1)
    rough = np.clip(0.08 + 0.4 * grime - 0.05 * streak, 0, 1)
    return dict(color=col, rough=rough, metal=np.zeros_like(u), alpha=alpha,
                height=0.8 * streak + 0.8 * drops, hstrength=2.0)


def shroud(n=512, seed=90):
    """Sodden grey-black burial linen: coarse weave, water stains, darker toward V=0."""
    u, v = coords(n)
    weave = (0.5 + 0.5 * np.sin(2 * np.pi * u * n / 5)) * 0.5 + (0.5 + 0.5 * np.sin(2 * np.pi * v * n / 5)) * 0.5
    folds = fbm(n, 2.2, seed, (1, 4))
    stain = smoothstep(0.5, 0.85, fbm(n, 2.6, seed + 1))
    wet = smoothstep(0.45, 0.8, fbm(n, 2.0, seed + 2, (1, 3)))
    col = hexc('#2b2a27') * (0.75 + 0.4 * folds[..., None]) * (0.92 + 0.08 * weave[..., None])
    col = lerp(col, hexc('#141210'), 0.6 * stain)
    col = lerp(col, hexc('#3a3833'), 0.25 * (1 - wet))
    rough = 0.9 - 0.45 * wet
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.5 * weave + 0.6 * folds, hstrength=1.0)


def skin(n=512, seed=100):
    """Ashen, bloodless skin with dark veins and a wet sheen."""
    u, v = coords(n)
    mottle = fbm(n, 2.4, seed)
    pores = fbm(n, 0.8, seed + 1)
    vein = 1 - np.abs(fbm(n, 2.0, seed + 2, (1, 2.5)) - 0.5) * 2
    vein = smoothstep(0.93, 0.99, vein)
    col = lerp(hexc('#6f6a66'), hexc('#4b4950'), mottle)
    col = lerp(col, hexc('#2c2836'), 0.6 * vein)
    col = col * (0.94 + 0.08 * pores[..., None])
    rough = 0.45 + 0.25 * pores - 0.2 * mottle
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.4 * pores + 0.5 * vein + 0.3 * mottle, hstrength=0.8)


def tar(n=512, seed=120):
    """The Hollow's body: oily black, wet bronze streaks running downward."""
    u, v = coords(n)
    drip = fbm(n, 2.2, seed, (1, 5))
    mottle = fbm(n, 2.6, seed + 1)
    streak = smoothstep(0.62, 0.9, drip)
    col = hexc('#0b0908') * (0.8 + 0.5 * mottle[..., None])
    col = lerp(col, hexc('#3b2614'), 0.55 * streak)
    rough = 0.42 - 0.22 * streak + 0.15 * mottle
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.7 * drip + 0.3 * mottle, hstrength=1.2)


def bone(n=512, seed=130):
    """The Hollow's mask: old yellowed bone, hairline cracks, grime in the cracks."""
    u, v = coords(n)
    mottle = fbm(n, 2.4, seed)
    crack = smoothstep(0.965, 0.995, 1 - np.abs(fbm(n, 1.8, seed + 1, (1, 1.6)) - 0.5) * 2)
    grime = smoothstep(0.55, 0.9, fbm(n, 2.0, seed + 2))
    col = lerp(hexc('#857760'), hexc('#564b3a'), mottle)
    col = lerp(col, hexc('#2e241a'), 0.75 * grime)
    col = col * (0.55 + 0.45 * v[..., None])        # stained darker toward the chin
    col = lerp(col, hexc('#120d08'), 0.9 * crack)
    rough = 0.38 + 0.3 * grime + 0.3 * crack
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.4 * mottle - 0.8 * crack, hstrength=1.0)


def porcelain(n=512, seed=140):
    """The Mourner's skin: cold, pale porcelain with a faint crackle glaze."""
    u, v = coords(n)
    mottle = fbm(n, 2.6, seed)
    crackle = smoothstep(0.975, 0.995, 1 - np.abs(fbm(n, 1.6, seed + 1, (1, 1.2)) - 0.5) * 2)
    col = lerp(hexc('#9c978e'), hexc('#7e786e'), mottle)
    col = lerp(col, hexc('#3d362e'), 0.6 * crackle)
    rough = 0.42 + 0.15 * mottle + 0.3 * crackle
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.3 * mottle - 0.6 * crackle, hstrength=0.7)


# ---------------------------------------------------------------- utilities
def normal_from_height(h, strength=1.0):
    n = h.shape[0]
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * n / 256.0
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * n / 256.0
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5


def ballast(n=512, seed=150):
    """Track ballast: packed grey-brown stones, oily dark between them."""
    u, v = coords(n)
    rng = np.random.default_rng(seed)
    pts = rng.random((900, 2))
    from numpy import minimum
    # cheap Worley noise: distance to the nearest of a few hundred random points (tiled)
    d1 = np.full((n, n), 9.0); d2 = np.full((n, n), 9.0)
    for px, py in pts:
        dx = np.abs(u - px); dx = minimum(dx, 1 - dx); dy = np.abs(v - py); dy = minimum(dy, 1 - dy)
        d = dx * dx + dy * dy
        d2 = np.where(d < d1, d1, minimum(d2, d)); d1 = minimum(d1, d)
    edge = smoothstep(0.0, 0.0006, np.sqrt(d2) - np.sqrt(d1))          # stone vs gap
    tone = fbm(n, 2.0, seed + 1)
    stone = lerp(hexc('#3a3631'), hexc('#6a645a'), tone[..., None])
    col = lerp(hexc('#0f0d0b'), stone, edge[..., None]) * (0.85 + 0.3 * fbm(n, 1.2, seed + 2)[..., None])
    rough = 0.95 - 0.25 * (1 - edge)
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u), height=edge * (0.6 + 0.4 * tone), hstrength=2.0)


def concrete(n=512, seed=160, tone='#5a5853'):
    """Tunnel concrete: shuttering lines, damp streaks, soot near the top."""
    u, v = coords(n)
    pores = fbm(n, 1.0, seed); blot = fbm(n, 2.4, seed + 1); drip = fbm(n, 2.0, seed + 2, (1, 6))
    seams = smoothstep(0.985, 1.0, np.abs(np.sin(v * np.pi * 4)))       # board-formed shuttering lines
    col = hexc(tone) * (0.75 + 0.3 * blot[..., None]) * (0.92 + 0.1 * pores[..., None])
    col = lerp(col, hexc('#231f1a'), (0.5 * smoothstep(0.6, 0.9, drip) + 0.4 * seams)[..., None])
    rough = 0.85 + 0.1 * pores - 0.25 * smoothstep(0.65, 0.9, drip)
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=np.zeros_like(u),
                height=0.5 * pores + 0.4 * blot - 0.6 * seams, hstrength=1.2)


def car_paint(n=512, seed=170, tone='#5b1c18'):
    """Old enamelled carriage paint: worn, grimy, a little chipped, dirt settling low down."""
    u, v = coords(n)
    grime = fbm(n, 2.2, seed); chips = smoothstep(0.8, 0.9, fbm(n, 1.4, seed + 1)); streak = fbm(n, 1.6, seed + 2, (1, 8))
    col = hexc(tone) * (0.8 + 0.25 * grime[..., None])
    col = lerp(col, hexc('#1a1512'), (0.35 * smoothstep(0.5, 0.9, streak))[..., None])
    col = lerp(col, hexc('#555049'), (0.8 * chips)[..., None])
    rough = 0.38 + 0.3 * grime + 0.3 * chips
    metal = 0.15 + 0.6 * chips
    return dict(color=np.clip(col, 0, 1), rough=np.clip(rough, 0, 1), metal=metal, height=0.3 * grime - 0.4 * chips, hstrength=0.6)


GENERATORS = dict(ballast=ballast, concrete=concrete, car_paint=car_paint, porcelain=porcelain, tar=tar, bone=bone, wood=wood, velvet=velvet, floor=floor_planks, carpet=carpet_runner,
                  ceiling=ceiling_paint, brass=brass, iron=iron, linen=linen, glass=rain_glass,
                  shroud=shroud, skin=skin)
