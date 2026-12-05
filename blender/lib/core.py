"""
Shared Blender helpers for THE LAST TRAIN asset scripts.

Conventions (Blender space, Z up):
  * The carriage runs along the Y axis.  glTF export converts to Three.js
    Y-up, where Blender +Y becomes Three.js -Z (into the screen).
  * 1 unit = 1 metre.
  * Objects named  COL_*   are invisible collision boxes (empty scale = half size).
  * Objects named  LAMP_*, SPAWN_*, DOOR_*, etc. are gameplay markers.
  * Anything tagged 'static' is merged into one mesh per asset for speed.
"""
import bpy
import bmesh
import math
import os
import hashlib
import numpy as np
from mathutils import Vector, Matrix, Euler

from . import textures as T

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(HERE)
PROJECT_DIR = os.path.dirname(BLENDER_DIR)
CACHE_DIR = os.path.join(BLENDER_DIR, '.cache', 'textures')


# ------------------------------------------------------------------ scene
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.unit_settings.system = 'METRIC'
    return scn


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


# --------------------------------------------------------------- textures
def _texture_hash():
    with open(os.path.join(HERE, 'textures.py'), 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()[:10]


def _save_image(name, arr, non_color=False):
    """arr: (H, W, 3|4) float 0..1 -> PNG on disk (cached) -> bpy image."""
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, name + '.png')
    if not os.path.exists(path):
        h, w = arr.shape[:2]
        if arr.shape[2] == 3:
            arr = np.concatenate([arr, np.ones((h, w, 1))], axis=2)
        img = bpy.data.images.new(name + '_gen', w, h, alpha=True)
        if non_color:
            img.colorspace_settings.name = 'Non-Color'
        img.pixels.foreach_set(np.ascontiguousarray(arr[::-1], dtype=np.float32).ravel())
        img.filepath_raw = path
        img.file_format = 'PNG'
        img.save()
        bpy.data.images.remove(img)
    img = bpy.data.images.load(path, check_existing=True)
    img.name = name
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    return img


def texture_set(kind, **kw):
    """Generate (or fetch from cache) colour / packed ORM / normal images."""
    key = f"{kind}_{_texture_hash()}_" + hashlib.md5(repr(sorted(kw.items())).encode()).hexdigest()[:6]
    names = [key + s for s in ('_col', '_orm', '_nrm')]
    if all(os.path.exists(os.path.join(CACHE_DIR, n + '.png')) for n in names):
        return [_save_image(names[0], None), _save_image(names[1], None, True), _save_image(names[2], None, True)]
    m = T.GENERATORS[kind](**kw)
    col = m['color']
    if 'alpha' in m:
        col = np.concatenate([col, m['alpha'][..., None]], axis=2)
    orm = np.stack([np.ones_like(m['rough']), m['rough'], m['metal']], axis=-1)  # glTF: G=rough B=metal
    nrm = T.normal_from_height(m['height'], m.get('hstrength', 1.0))
    return [_save_image(names[0], col), _save_image(names[1], orm, True), _save_image(names[2], nrm, True)]


# --------------------------------------------------------------- materials
MATERIAL_TILE = {}   # material name -> metres per texture repeat (for box UVs)
MATERIAL_UV_KEEP = set()


