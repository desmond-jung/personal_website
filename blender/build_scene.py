"""Builds the desk scene, renders the background and exports the 3D laptop.

Run headless (from the project root):
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P blender/build_scene.py

Outputs:
    assets/desk.jpg          background render (laptop hidden)
    assets/laptop.glb        laptop (base + hinged lid) + camera + shadow catcher
    assets/scene.json        render size + sun direction for the web lighting
    blender/desk_scene.blend the scene, for further editing
"""
import bpy, bmesh, math, random, os, json
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
os.makedirs(ASSETS, exist_ok=True)
RES_X, RES_Y = 2560, 1440
SAMPLES = int(os.environ.get("DESK_SAMPLES", "384"))

# ---------------------------------------------------------------- reset
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def coll(name):
    c = bpy.data.collections.new(name); sc.collection.children.link(c); return c
ROOM, PROPS, LAP = coll("Room"), coll("Props"), coll("Laptop")

def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")

def mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = bsdf(m)
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m

def put(o, col, m=None):
    for c in list(o.users_collection): c.objects.unlink(o)
    col.objects.link(o)
    if m: o.data.materials.append(m)
    return o

def smooth(o):
    for p in o.data.polygons: p.use_smooth = True

def box(name, size, loc, material, col, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = put(bpy.context.object, col, material); o.name = name; o.scale = size
    if bevel:
        md = o.modifiers.new("Bevel", "BEVEL"); md.width = bevel; md.segments = 3
    return o

# ---------------------------------------------------------------- room + desk
wood = bpy.data.materials.new("Wood"); wood.use_nodes = True
nt = wood.node_tree; b = bsdf(wood)
tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping")
mp.inputs["Scale"].default_value = (1.0, 14.0, 1.0)
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 3.0; noise.inputs["Detail"].default_value = 8; noise.inputs["Distortion"].default_value = 2.5
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (0.13, 0.065, 0.03, 1)
ramp.color_ramp.elements[1].color = (0.30, 0.16, 0.08, 1)
nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"]); nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
b.inputs["Roughness"].default_value = 0.42
try: b.inputs["Coat Weight"].default_value = 0.25
except KeyError: pass

wall = mat("Wall", (0.62, 0.58, 0.52), 0.9)
floor = mat("Floor", (0.30, 0.24, 0.20), 0.6)
black = mat("BlackMetal", (0.02, 0.02, 0.02), 0.35, 1.0)

Z = 0.75  # desk surface height
box("Floor", (6, 6, 0.02), (0, 0, -0.01), floor, ROOM)
box("BackWall", (6, 0.1, 3), (0, 0.75, 1.5), wall, ROOM)
box("DeskTop", (1.6, 0.8, 0.04), (0, 0.25, Z - 0.02), wood, ROOM, bevel=0.004)
for x in (-0.76, 0.76):
    for y in (-0.11, 0.61):
        box("DeskLeg", (0.04, 0.04, Z - 0.04), (x, y, (Z - 0.04) / 2), black, ROOM, bevel=0.003)

# ---------------------------------------------------------------- props
random.seed(4)
cer = mat("Ceramic", (0.85, 0.42, 0.28), 0.25)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.042, depth=0.095, location=(-0.40, 0.12, Z + 0.0475))
mug = put(bpy.context.object, PROPS, cer); mug.name = "Mug"; smooth(mug)
bm = bmesh.new(); bm.from_mesh(mug.data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > 0.9], context='FACES')
bm.to_mesh(mug.data); bm.free()
mug.modifiers.new("Solid", "SOLIDIFY").thickness = 0.004
bv = mug.modifiers.new("Bev", "BEVEL"); bv.width = 0.0015; bv.segments = 2
bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.006, location=(-0.446, 0.12, Z + 0.05), rotation=(math.radians(90), 0, 0))
smooth(put(bpy.context.object, PROPS, cer))
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.038, depth=0.002, location=(-0.40, 0.12, Z + 0.082))
put(bpy.context.object, PROPS, mat("Coffee", (0.05, 0.02, 0.01), 0.05))

z = Z
for i, c in enumerate([(0.12, 0.20, 0.32), (0.55, 0.47, 0.36), (0.18, 0.30, 0.22), (0.62, 0.18, 0.14)]):
    t = 0.025 + random.random() * 0.015
    bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.58 + random.uniform(-0.01, 0.01), 0.45, z + t / 2),
                                    rotation=(0, 0, math.radians(random.uniform(-12, 12))))
    o = put(bpy.context.object, PROPS, mat(f"Book{i}", c, 0.6)); o.scale = (0.20 - i * 0.012, 0.27 - i * 0.01, t)
    bv = o.modifiers.new("B", "BEVEL"); bv.width = 0.002; bv.segments = 2
    z += t

bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.065, depth=0.13, location=(0.58, 0.46, Z + 0.065))
po = put(bpy.context.object, PROPS, mat("Pot", (0.88, 0.86, 0.82), 0.35)); smooth(po)
bv = po.modifiers.new("B", "BEVEL"); bv.width = 0.004; bv.segments = 3
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.06, depth=0.004, location=(0.58, 0.46, Z + 0.125))
put(bpy.context.object, PROPS, mat("Soil", (0.06, 0.04, 0.03), 0.9))
leaf = mat("Leaf", (0.07, 0.22, 0.06), 0.45)
for i in range(16):
    a = i / 16 * math.tau + random.uniform(-0.2, 0.2)
    tilt = math.radians(random.uniform(15, 55)); L = random.uniform(0.13, 0.22)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1)
    lf = put(bpy.context.object, PROPS, leaf); smooth(lf); lf.scale = (0.022, 0.004, L / 2)
    d = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
    lf.location = Vector((0.58, 0.46, Z + 0.125)) + d * (L / 2)
    lf.rotation_mode = 'QUATERNION'; lf.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)

bpy.ops.mesh.primitive_cube_add(size=1, location=(0.38, 0.06, Z + 0.006), rotation=(0, 0, math.radians(14)))
nb = put(bpy.context.object, PROPS, mat("Notebook", (0.10, 0.10, 0.11), 0.6)); nb.scale = (0.15, 0.21, 0.012)
bv = nb.modifiers.new("B", "BEVEL"); bv.width = 0.003; bv.segments = 3
bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.0045, depth=0.14, location=(0.47, 0.07, Z + 0.0045),
                                    rotation=(math.radians(90), 0, math.radians(8)))
put(bpy.context.object, PROPS, mat("Pen", (0.75, 0.62, 0.32), 0.25, 1.0))

frame = mat("Frame", (0.03, 0.03, 0.03), 0.4)
for x, zc, w, h, c in [(-0.36, 1.13, 0.30, 0.36, (0.85, 0.55, 0.35)), (0.30, 1.10, 0.24, 0.24, (0.30, 0.42, 0.55))]:
    box("Frame", (w, 0.025, h), (x, 0.69, zc), frame, PROPS)
    art = bpy.data.materials.new("Art"); art.use_nodes = True; nt = art.node_tree; b = bsdf(art)
    g = nt.nodes.new("ShaderNodeTexGradient"); g.gradient_type = 'SPHERICAL'
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.6, 1.6, 1.6)
    rp = nt.nodes.new("ShaderNodeValToRGB")
    rp.color_ramp.elements[0].color = (0.95, 0.92, 0.86, 1); rp.color_ramp.elements[1].color = (*c, 1)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs["Vector"], g.inputs["Vector"])
    nt.links.new(g.outputs["Fac"], rp.inputs["Fac"]); nt.links.new(rp.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.8
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, 0.676, zc), rotation=(math.radians(90), 0, 0))
    a = put(bpy.context.object, PROPS, art); a.scale = (w - 0.04, h - 0.04, 1)

# ---------------------------------------------------------------- laptop
def rr_mesh(name, w, d, h, r, z0=0.0, y0=0.0, edge=0.0, seg=12):
    """Rounded-rectangle slab, optionally with rounded top/bottom edges."""
    pts = []
    for cx, cy, a0 in [(w/2-r, d/2-r, 0), (-w/2+r, d/2-r, 90), (-w/2+r, -d/2+r, 180), (w/2-r, -d/2+r, 270)]:
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    bm = bmesh.new()
    def ring(zz, inset):
        out = []
        for x, y in pts:
            if inset:
                cx = max(-w/2+r, min(w/2-r, x)); cy = max(-d/2+r, min(d/2-r, y))
                nx, ny = x - cx, y - cy; L = math.hypot(nx, ny) or 1
                x, y = x - nx / L * inset, y - ny / L * inset
            out.append(bm.verts.new((x, y + y0, zz)))
        return out
    if edge > 0:
        n = 3
        levels = [(z0 + edge - edge * math.cos(math.radians(90*i/n)), edge - edge * math.sin(math.radians(90*i/n))) for i in range(n + 1)]
        levels += [(z0 + h - edge + edge * math.sin(math.radians(90*i/n)), edge - edge * math.cos(math.radians(90*i/n))) for i in range(n + 1)]
    else:
        levels = [(z0, 0.0), (z0 + h, 0.0)]
    rings = [ring(zz, ins) for zz, ins in levels]
    N = len(pts)
    for ra, rb in zip(rings, rings[1:]):
        if all((ra[i].co - rb[i].co).length < 1e-9 for i in range(N)): continue
        for i in range(N):
            j = (i + 1) % N
            bm.faces.new((ra[i], ra[j], rb[j], rb[i]))
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bm.normal_update()
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(40): e.smooth = False
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return me

