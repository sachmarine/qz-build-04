# One-off: turn Blend Swap #19271 "Secret Agent" (Jonas Dichelle, CC-BY) into a clean game source for Hale:
# deform bones only, no particle hair (a mesh hair cap instead), simple glTF-friendly materials, 1.80 m tall, feet at z=0.
import bpy, bmesh, math
from mathutils import Vector, Matrix
bpy.ops.wm.open_mainfile(filepath='/tmp/agent/agent.blend')
D = bpy.data
rig = D.objects['rig']; body = D.objects['Cube']; cloth = D.objects['Cube.001']
eyes = [D.objects['eye.001'], D.objects['eye.002']]
if rig.animation_data: rig.animation_data_clear()
rig.data.pose_position = 'REST'
for pb in rig.pose.bones:
    pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
bpy.context.view_layer.update()

# --- eyes: freeze their current world shape (no mesh-deform cage), keep world transform
for e in eyes:
    for m in list(e.modifiers): e.modifiers.remove(m)
    mw = e.matrix_world.copy(); e.parent = None; e.matrix_world = mw

# --- meshes: drop particle hair + subsurf; keep the solidify on the clothes (applied); keep world transform
for o in (body, cloth):
    for m in list(o.modifiers):
        if m.type in ('PARTICLE_SYSTEM', 'SUBSURF'): o.modifiers.remove(m)
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
bpy.context.view_layer.objects.active = cloth
for m in list(cloth.modifiers):
    if m.type == 'SOLIDIFY':
        with bpy.context.temp_override(object=cloth, active_object=cloth):
            bpy.ops.object.modifier_apply(modifier=m.name)

# --- everything else goes
keep = {rig, body, cloth, *eyes}
for o in list(D.objects):
    if o not in keep: D.objects.remove(o, do_unlink=True)

# --- deform-only skeleton: each DEF bone hangs from its nearest DEF ancestor
deform = {b.name for b in rig.data.bones if b.use_deform}
anc = {}
for b in rig.data.bones:
    if b.name not in deform: continue
    p = b.parent
    while p and p.name not in deform: p = p.parent
    anc[b.name] = p.name if p else None
for pb in rig.pose.bones:
    for c in list(pb.constraints): pb.constraints.remove(c)
    pb.custom_shape = None
if rig.animation_data: rig.animation_data_clear()
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = rig.data.edit_bones
for b in list(eb):
    if b.name not in deform: eb.remove(b)
# Rigify's DEF bones hang from its control bones, not from each other: build the plain chain
P = {'DEF-spine': 'DEF-hips', 'DEF-chest': 'DEF-spine', 'DEF-neck': 'DEF-chest', 'DEF-head': 'DEF-neck'}
for s in ('L', 'R'):
    P.update({f'DEF-shoulder.{s}': 'DEF-chest', f'DEF-upper_arm.01.{s}': f'DEF-shoulder.{s}', f'DEF-upper_arm.02.{s}': f'DEF-upper_arm.01.{s}',
              f'DEF-forearm.01.{s}': f'DEF-upper_arm.02.{s}', f'DEF-forearm.02.{s}': f'DEF-forearm.01.{s}', f'DEF-hand.{s}': f'DEF-forearm.02.{s}',
              f'DEF-thigh.01.{s}': 'DEF-hips', f'DEF-thigh.02.{s}': f'DEF-thigh.01.{s}', f'DEF-shin.01.{s}': f'DEF-thigh.02.{s}',
              f'DEF-shin.02.{s}': f'DEF-shin.01.{s}', f'DEF-foot.{s}': f'DEF-shin.02.{s}', f'DEF-toe.{s}': f'DEF-foot.{s}'})
    for i in range(1, 5): P[f'DEF-palm.0{i}.{s}'] = f'DEF-hand.{s}'
    for f, palm in (('index', 1), ('middle', 2), ('ring', 3), ('pinky', 4), ('thumb', 1)):
        pre = f'DEF-f_{f}' if f != 'thumb' else 'DEF-thumb'
        P[f'{pre}.01.{s}.01'] = f'DEF-palm.0{palm}.{s}'
        P[f'{pre}.01.{s}.02'] = f'{pre}.01.{s}.01'
        P[f'{pre}.02.{s}'] = f'{pre}.01.{s}.02'
        P[f'{pre}.03.{s}'] = f'{pre}.02.{s}'