def pbr(name, kind=None, tile=1.0, base=None, rough=0.5, metal=0.0, sheen=0.0, sheen_tint=(1, 1, 1),
        emission=None, emission_strength=0.0, alpha=False, normal_strength=1.0, keep_uv=False, base_tint=None, **kw):
    """Principled material wired the way the glTF exporter understands."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    MATERIAL_TILE[name] = tile
    if keep_uv:
        MATERIAL_UV_KEEP.add(name)
    if kind:
        col, orm, nrm = texture_set(kind, **kw)
        tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = col
        nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
        if base_tint:   # exported as glTF baseColorFactor (multiplies the texture)
            bsdf.inputs['Base Color'].default_value = (*base_tint, 1)
            mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            nt.links.new(tc.outputs['Color'], mix.inputs['A'])
            mix.inputs['B'].default_value = (*base_tint, 1)
            nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
        if alpha:
            nt.links.new(tc.outputs['Alpha'], bsdf.inputs['Alpha'])
        to = nt.nodes.new('ShaderNodeTexImage'); to.image = orm
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(to.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = nrm
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    else:
        if base is not None:
            bsdf.inputs['Base Color'].default_value = (*base, 1)
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal
    if sheen:
        bsdf.inputs['Sheen Weight'].default_value = sheen
        bsdf.inputs['Sheen Tint'].default_value = (*sheen_tint, 1)
        bsdf.inputs['Sheen Roughness'].default_value = 0.35
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    if alpha:
        if hasattr(mat, 'surface_render_method'):
            mat.surface_render_method = 'BLENDED'
        if hasattr(mat, 'blend_method'):
            try:
                mat.blend_method = 'BLEND'
            except Exception:
                pass
    return mat


def srgb(h):
    """'#rrggbb' -> linear tuple for Principled defaults."""
    c = T.hexc(h)
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


# ---------------------------------------------------------------- geometry
def _finish(name, bm, mat, smooth_angle=None, tags=('static',)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if mat is not None:
        me.materials.append(mat)
    if smooth_angle is not None:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(smooth_angle))
    obj = bpy.data.objects.new(name, me)
    obj['tags'] = list(tags)
    return link(obj)


def rbox(name, size, loc, mat, bevel=0.0, segs=1, rot=(0, 0, 0), smooth=30, crown=0.0, sub=0, tags=('static',)):
    """Bevelled box. crown>0 bulges the top face (cushions)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
    if sub:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=sub, use_grid_fill=True)
    if bevel > 0:
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5]
        bmesh.ops.bevel(bm, geom=sharp, offset=bevel, segments=segs, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    if crown:
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        for v in bm.verts:
            fx = max(0.0, 1 - (v.co.x / hx) ** 2)
            fy = max(0.0, 1 - (v.co.y / hy) ** 2)
            w = (v.co.z + hz) / (2 * hz)
            v.co.z += crown * fx * fy * w
    bm.transform(Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4())
    return _finish(name, bm, mat, smooth, tags)


def tube(name, p0, p1, r, mat, segs=12, caps=True, tags=('static',)):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=d.length)
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bm.transform(Matrix.Translation((p0 + p1) / 2) @ rot)
    return _finish(name, bm, mat, 50, tags)


def sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=16, rings=8, cut_below=None, tags=('static',)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    if cut_below is not None:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut_below - 1e-5], context='VERTS')
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    bm.transform(Matrix.Translation(loc))
    return _finish(name, bm, mat, 80, tags)