def slab(name, material, *args, **kw):
    o = bpy.data.objects.new(name, rr_mesh(name, *args, **kw)); LAP.objects.link(o)
    o.data.materials.append(material); return o

alu = mat("Aluminum", (0.80, 0.80, 0.81), 0.32, 1.0)
keym = mat("Keys", (0.035, 0.035, 0.038), 0.45)
wellm = mat("KeyWell", (0.004, 0.004, 0.005), 0.7)
padm = mat("Trackpad", (0.72, 0.72, 0.73), 0.22, 1.0)
bezm = mat("Bezel", (0.005, 0.005, 0.006), 0.15)
scrm = mat("Screen", (0.0, 0.0, 0.0), 0.08, 0.0, emit=(0.20, 0.32, 0.60), strength=1.6)
hingem = mat("Hinge", (0.03, 0.03, 0.035), 0.4, 0.6)

W, D, BH, LH = 0.3126, 0.2212, 0.0098, 0.0058   # 14" MacBook Pro-ish footprint
base = slab("LaptopBase", alu, W, D, BH, 0.011, 0, 0, 0.0018)
parts = [
    slab("KeyWell", wellm, 0.268, 0.112, 0.0004, 0.004, BH - 0.0002, 0.040),
    slab("Trackpad", padm, 0.150, 0.090, 0.0003, 0.006, BH - 0.0001, -0.054),
    slab("HingeBar", hingem, 0.22, 0.007, 0.006, 0.003, BH - 0.004, D / 2 - 0.004),
]
kw_, gap, cols, rows = 0.0158, 0.0032, 14, 6
keys = slab("Keys", keym, kw_, kw_, 0.0007, 0.0022, BH + 0.0001, 0, 0.0002, seg=3)
keys.location = (-((cols - 1) * (kw_ + gap)) / 2, 0.040 + 0.056 - 0.006 - kw_ / 2 - (rows - 1) * (kw_ + gap), 0)
for nm, cnt, off in (("ArrX", cols, (kw_ + gap, 0, 0)), ("ArrY", rows, (0, kw_ + gap, 0))):
    a = keys.modifiers.new(nm, "ARRAY"); a.count = cnt
    a.use_relative_offset = False; a.use_constant_offset = True; a.constant_offset_displace = off
parts.append(keys)
for p in parts: p.parent = base

# lid modelled closed (lying over the base), origin on the hinge axis
lid = slab("LaptopLid", alu, W, D, LH, 0.011, 0, -D / 2, 0.0016)
bez = slab("Bezel", bezm, W - 0.003, D - 0.003, 0.0003, 0.0098, -0.0003, -D / 2)
scr = slab("Screen", scrm, W - 0.016, D - 0.020, 0.0002, 0.004, -0.00045, -D / 2 - 0.002)
bez.parent = lid; scr.parent = lid; lid.parent = base
lid.location = (0, D / 2, BH + 0.0014)
lid.rotation_euler = (math.radians(-112), 0, 0)   # open pose (closed = 0)

# planar UVs on the screen so the web page can draw on it
bm = bmesh.new(); bm.from_mesh(scr.data); uv = bm.loops.layers.uv.new("UVMap")
xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]
for f in bm.faces:
    for l in f.loops:
        l[uv].uv = ((l.vert.co.x - min(xs)) / (max(xs) - min(xs)), (l.vert.co.y - min(ys)) / (max(ys) - min(ys)))
bm.to_mesh(scr.data); bm.free()

base.location = (0.0, 0.20, Z)
base.rotation_euler = (0, 0, math.radians(-8))

# invisible desk plane the web page uses to catch the laptop's live shadow
bpy.ops.mesh.primitive_plane_add(size=1, location=(0.0, 0.25, Z + 0.0002))
catcher = put(bpy.context.object, LAP); catcher.name = "ShadowCatcher"; catcher.scale = (1.6, 0.8, 1)

for o in LAP.all_objects: o.hide_render = True   # laptop is drawn live on the web, not in the render