missing = [n for n in deform if n != 'DEF-hips' and n not in P]
print('unparented', missing)
for c, p in P.items():
    if c in eb and p in eb: eb[c].use_connect = False; eb[c].parent = eb[p]
bpy.ops.object.mode_set(mode='OBJECT')
rig.data.pose_position = 'POSE'
for k in list(rig.keys()): del rig[k]

# --- scale to 1.80 m, feet on the floor, centred
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in (body, cloth) for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
print('before', lo, hi)
f = 1.80 / (hi.z - lo.z)
off = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
T = Matrix.Scale(f, 4) @ Matrix.Translation(off)
for o in (body, cloth, *eyes, rig):
    o.matrix_world = T @ o.matrix_world
bpy.context.view_layer.update()
for o in (body, cloth, *eyes, rig):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
rig.name = 'HaleRig'; rig.data.name = 'HaleRig'
# skin the meshes to the new rig; the eyes ride on the head bone (as rigid parts of the skin)
for o in (body, cloth):
    for m in o.modifiers:
        if m.type == 'ARMATURE': m.object = rig
    o.parent = rig
for e in eyes:
    for g in list(e.vertex_groups): e.vertex_groups.remove(g)
    vg = e.vertex_groups.new(name='DEF-head'); vg.add(range(len(e.data.vertices)), 1.0, 'REPLACE')
    m = e.modifiers.new('Armature', 'ARMATURE'); m.object = rig; e.parent = rig
body.name = 'HaleBody'; cloth.name = 'HaleClothes'; eyes[0].name = 'HaleEyeL'; eyes[1].name = 'HaleEyeR'

# --- lighter: halve the body's polygons (weights and UVs survive)
if body.data.shape_keys: body.shape_key_clear()
dm = body.modifiers.new('Decimate', 'DECIMATE'); dm.ratio = 0.45
bpy.context.view_layer.objects.active = body
body.modifiers.move(len(body.modifiers) - 1, 0)
with bpy.context.temp_override(object=body, active_object=body):
    bpy.ops.object.modifier_apply(modifier='Decimate')

# --- a short hair cap from the scalp (the particle hair can't go into a game file)
H = rig.data.bones['DEF-head']; h0 = H.head_local.copy(); h1 = H.tail_local.copy(); ax = (h1 - h0); L = ax.length; ax.normalize()
gi = body.vertex_groups['DEF-head'].index
def headw(v):
    for g in v.groups:
        if g.group == gi: return g.weight
    return 0
bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
dl = bm.verts.layers.deform.active
cy = sum(v.co.y for v in bm.verts if v[dl].get(gi, 0) > 0.9) / max(1, sum(1 for v in bm.verts if v[dl].get(gi, 0) > 0.9))
def scalp(co):
    t = (co - h0).dot(ax) / L
    if co.y > cy + 0.012: return t > 0.3          # the back of the head
    if co.y > cy - 0.035: return t > 0.58         # the sides, above the ears
    return t > 0.84                               # the front: only above the hairline
faces = [fc for fc in bm.faces if all(v[dl].get(gi, 0) > 0.6 for v in fc.verts) and all(scalp(v.co) for v in fc.verts)]
hb = bmesh.new(); dl2 = hb.verts.layers.deform.verify(); vmap = {}
for fc in faces:
    vs = []
    for v in fc.verts:
        if v not in vmap:
            nv = hb.verts.new(v.co + v.normal * 0.006); nv[dl2][gi] = 1.0; vmap[v] = nv
        vs.append(vmap[v])
    try: hb.faces.new(vs)
    except ValueError: pass