def sweep(name, profile, y0, y1, mat, closed=False, smooth=40, tags=('static',)):
    """Extrude a 2D profile [(x, z), ...] along Y from y0 to y1."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in profile]
    b = [bm.verts.new((x, y1, z)) for x, z in profile]
    n = len(profile)
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    if closed:
        bm.faces.new(list(reversed(a)))
        bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _finish(name, bm, mat, smooth, tags)


def rounded_rect(w, h, r, seg=6, cx=0.0, cy=0.0):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    pts = []
    for k, (ox, oy) in enumerate([(w / 2 - r, h / 2 - r), (-w / 2 + r, h / 2 - r),
                                  (-w / 2 + r, -h / 2 + r), (w / 2 - r, -h / 2 + r)]):
        for s in range(seg + 1):
            a = math.pi / 2 * (k + s / seg)
            pts.append((cx + ox + r * math.cos(a), cy + oy + r * math.sin(a)))
    return pts


def shape(name, outer, holes=(), depth=0.02, bevel=0.0, bevel_res=2, mat=None, matrix=Matrix(), smooth=35, tags=('static',)):
    """Flat 2D outline (with optional holes) extruded to `depth` with rounded edges,
    built in local XY and placed by `matrix`. Uses Blender curves -> mesh."""
    cu = bpy.data.curves.new(name + '_cu', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = max(depth / 2 - bevel, 0.0)
    cu.bevel_depth = bevel
    cu.bevel_resolution = bevel_res
    for pts in [outer, *holes]:
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        for i, (x, y) in enumerate(pts):
            sp.points[i].co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    tmp = link(bpy.data.objects.new(name + '_tmp', cu))
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bm.transform(matrix)
    return _finish(name, bm, mat, smooth, tags)


# Matrix that lays a shape's local X along world Y, local Y along world Z,
# extrusion (local Z) along world +X: i.e. a panel on the LEFT wall facing the aisle.
WALL_LEFT = Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# Shape lying in the XZ plane (end walls), extrusion along world -Y.
WALL_END = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def place(m, loc=(0, 0, 0), rz=0.0):
    return Matrix.Translation(loc) @ Matrix.Rotation(rz, 4, 'Z') @ m


def duplicate(obj, name, matrix):
    """Linked-data copy transformed by matrix (geometry is shared until joined)."""
    o = bpy.data.objects.new(name, obj.data)
    o.matrix_world = matrix @ obj.matrix_world
    o['tags'] = list(obj.get('tags', ['static']))
    return link(o)


def mirror_copy_180(objs, suffix='_R'):
    """Copy objects rotated 180 deg about Z (left wall -> right wall)."""
    R = Matrix.Rotation(math.pi, 4, 'Z')
    return [duplicate(o, o.name + suffix, R) for o in objs]


# ----------------------------------------------------------------- markers
def marker(name, loc, half=None, rot=(0, 0, 0), props=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'CUBE' if half else 'PLAIN_AXES'
    e.location = loc
    e.rotation_euler = rot
    if half:
        e.scale = half
    for k, v in (props or {}).items():
        e[k] = v
    e['tags'] = ['marker']
    return link(e)


# -------------------------------------------------------------- finishing
def box_uv(obj):
    """World-space box projection, scaled per material (metres per tile)."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    mw = obj.matrix_world
    mats = [m.name if m else '' for m in me.materials]
    for p in me.polygons:
        mname = mats[p.material_index] if mats else ''
        if mname in MATERIAL_UV_KEEP:
            continue
        tile = MATERIAL_TILE.get(mname, 1.0)
        n = (mw.to_3x3() @ p.normal)
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            co = mw @ me.vertices[me.loops[li].vertex_index].co
            if ax == 0:
                u, v = co.y, co.z
            elif ax == 1:
                u, v = co.x, co.z
            else:
                u, v = co.y, co.x
            uv[li].uv = (u / tile, v / tile)


def keep_below(obj, z):
    """Delete the part of a mesh above world height z (used for lamp bowls)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > z + 1e-5], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()


def flat_strip(name, x0, x1, y0, y1, z, mat, tile_len=1.0, tags=('static',)):
    """Flat quad strip along Y with UVs: U along length (tiled), V across width 0..1."""
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    n = max(1, int((y1 - y0) / 0.5))
    rows = []
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n
        rows.append((bm.verts.new((x0, y, z)), bm.verts.new((x1, y, z)), y))
    for i in range(n):
        a0, a1, ya = rows[i]
        b0, b1, yb = rows[i + 1]
        f = bm.faces.new((a0, a1, b1, b0))
        for loop in f.loops:
            co = loop.vert.co
            loop[uvl].uv = ((co.y - y0) / tile_len, (co.x - x0) / (x1 - x0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    return _finish(name, bm, mat, None, tags)


def set_origin(obj, point):
    """Move an object's origin to `point` without moving its geometry."""
    p = Vector(point)
    obj.data.transform(Matrix.Translation(-p))
    obj.location = p


def ensure_uv(obj, name='UVMap'):
    if obj.type == 'MESH' and not obj.data.uv_layers:
        obj.data.uv_layers.new(name=name)