# ---------------------------------------------------------------- camera + light
cd = bpy.data.cameras.new("Camera"); cd.lens = 35; cd.sensor_width = 36
cam = bpy.data.objects.new("Camera", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0.05, -0.78, 1.22)
cam.rotation_euler = (Vector((0.0, 0.25, 0.86)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

# portrait camera for phones: closer, a little higher, laptop fills most of the width
cdp = bpy.data.cameras.new("CameraPortrait"); cdp.lens = 30; cdp.sensor_width = 36
camp = bpy.data.objects.new("CameraPortrait", cdp); sc.collection.objects.link(camp)
camp.location = (0.02, -0.50, 1.20)
camp.rotation_euler = (Vector((0.0, 0.20, 0.82)) - camp.location).to_track_quat('-Z', 'Y').to_euler()

sun_dir = Vector((0.75, 0.45, -0.5)).normalized()       # direction light travels
sd = bpy.data.lights.new("Sun", "SUN"); sd.energy = 4.5; sd.angle = math.radians(1.5); sd.color = (1.0, 0.88, 0.74)
sun = bpy.data.objects.new("Sun", sd); sc.collection.objects.link(sun)
sun.rotation_euler = (-sun_dir).to_track_quat('Z', 'Y').to_euler()
ad = bpy.data.lights.new("Fill", "AREA"); ad.energy = 25; ad.size = 1.5; ad.color = (0.80, 0.88, 1.0)
fill = bpy.data.objects.new("Fill", ad); sc.collection.objects.link(fill); fill.location = (0.9, -1.2, 1.8)
fill.rotation_euler = (Vector((0, 0.3, 0.8)) - fill.location).to_track_quat('-Z', 'Y').to_euler()

world = bpy.data.worlds.new("World"); sc.world = world; world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.55, 0.6, 0.7, 1); bg.inputs[1].default_value = 0.18

# ---------------------------------------------------------------- render settings
sc.render.engine = 'CYCLES'
try:
    cp = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA'):
        try:
            cp.compute_device_type = t; cp.get_devices(); break
        except TypeError:
            continue
    for dev in cp.devices: dev.use = dev.type != 'CPU'
    sc.cycles.device = 'GPU'
except Exception as e:
    print("GPU setup failed, using CPU:", e)
sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
PCT = int(os.environ.get("DESK_PCT", "100"))
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RES_X, RES_Y, PCT
try:
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
except TypeError as e:
    print("color management:", e)
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 88

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "blender", "desk_scene.blend"))

# ---------------------------------------------------------------- export laptop + camera
bpy.ops.object.select_all(action='DESELECT')
for o in list(LAP.all_objects) + [cam, camp]: o.select_set(True)
bpy.context.view_layer.objects.active = base
bpy.ops.export_scene.gltf(filepath=os.path.join(ASSETS, "laptop.glb"), export_format='GLB',
                          use_selection=True, export_apply=True, export_cameras=True, export_yup=True)

def vfov(camobj, rx, ry):
    """Vertical field of view (degrees) Blender actually renders with at rx x ry."""
    c = camobj.data
    fit = c.sensor_fit if c.sensor_fit != 'AUTO' else ('HORIZONTAL' if rx >= ry else 'VERTICAL')
    if fit == 'HORIZONTAL':
        h = 2 * math.atan(c.sensor_width / 2 / c.lens)
        return math.degrees(2 * math.atan(math.tan(h / 2) * ry / rx))
    sensor = c.sensor_width if c.sensor_fit == 'AUTO' else c.sensor_height
    return math.degrees(2 * math.atan(sensor / 2 / c.lens))

# sun direction in three.js (Y-up) coordinates: (x, z, -y)
with open(os.path.join(ASSETS, "scene.json"), "w") as f:
    json.dump({"views": {
                   "landscape": {"image": "desk.jpg", "width": RES_X, "height": RES_Y, "camera": "Camera",
                                 "fov": vfov(cam, RES_X, RES_Y)},
                   "portrait": {"image": "desk_portrait.jpg", "width": RES_Y, "height": RES_X, "camera": "CameraPortrait",
                                "fov": vfov(camp, RES_Y, RES_X)}},
               "sunDirection": [sun_dir.x, sun_dir.z, -sun_dir.y],
               "sunColor": list(sd.color), "lidOpenDegrees": 112}, f, indent=2)

# ---------------------------------------------------------------- render
if os.environ.get("DESK_SKIP_RENDER") != "1":
    for camera, (rx, ry), name in ((cam, (RES_X, RES_Y), "desk.jpg"), (camp, (RES_Y, RES_X), "desk_portrait.jpg")):
        if os.environ.get("DESK_ONLY") and os.environ["DESK_ONLY"] != name: continue
        sc.camera = camera
        sc.render.resolution_x, sc.render.resolution_y = rx, ry
        sc.render.filepath = os.path.join(ASSETS, name)
        bpy.ops.render.render(write_still=True)
    sc.camera = cam
print("DONE")
