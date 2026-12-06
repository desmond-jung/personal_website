"""Bakes the room as the page's camera sees it and writes what the page loads: room.glb and one picture for each group."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy,bmesh,math,numpy as np; from mathutils import Vector
from rend import gpu; from car_bl import H,bsdf,join
OUT=H+'/out'; os.makedirs(OUT,exist_ok=True); SP=int(os.environ.get('SP','768'))
s=gpu(SP); CAM=Vector((1.95,-4.15,2.08))
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera=cam; cam.location=CAM
cam.rotation_euler=(Vector((-.14,0,.92))-CAM).to_track_quat('-Z','Y').to_euler(); cam.data.sensor_fit='VERTICAL'; cam.data.angle=math.radians(34); s.cycles.sample_clamp_indirect=4
LIVE={'chrome','lampSteel'}; only=os.environ.get('ONLY','').split(',') if os.environ.get('ONLY') else None
# what stays live is taken out of its group by material
def part(o,names):
    """Splits the faces with these materials off into their own object."""
    idx={i for i,m in enumerate(o.data.materials) if m and m.name in names}
    if not idx: return None
    n=o.copy(); n.data=o.data.copy(); s.collection.objects.link(n)
    for ob,keep in ((n,True),(o,False)):
        bm=bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if (f.material_index in idx)!=keep],context='FACES'); bm.to_mesh(ob.data); bm.free()
    return n
groups={}
for o in list(bpy.data.objects):
    if o.type!='MESH': continue
    g=o.get('g','?')
    if o.name.split('.')[0]=='slab': g='slab'
    for m in o.data.materials:
        pass
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    o.data.uv_layers[0].name='UVMap'
    for l in list(o.data.uv_layers)[1:]: o.data.uv_layers.remove(l)
    groups.setdefault(g,[]).append(o)
for g in list(groups):
    if g in ('unseen','?'): continue
    if g=='out':   # already has its place
        for o in groups[g]: o.data=o.data.copy() if o.data.users>1 else o.data
    J=join(groups[g],g); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); groups[g]=J
a_=part(groups['furn'],LIVE); b_=part(groups['small'],LIVE); live=join([a_,b_],'live'); groups['live']=live
def unseen(o,margin=.12):
    """Drops the faces that point away from everywhere the camera goes."""
    eyes=[CAM+Vector(d) for d in ((-.9,0,0),(.9,0,0),(0,.8,0),(0,0,.7),(0,0,-.7),(0,-.3,0))]+[Vector(p) for p in ((-.75,-.75,1.35),(.1,-2.4,1.9),(-.5,-1.6,1.7),(0,-.6,1.1),(-.75,-1.1,1.7),(.5,-2.9,2.2),(-.37,-2.1,2.1),(.38,-.9,1.35),(3.0,-1.5,2.6),(2.7,.2,2.5),(1.8,1.1,2.1),(.8,1.0,1.6),(.3,.6,1.3))]
    bm=bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); dead=[]
    for f in bm.faces:
        c=f.calc_center_median()
        if all(f.normal.dot((e-c).normalized())<-margin for e in eyes): dead.append(f)
    print('DROP',o.name,len(dead),'of',len(bm.faces)); bmesh.ops.delete(bm,geom=dead,context='FACES'); bm.to_mesh(o.data); bm.free()
def inward(o):
    """Turns the walls to face the middle of the room."""
    bm=bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    for f in bm.faces:
        if f.normal.dot(Vector((.6,-1.6,1.8))-f.calc_center_median())<0: f.normal_flip()
    bm.to_mesh(o.data); bm.free()
SIZE={'back':(3072,1476),'left':(2896,1340),'rest':(1536,1536),'floor':(3072,3320),'drive':(2048,1536),'soft':(2048,2048),'furn':(3072,3072),'small':(2048,2048),'sky':(2560,842),'out':(1024,1024)}
PACKED=('soft','furn','small','out','car','rest')
full=[]   # the whole shapes stay for light and reflections; what the page gets is a copy lying on them
for g,(W,Hh) in SIZE.items():
    if only and g not in only: continue
    o=groups[g]; o.hide_render=False
    if g in PACKED: 
        src=o.copy(); src.data=o.data.copy(); s.collection.objects.link(src); src.name=g+'_full'; unseen(o) if g!='rest' else inward(o)
        src.hide_render=False; o.visible_camera=o.visible_diffuse=o.visible_glossy=o.visible_shadow=o.visible_transmission=False
    uv=o.data.uv_layers.new(name='Bake'); o.data.uv_layers.active=uv
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    if g in PACKED:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60 if g!='soft' else 75),island_margin=.0012 if g=='furn' else .002,area_weight=0,correct_aspect=True,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
        if g=='furn':    # what's looked at closely gets more of the picture
            pass
    else:
        a=np.empty(len(o.data.loops)*2,'f4'); o.data.uv_layers['UVMap'].data.foreach_get('uv',a); a=a.reshape(-1,2); a=(a-a.min(0))/(a.max(0)-a.min(0)); o.data.uv_layers['Bake'].data.foreach_set('uv',a.ravel())
    im=bpy.data.images.new('bake_'+g,W,Hh,float_buffer=True,alpha=False)
    for m in o.data.materials:
        nt=m.node_tree; t=nt.nodes.new('ShaderNodeTexImage'); t.image=im; nt.nodes.active=t; t.select=True
        for n in nt.nodes:     # other pictures keep using the first uv map
            if n.type=='TEX_IMAGE' and n is not t and not n.inputs[0].is_linked: u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map='UVMap'; nt.links.new(u.outputs[0],n.inputs[0])
    b=s.render.bake; b.view_from='ACTIVE_CAMERA'; b.margin=6; b.use_selected_to_active=False; b.use_clear=True
    b.use_pass_direct=b.use_pass_indirect=b.use_pass_diffuse=b.use_pass_glossy=b.use_pass_transmission=b.use_pass_emit=True
    if g in PACKED: src.hide_render=True; o.visible_camera=o.visible_diffuse=o.visible_glossy=o.visible_shadow=o.visible_transmission=True
    bpy.ops.object.bake(type='COMBINED')
    a=np.empty(W*Hh*4,'f4'); im.pixels.foreach_get(a); np.save(f'{OUT}/{g}.npy',a.reshape(Hh,W,4)[::-1,:,:3].astype('f2')); print('BAKED',g)
    if g in PACKED: src.hide_render=False; o.visible_camera=o.visible_diffuse=o.visible_glossy=o.visible_shadow=o.visible_transmission=False
    s.render.image_settings.file_format='PNG'; im.save_render(f'{OUT}/{g}.png',scene=s)
# the car is far off and only ever seen from about one side, so it gets a photograph of itself, taken from where we stand
if not only or 'car' in only:
    from bpy_extras.object_utils import world_to_camera_view as see
    o=groups['car']; full=o.copy(); full.data=o.data.copy(); s.collection.objects.link(full); unseen(o,.02); o.hide_render=True
    C=[full.matrix_world@v.co for v in full.data.vertices]; mid=sum(C,Vector())/len(C); pc=cam.copy(); pc.data=cam.data.copy(); s.collection.objects.link(pc); s.camera=pc
    pc.rotation_euler=(mid-CAM).to_track_quat('-Z','Y').to_euler(); s.render.resolution_x,s.render.resolution_y=2048,1024; pc.data.sensor_fit='HORIZONTAL'; bpy.context.view_layer.update()
    for _ in range(3):
        P=[see(s,pc,c) for c in C]; w=max(max(abs(p.x-.5) for p in P)*2,max(abs(p.y-.5) for p in P)*2)*1.03; pc.data.angle=2*math.atan(math.tan(pc.data.angle/2)*w); bpy.context.view_layer.update()
    vis={q:q.visible_camera for q in bpy.data.objects}
    for q in bpy.data.objects: q.visible_camera=q is full
    s.render.film_transparent=True; s.render.image_settings.color_mode='RGBA'; s.cycles.samples=SP; s.render.filepath=OUT+'/car_raw.png'; bpy.ops.render.render(write_still=True); s.render.film_transparent=False
    for q,v in vis.items(): q.visible_camera=v
    uv=o.data.uv_layers.new(name='Bake'); co=[see(s,pc,o.matrix_world@v.co) for v in o.data.vertices]
    for l in o.data.loops: uv.data[l.index].uv=(co[l.vertex_index].x,co[l.vertex_index].y)
    full.hide_render=False; SIZE['car']=(2048,1024); s.camera=cam; print('PHOTO car')
# the page's model: the baked uv map only, and nothing but names for materials
for g,o in groups.items():
    if g in ('unseen','?') : continue
    if g in SIZE:
        if 'Bake' not in o.data.uv_layers: continue
        o.data.uv_layers.remove(o.data.uv_layers['UVMap']); o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new('baked_'+g))
    o.hide_render=False
bpy.ops.object.select_all(action='DESELECT'); n=0
for g,o in groups.items():
    if g in ('unseen','?'): continue
    o.select_set(True); t=sum(len(p.vertices)-2 for p in o.data.polygons); n+=t; print('TRIS',g,t)
print('TRIS all',n)
bpy.ops.export_scene.gltf(filepath=OUT+'/room.glb',use_selection=True,export_format='GLB',export_image_format='NONE',export_draco_mesh_compression_enable=True,export_draco_mesh_compression_level=7,export_draco_position_quantization=14,export_draco_texcoord_quantization=14,export_draco_normal_quantization=9,export_normals=True,export_apply=False)
print('LAMP',list(s.get('lamp',[])))