print('hair faces', len(faces))
hme = D.meshes.new('HaleHair'); hb.to_mesh(hme); hair = D.objects.new('HaleHair', hme); bpy.context.scene.collection.objects.link(hair)
hair.vertex_groups.new(name='DEF-head')
# copy weights into the named group
for v in hme.vertices: hair.vertex_groups['DEF-head'].add([v.index], 1.0, 'REPLACE')
m = hair.modifiers.new('Armature', 'ARMATURE'); m.object = rig; hair.parent = rig
for p in hme.polygons: p.use_smooth = True
bm.free(); hb.free()

# --- simple game materials (base colour textures, plain colours), Hale's dark three-piece look
import numpy as np
def tinted(image, tint, name):
    # bake a colour multiply into a copy of the texture (glTF can't carry a multiply node)
    if image.size[0] > 1024: image.scale(1024, max(1, int(1024 * image.size[1] / image.size[0])))
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32); image.pixels.foreach_get(px); px = px.reshape(-1, 4)
    px[:, 0] *= tint[0]; px[:, 1] *= tint[1]; px[:, 2] *= tint[2]
    out = D.images.new(name, w, h); out.pixels.foreach_set(px.ravel()); out.pack()
    return out
def simple(name, color=None, image=None, rough=0.6, tint=None):
    if image is not None and tint is not None:
        image = tinted(image, tint, name + 'Tex'); tint = None
    m = D.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = rough
    if image:
        tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = image
        if tint:
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
            mx.inputs[7].default_value = (*tint, 1)
            nt.links.new(tx.outputs['Color'], mx.inputs[6]); nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
        else: nt.links.new(tx.outputs['Color'], bs.inputs['Base Color'])
    elif color: bs.inputs['Base Color'].default_value = (*color, 1)
    return m
def img(n):
    i = D.images.get(n); return i
skin = simple('HaleSkin', image=img('htex241.png'), rough=0.55, tint=(0.82, 0.78, 0.76))        # a little paler
hand = simple('HaleHands', image=img('HAND_C.jpg.002'), rough=0.55, tint=(0.82, 0.78, 0.76))
flesh = simple('HaleMouth', color=(0.35, 0.08, 0.09), rough=0.4)
hairm = simple('HaleHairMat', color=(0.035, 0.028, 0.024), rough=0.75)
suit = simple('HaleSuit', image=img('aidacloth14natural.jpg.002'), rough=0.85, tint=(0.16, 0.15, 0.165))
shirt = simple('HaleShirt', image=img('aidacloth14natural.jpg.002'), rough=0.8, tint=(0.82, 0.8, 0.76))
tie = simple('HaleTie', color=(0.18, 0.05, 0.12), rough=0.5)
shoe = simple('HaleShoes', color=(0.03, 0.022, 0.018), rough=0.35)
eyem = simple('HaleEye', image=img('green_eye_diff.jpg.004'), rough=0.15)
def assign(o, mats):
    for i, m in enumerate(mats): o.data.materials[i] = m
assign(body, [skin, hand, hairm, flesh])
assign(cloth, [suit, shirt, tie, shoe, shoe, shoe, shoe, shoe, shoe, shoe])
hme.materials.append(hairm)
for e in eyes:
    e.data.materials.clear(); e.data.materials.append(eyem)
for m in list(D.materials):
    if not m.name.startswith('Hale'): D.materials.remove(m)
keep_img = {'green_eye_diff.jpg.004'} | {m + 'Tex' for m in ('HaleSkin', 'HaleHands', 'HaleSuit', 'HaleShirt')}
for i in list(D.images):
    if i.name not in keep_img: D.images.remove(i)
for i in D.images:
    if i.size[0] > 1024: i.scale(1024, max(1, int(1024 * i.size[1] / i.size[0])))
    i.pack()
for b in (D.meshes, D.armatures, D.textures, D.node_groups, D.particles, D.actions, D.cameras, D.lights, D.worlds):
    for x in list(b):
        if x.users == 0: b.remove(x)
tris = 0
for o in (body, cloth, hair, *eyes):
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
print('tris', tris, 'bones', len(rig.data.bones), 'images', [(i.name, i.size[:]) for i in D.images])
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/game/blender/source/hale_src.blend', compress=True)
print('saved')
