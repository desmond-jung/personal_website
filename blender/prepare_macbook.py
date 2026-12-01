"""Converts the Sketchfab MacBook Pro M3 16" model into assets/macbook.glb for the site.

Model: "MacBook Pro M3 Space Black 16" Free" by EV_car2013, CC-BY-4.0
https://sketchfab.com/3d-models/macbook-pro-m3-space-black-16-free-6b46aa09dc4d4e90a79ea06f1d0aa719

Run (from the project root):
    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -P blender/prepare_macbook.py -- <path to scene.gltf>

Adds named helpers the web page relies on:
    LaptopBase / LaptopLid   the two halves (lid is already open in the source model)
    Display                  the original screen mesh (hidden on the web, replaced by a live canvas)
    ScreenFrame              empty at the display centre: X right, Y up the screen, Z out of the screen;
                             custom props width / height (metres)
    HeadphoneJack            empty at the jack on the left side, X pointing out of the laptop
"""
import bpy, sys, os
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else \
    r"C:/Users/djmon/Downloads/macbook_pro_m3_space_black_16_free/scene.gltf"
MAX_TEX = 2048

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

base = bpy.data.objects["JHXSPAhIxdKpDCS"]; base.name = "LaptopBase"
lid = bpy.data.objects["ctmNimOYaZdxEUt"]; lid.name = "LaptopLid"
display = bpy.data.objects["eVdSUYIqmtLvNwc"]; display.name = "Display"

# ---------------------------------------------------------------- screen frame
mw = display.matrix_world
verts = [mw @ v.co for v in display.data.vertices]
centre = sum(verts, Vector()) / len(verts)
normal = Vector()
for p in display.data.polygons:
    normal += (mw.to_3x3() @ p.normal) * p.area
normal.normalize()
if normal.y > 0: normal = -normal              # face the front of the laptop (-Y)
x_axis = Vector((1, 0, 0))
up = normal.cross(x_axis).normalized()
if up.z < 0: up = -up
x_axis = up.cross(normal).normalized()
width = max(v.dot(x_axis) for v in verts) - min(v.dot(x_axis) for v in verts)
height = max(v.dot(up) for v in verts) - min(v.dot(up) for v in verts)
frame = bpy.data.objects.new("ScreenFrame", None)
bpy.context.scene.collection.objects.link(frame)
rot = Matrix((x_axis, up, normal)).transposed().to_4x4()
# sit just in front of whatever is frontmost over the display (display mesh or its black glass)
front = 0.0
for o in (display, bpy.data.objects["KiqAGoiMITVbhxa"]):
    for v in o.data.vertices:
        w = o.matrix_world @ v.co
        if abs((w - centre).dot(x_axis)) < width * 0.45 and abs((w - centre).dot(up)) < height * 0.45:
            front = max(front, (w - centre).dot(normal))
frame.matrix_world = Matrix.Translation(centre + normal * (front + 0.00015)) @ rot
frame.parent = lid
frame.matrix_parent_inverse = lid.matrix_world.inverted()
frame["width"] = width
frame["height"] = height
print(f"screen {width:.4f} x {height:.4f} m, normal {tuple(round(c, 3) for c in normal)}")

# ---------------------------------------------------------------- headphone jack (left side)
jack_mesh = bpy.data.objects["eAImcjAPuIvzZaT"]
jc = sum((jack_mesh.matrix_world @ Vector(c) for c in jack_mesh.bound_box), Vector()) / 8
side_x = min((base.matrix_world @ Vector(c)).x for o in base.children_recursive if o.type == 'MESH' for c in o.bound_box)
jack = bpy.data.objects.new("HeadphoneJack", None)
bpy.context.scene.collection.objects.link(jack)
jack.matrix_world = Matrix.Translation((side_x, jc.y, jc.z)) @ Matrix.Rotation(3.14159265, 4, 'Z')   # +X points out (-world X)
jack.parent = base
jack.matrix_parent_inverse = base.matrix_world.inverted()
print("jack at", tuple(round(c, 4) for c in (side_x, jc.y, jc.z)))

# ---------------------------------------------------------------- shrink textures
for img in bpy.data.images:
    if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
        s = MAX_TEX / max(img.size)
        img.scale(int(img.size[0] * s), int(img.size[1] * s))

# ---------------------------------------------------------------- export
kw = dict(filepath=os.path.join(ROOT, "assets", "macbook.glb"), export_format='GLB',
          export_extras=True, export_yup=True, export_apply=True,
          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7)
try:
    bpy.ops.export_scene.gltf(**kw, export_image_format='WEBP')
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("DONE", os.path.getsize(kw["filepath"]) // 1024, "KB")
