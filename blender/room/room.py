"""The whole room: shell, driveway, what stands in it, and its light. Leaves room.blend and a picture from the page's camera."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy,bmesh,math,random; from mathutils import Vector,Matrix,noise
bpy.ops.wm.read_factory_settings(use_empty=True)
from rend import gpu; from furn import *; from car_bl import build_car
XL,YB,H_=-3.10,2.30,3.6                         # left wall, back wall, height
OX0,OX1,OZ=-2.02,.86,2.46                      # the garage opening
TX,TY,TW,TD=.33,.02,2.66,1.34                  # table: centre and size (its top is at .80; what's on it is placed by DESK in room.js)
s=gpu(160); G={}                               # groups by how they're baked
def grp(n,os_):
    for o in (os_ if isinstance(os_,list) else [os_]): o['g']=n
    return os_
def textured(name,tex,size,tint=1,rough=1,bump=1,dark=0,metal=0):
    """A photographed surface `size` metres across, laid by position."""
    m=mat(name); nt=m.node_tree; b=bsdf(m); L=nt.links.new; uv=nt.nodes.new('ShaderNodeUVMap'); uv.uv_map='UVMap'; mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/size,)*3; L(uv.outputs[0],mp.inputs[0])
    d=img(m,f'tex/{tex}_Diffuse.jpg'); L(mp.outputs[0],d.inputs[0]); x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*(tint if isinstance(tint,tuple) else (tint,)*3),1); L(d.outputs[0],x.inputs[6]); L(x.outputs[2],b.inputs['Base Color'])
    r=img(m,f'tex/{tex}_Rough.jpg',None,True); L(mp.outputs[0],r.inputs[0]); q=nt.nodes.new('ShaderNodeMath'); q.operation='MULTIPLY'; q.inputs[1].default_value=rough; L(r.outputs[0],q.inputs[0]); L(q.outputs[0],b.inputs['Roughness'])
    n=img(m,f'tex/{tex}_nor_gl.jpg',None,True); L(mp.outputs[0],n.inputs[0]); nm=nt.nodes.new('ShaderNodeNormalMap'); nm.uv_map='UVMap'; nm.inputs['Strength'].default_value=bump; L(n.outputs[0],nm.inputs['Color']); L(nm.outputs[0],b.inputs['Normal'])
    return m
def cast(name,tex,size,tint,rough=1,bump=.3):
    """A photographed surface wrapped onto a block by its position (no UVs needed), with its relief as bump."""
    m=mat(name); nt=m.node_tree; b=bsdf(m); L=nt.links.new; tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/size,)*3; L(tc.outputs['Object'],mp.inputs[0])
    def pic(k,data):
        t=img(m,f'tex/{tex}_{k}.jpg',None,data); t.projection='BOX'; t.projection_blend=.25; L(mp.outputs[0],t.inputs[0]); return t
    x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*tint,1); L(pic('Diffuse',False).outputs[0],x.inputs[6]); L(x.outputs[2],b.inputs['Base Color'])
    q=nt.nodes.new('ShaderNodeMath'); q.operation='MULTIPLY'; q.inputs[1].default_value=rough; L(pic('Rough',True).outputs[0],q.inputs[0]); L(q.outputs[0],b.inputs['Roughness'])
    bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.004; L(pic('Displacement',True).outputs[0],bp.inputs['Height']); L(bp.outputs[0],b.inputs['Normal'])
    return m
def panel(name,o,u,v,m,cut=None):
    """A flat rectangle from o along u and v (metres), uv in metres, with an optional rectangular hole (u0,u1,v1) standing on its lower edge."""
    o,u,v=Vector(o),Vector(u),Vector(v); U,V=u.length,v.length; R=[(0,U,0,V)]
    if cut: a,b,c=cut; R=[(0,a,0,V),(a,b,c,V),(b,U,0,V)]
    bm=bmesh.new(); l=bm.loops.layers.uv.new('UVMap')
    for a,b,c,d in R:
        f=bm.faces.new([bm.verts.new(o+u*(p/U)+v*(q/V)) for p,q in ((a,c),(b,c),(b,d),(a,d))])
        for lp,(p,q) in zip(f.loops,((a,c),(b,c),(b,d),(a,d))): lp[l].uv=(p,q)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return obj(name,me,m)

wall=textured('wall','brushed_concrete',2.1,(.62,.60,.56),1,1.6); floor=textured('floor','concrete_floor_worn_001',2.6,(.95,.97,1.0),.85,.6); drive=textured('drive','brushed_concrete',3.0,(1.15,1.12,1.06),1,.8)
grp('back',panel('back',(XL,YB,0),(7.5,0,0),(0,0,H_),wall,(OX0-XL,OX1-XL,OZ)))
grp('left',panel('left',(XL,-5.5,0),(0,YB+5.5,0),(0,0,H_),wall))
grp('floor',panel('floor',(XL,-5.5,0),(7.5,0,0),(0,YB+5.5+.30,0),floor))
grp('drive',panel('drive',(-9,YB+.30,-.02),(15,0,0),(0,11.2,-.25),drive))
# the rest of the room, behind where we stand: only seen as the camera swings round the table
ceil=textured('ceil','brushed_concrete',2.1,(.30,.29,.28),1,1)
for i,(a,m) in enumerate([(((XL,-5.5,H_),(7.5,0,0),(0,YB+5.5,0)),ceil),(((XL+7.5,-5.5,0),(0,YB+5.5,0),(0,0,H_)),wall),(((XL,-5.5,0),(7.5,0,0),(0,0,H_)),wall)]): grp('rest',panel('rest%d'%i,*a,m))
# the opening: thickness of the wall, steel angle, tracks, the door rolled up, a drain along the sill
st=mat('paintedSteel',(.030,.031,.034),.45,.4); T=.30; shell=[]
for x in (OX0,OX1): shell.append(panel('jamb',(x,YB,0),(0,T,0),(0,0,OZ),wall))
shell.append(panel('head',(OX0,YB,OZ),(OX1-OX0,0,0),(0,T,0),wall)); grp('furn',shell)
met=[]
for x,sx in ((OX0,1),(OX1,-1)):
    met+=[box('angle',(.07,.008,OZ),(x-sx*.029,YB-.004,OZ/2),st),box('angle2',(.008,.10,OZ),(x+sx*.004,YB+.05,OZ/2),st)]
    met.append(tube('track',fillet([(x-sx*.095,YB-.055,.02),(x-sx*.095,YB-.055,OZ+.36),(x-sx*.095,YB-2.9,OZ+.40)],.34,14),.016,galv(),12))
    for z in (.25,.95,1.65,2.35): met.append(box('bracket',(.05,.055,.04),(x-sx*.095,YB-.0275,z),galv(),.002))
met.append(box('angleT',(OX1-OX0+.14,.008,.07),((OX0+OX1)/2,YB-.004,OZ+.029),st)); met.append(box('angleT2',(OX1-OX0,.10,.008),((OX0+OX1)/2,YB+.05,OZ-.004),st))
for k in range(5): met.append(box('door',(OX1-OX0+.15,.50,.045),((OX0+OX1)/2,YB-.62-k*.505,OZ+.43),st,.006))
met.append(tube('spring',[(OX0-.1,YB-.10,OZ+.62),(OX1+.1,YB-.10,OZ+.62)],.035,galv(),16))
met.append(box('drain',(OX1-OX0,.085,.006),((OX0+OX1)/2,YB+.12,.001),galv(),.001))
for i in range(int((OX1-OX0)/.03)): met.append(box('slot',(.010,.06,.002),(OX0+.015+i*.03,YB+.12,.0044),mat('void',(.002,.002,.002),1),0))
# skirting in steel, a conduit, a switch
met.append(box('skirtL',(.012,YB+5.5,.09),(XL+.006,(YB-5.5)/2,.037),st,.001)); met.append(box('skirtB',(OX0-XL-.06,.012,.09),((XL+OX0-.06)/2,YB-.006,.037),st,.001)); met.append(box('skirtR',(3.6,.012,.09),(OX1+1.87,YB-.006,.037),st,.001))
met.append(tube('conduit',[(OX1+.10,YB-.012,1.22),(OX1+.10,YB-.012,H_)],.010,galv(),12)); met.append(box('switch',(.075,.035,.12),(OX1+.10,YB-.018,1.17),galv(),.006,3)); met.append(box('toggle',(.018,.012,.030),(OX1+.10,YB-.040,1.17),mat('void',(.002,.002,.002),1),.003))
grp('furn',met)
# what stands in it
so=move(sofa(),(XL+.05,.14,0)); grp('soft',so)
lamp=arc_lamp(); lt=lamp.pop()[1]; LP=Vector((XL+.42,1.62,0)); move(lamp,LP,.42); lt=LP+Matrix.Rotation(.42,3,'Z')@Vector(lt); grp('furn',lamp)
tb=table(TX,TY,TW,TD,base=cast('castConcrete','brushed_concrete',1.2,(.46,.46,.47),.9,.25)); grp('furn',tb)
rug=panel('rug',(XL+.62,-1.42,.007),(1.55,0,0),(0,2.9,0),mat('rug',(1,1,1),.95)); 
for l in rug.data.uv_layers[0].data: l.uv=(l.uv[0]/1.55,l.uv[1]/2.9)
img(rug.data.materials[0],'rug.png','Base Color'); grp('furn',rug)
import json; cols=[(.018,.019,.021),(.30,.030,.020),(.035,.055,.21),(.012,.14,.14),(.46,.22,.035)]
sh=shelves(YB); grp('furn',sh); la=lanyards(YB,[(c,f'card{i}.png') for i,c in enumerate(cols)])
# where each card hangs, for choosing it in the page (room.js reads this): centre, and its across and up directions, in Blender axes
json.dump([{'at':list(o.matrix_world.translation),'x':list(o.matrix_world.col[0].xyz),'z':list(o.matrix_world.col[2].xyz)} for o in la if o.name.startswith('card')],open(os.path.join(H,'../../assets/room/badges.json'),'w'),indent=1)
grp('small',la); de=decor(YB); grp('furn',de)
f1=toy('f1.glb',.30,(2.02,YB-.115,.942),-1.25,14000); grp('small',f1)
fu=toy('fury.glb',.31,(2.07,YB-.12,1.865),-1.15,9000,.10); grp('small',[fu,tube('stand',[(2.07,YB-.12,1.804),(2.07,YB-.12,1.870)],.0025,chrome(),8),lathe('standB',[(0,0),(.035,0),(.035,.005),(0,.006)],black(),32,True,'Z')]); bpy.data.objects['standB'].location=(2.07,YB-.12,1.803)
# outside: kerb, a low wall, grasses, little lights along the drive
out=[]; cw=textured('yard','brushed_concrete',2.4,(.9,.88,.84),1,1)
out+=[box('yardL',(.18,7.6,.62),(-5.9,6.6,.22),cw,.006),box('yardR',(.18,8.6,.62),(2.4,7.0,.22),cw,.006),box('yardB',(4.2,.18,.50),(-7.4,10.4,.02),cw,.006),box('yardB2',(5,.18,.50),(4.8,11.3,.0),cw,.006)]
def grass(x,y,z,n,h,seed):
    random.seed(seed); bm=bmesh.new()
    for i in range(n):
        a=random.uniform(0,6.283); r=random.uniform(0,.10); L=h*random.uniform(.6,1.1); lean=random.uniform(.15,.95); w=random.uniform(.004,.008); c=Vector((x+r*math.cos(a),y+r*math.sin(a),z)); d=Vector((math.cos(a),math.sin(a),0)); t=Vector((-d.y,d.x,0)); prev=None
        for k in range(6):
            q=k/5; p=c+d*(L*lean*q*q*.7)+Vector((0,0,L*(q-.36*lean*q*q*q))); W=w*(1-q*.92); cur=(bm.verts.new(p-t*W),bm.verts.new(p+t*W))
            if prev: bm.faces.new((prev[0],prev[1],cur[1],cur[0]))
            prev=cur
    me=bpy.data.meshes.new('grass'); bm.to_mesh(me); bm.free(); me.shade_smooth(); return obj('grass',me,mat('grass',(.055,.075,.030),.7))
for i in range(9): out.append(grass(-5.55+random.Random(i).uniform(-.06,.1),3.5+i*.78,-.04-i*.018,150,.62+.2*random.Random(i+50).random(),i))
for i in range(8): out.append(grass(2.02+random.Random(i+9).uniform(-.1,.06),3.2+i*.95,-.04-i*.02,150,.60+.25*random.Random(i+70).random(),i+20))
warm=mat('bollardLight',(1,.8,.5),.5,emit=(1,.62,.28),power=26); spots=[]
for x,ys in ((-5.05,(3.9,6.1,8.3)),(1.62,(3.9,6.3,8.7))):
    for y in ys:
        z=-.02-(y-2.6)*.0223; out+=[box('bollard',(.075,.075,.46),(x,y,z+.23),st,.004),box('bollardGlow',(.079,.079,.030),(x,y,z+.415),warm,.001,1),box('bollardTop',(.085,.085,.015),(x,y,z+.445),st,.003)]; spots.append((x,y,z+.41))
grp('out',out)
car=build_car(); car.location=(-2.62,5.75,-.090); car.rotation_euler=(0,.0213,math.pi/2-.30); grp('car',car)   # nose towards the door
bpy.context.view_layer.update()

# ---------------------------------------------------------------- light
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; nt=w.node_tree; bg=next(n for n in nt.nodes if n.type=='BACKGROUND')
e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(H+'/tex/sky.hdr'); tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); hs=nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=1.30; nt.links.new(e.outputs[0],hs.inputs['Color']); nt.links.new(hs.outputs[0],bg.inputs[0])
SKY=.42; bg.inputs[1].default_value=SKY; s['lamp']=list(lt)
# u in the picture is atan2(y, -x)/2π + ½ for Blender; u = .672 is to be seen 20° left of straight ahead
want=math.radians(90+20); has=math.pi-(.672-.5)*2*math.pi if False else None
SKYROT=float(os.environ.get('SKYROT','-177')); mp.inputs['Rotation'].default_value=(0,0,math.radians(SKYROT))
def light(kind,at,to,power,col,**k):
    l=bpy.data.lights.new(kind,kind); l.energy=power; l.color=col
    for a,b in k.items(): setattr(l,a,b)
    o=bpy.data.objects.new(kind,l); s.collection.objects.link(o); o.location=at; o.rotation_euler=(Vector(to)-Vector(at)).to_track_quat('-Z','Y').to_euler(); o.visible_camera=False; return o
light('SUN',(0,0,0),(.42,-1,-.46),2.6,(1,.56,.27),angle=math.radians(2.2))                     # last of the sun, through the door
light('POINT',lt+Vector((0,0,-.05)),(0,0,0),46,(1,.72,.42),shadow_soft_size=.05)
for x in (-1.5,1.1): 
    o=light('AREA',(x,-.9,H_-.15),(x,-.9,0),42,(.86,.92,1),shape='RECTANGLE',size=.12,size_y=2.4)
light('AREA',(2.8,-5.0,3.0),(-1,.6,.9),95,(.95,.96,1),shape='RECTANGLE',size=2.2,size_y=1.4)            # fill from our side
light('AREA',(2.0,YB-.55,2.95),(2.0,YB-.05,1.2),16,(1,.86,.68),shape='RECTANGLE',size=1.9,size_y=.06)                 # along the shelves
for p in spots: light('POINT',Vector(p)+Vector((0,0,-.02)),(0,0,0),2.2,(1,.62,.30),shadow_soft_size=.05)
# the sky and the houses beyond, on their own far layer
R=46; bm=bmesh.new(); l=bm.loops.layers.uv.new('UVMap'); n,m_=40,12; A0,A1,E0,E1=math.radians(20),math.radians(175),math.radians(-7),math.radians(44)
vv=[[bm.verts.new((R*math.cos(A0+(A1-A0)*i/n)*math.cos(E0+(E1-E0)*j/m_),R*math.sin(A0+(A1-A0)*i/n)*math.cos(E0+(E1-E0)*j/m_),1.7+R*math.sin(E0+(E1-E0)*j/m_))) for j in range(m_+1)] for i in range(n+1)]
for i in range(n):
    for j in range(m_):
        f=bm.faces.new((vv[i][j],vv[i][j+1],vv[i+1][j+1],vv[i+1][j]))
        for lp,(a,b) in zip(f.loops,((i,j),(i,j+1),(i+1,j+1),(i+1,j))): lp[l].uv=(1-a/n,b/m_)
me=bpy.data.meshes.new('sky'); bm.to_mesh(me); bm.free(); sm=bpy.data.materials.new('sky'); sm.use_nodes=True; q=sm.node_tree; q.nodes.clear(); so_=q.nodes.new('ShaderNodeOutputMaterial'); em=q.nodes.new('ShaderNodeEmission'); em.inputs[1].default_value=SKY; q.links.new(em.outputs[0],so_.inputs[0])
ge=q.nodes.new('ShaderNodeNewGeometry'); sb=q.nodes.new('ShaderNodeVectorMath'); sb.operation='SUBTRACT'; sb.inputs[1].default_value=(0,0,1.7); q.links.new(ge.outputs['Position'],sb.inputs[0]); mq=q.nodes.new('ShaderNodeMapping'); mq.inputs['Rotation'].default_value=(0,0,math.radians(SKYROT)); q.links.new(sb.outputs[0],mq.inputs[0])
et=q.nodes.new('ShaderNodeTexEnvironment'); et.image=e.image; nz=q.nodes.new('ShaderNodeVectorMath'); nz.operation='NORMALIZE'; q.links.new(mq.outputs[0],nz.inputs[0]); q.links.new(nz.outputs[0],et.inputs[0]); hq=q.nodes.new('ShaderNodeHueSaturation'); hq.inputs['Saturation'].default_value=1.30; q.links.new(et.outputs[0],hq.inputs['Color']); q.links.new(hq.outputs[0],em.inputs[0])
sk=obj('sky',me,sm); grp('sky',sk); sk.hide_render=True
bpy.ops.wm.save_as_mainfile(filepath=H+'/room.blend',compress=True) if 'SHOTS' not in os.environ else 0
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera=cam; cam.data.sensor_fit='VERTICAL'; cam.data.angle=math.radians(34)
s.render.resolution_x,s.render.resolution_y=1600,900
shots=[((1.95,-4.15,2.08),(-.14,0,.92)),((1.5,-2.0,1.5),(1.9,YB,1.35)),((.2,-1.4,1.5),(-3,.5,.6))]
for i,(p,t) in enumerate(shots[:int(os.environ.get('SHOTS','3'))]):
    cam.location=p; cam.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler(); s.render.filepath=f'{H}/r{i}.png'; bpy.ops.render.render(write_still=True)
for g in sorted({o.get('g','?') for o in bpy.data.objects if o.type=='MESH'}): print('GROUP',g,sum(len(p.vertices)-2 for o in bpy.data.objects if o.type=='MESH' and o.get('g','?')==g for p in o.data.polygons))