def join(objs, name):
    """Merge mesh objects (applying transforms) into a single object."""
    objs = [o for o in objs if o.type == 'MESH']
    if not objs:
        return None
    bm = bmesh.new()
    me_out = bpy.data.meshes.new(name)
    mat_index = {}
    mats = []
    for o in objs:
        ensure_uv(o)
        tmp = o.data.copy()
        tmp.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0:
            tmp.flip_normals()
        remap = []
        for m in tmp.materials:
            key = m.name if m else ''
            if key not in mat_index:
                mat_index[key] = len(mats)
                mats.append(m)
            remap.append(mat_index[key])
        for p in tmp.polygons:
            p.material_index = remap[p.material_index] if remap else 0
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bm.to_mesh(me_out)
    bm.free()
    for m in mats:
        me_out.materials.append(m)
    for o in objs:
        bpy.data.objects.remove(o)
    obj = link(bpy.data.objects.new(name, me_out))
    obj['tags'] = ['merged']
    return obj


def finalize(asset_name, groups=None):
    """Merge static geometry (and any tagged groups) into single meshes, UV everything, return stats."""
    groups = dict(groups or {})
    groups.setdefault('static', asset_name.capitalize() + '_Static')
    for tag, name in groups.items():
        objs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and tag in o.get('tags', [])]
        join(objs, name)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            box_uv(o)
    tris = 0
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
    meshes = sum(1 for o in bpy.context.scene.objects if o.type == 'MESH')
    return dict(triangles=tris, meshObjects=meshes, materials=len(bpy.data.materials),
                markers=sum(1 for o in bpy.context.scene.objects if o.type == 'EMPTY'))


def export_glb(path):
    tmp = path + '.tmp.glb'
    kw = dict(filepath=tmp, export_format='GLB', export_yup=True, export_apply=True,
              export_extras=True, export_lights=False, export_cameras=False,
              export_image_format='WEBP', export_texcoords=True, export_normals=True,
              export_materials='EXPORT', export_animations=True, export_skins=True,
              export_animation_mode='NLA_TRACKS')
    try:
        bpy.ops.export_scene.gltf(**kw, export_image_quality=82)
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    os.replace(tmp, path)   # atomic: the dev server never sees a half-written file
    return os.path.getsize(path)


# ------------------------------------------------------------ preview render
def render_preview(path, cam_loc, cam_target, lights=(), size=(960, 540), samples=40, lens=20):
    scn = bpy.context.scene
    coll = bpy.data.collections.new('PreviewOnly')
    scn.collection.children.link(coll)
    cam_data = bpy.data.cameras.new('PreviewCam')
    cam_data.lens = lens
    cam = bpy.data.objects.new('PreviewCam', cam_data)
    coll.objects.link(cam)
    cam.location = cam_loc
    d = Vector(cam_target) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scn.camera = cam
    for i, (loc, color, power, radius) in enumerate(lights):
        ld = bpy.data.lights.new(f'PL{i}', 'POINT')
        ld.color = color
        ld.energy = power
        ld.shadow_soft_size = radius
        lo = bpy.data.objects.new(f'PL{i}', ld)
        lo.location = loc
        coll.objects.link(lo)
    world = bpy.data.worlds.new('W')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.002, 0.003, 0.005, 1)
    scn.world = world
    scn.render.engine = 'CYCLES'
    scn.cycles.device = 'CPU'
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    try:
        scn.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scn.cycles.max_bounces = 4
    scn.render.resolution_x, scn.render.resolution_y = size
    scn.render.resolution_percentage = 100
    scn.render.image_settings.file_format = 'PNG'
    scn.render.filepath = path
    scn.view_settings.view_transform = 'AgX'
    scn.view_settings.look = 'AgX - Punchy' if 'AgX - Punchy' in [l for l in ('AgX - Punchy',)] else 'None'
    bpy.ops.render.render(write_still=True)
    bpy.data.collections.remove(coll)
