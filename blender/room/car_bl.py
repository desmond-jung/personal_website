import bpy, bmesh, numpy as np, math, os
from mathutils import Vector, Matrix
H=os.path.dirname(os.path.abspath(__file__))
def mat(name,color=(0,0,0),rough=.5,metal=0,coat=0,coatr=.05,emit=None,power=0,alpha=1,spec=.5):
    m=bpy.data.materials.get(name)
    if m: return m
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); I=b.inputs
    I['Base Color'].default_value=(*color,1); I['Roughness'].default_value=rough; I['Metallic'].default_value=metal
    I['Coat Weight'].default_value=coat; I['Coat Roughness'].default_value=coatr; I['Specular IOR Level'].default_value=spec; I['Alpha'].default_value=alpha
    if emit: I['Emission Color'].default_value=(*emit,1); I['Emission Strength'].default_value=power
    return m
def bsdf(m): return next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
def img(m,path,inp=None,data=False):
    nt=m.node_tree; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.join(H,path),check_existing=True)
    if data: t.image.colorspace_settings.name='Non-Color'
    if inp: nt.links.new(t.outputs['Color'],bsdf(m).inputs[inp])
    return t
def obj(name,me,m=None):
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    if m: me.materials.append(m)
    return o
def lathe(name,prof,m,seg=64,smooth=True,axis='Y',inside=False):
    """prof: (radius, along the axis)"""
    bm=bmesh.new(); rows=[]
    for i in range(seg):
        a=2*math.pi*i/seg; rows.append([bm.verts.new((r*math.cos(a),h,r*math.sin(a)) if axis=='Y' else (r*math.cos(a),r*math.sin(a),h)) for r,h in prof])
    for i in range(seg):
        A,B=rows[i],rows[(i+1)%seg]
        for j in range(len(prof)-1):
            try: bm.faces.new((A[j],A[j+1],B[j+1],B[j]) if axis=='Y' else (A[j],B[j],B[j+1],A[j+1]))
            except ValueError: pass
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if inside: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth: me.shade_smooth()
    return obj(name,me,m)
def apply(o):
    bpy.context.view_layer.objects.active=o
    dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=me; return o
def wheel(seg=72):
    tyre=mat('tyre',(.012,.012,.0125),.78); rim=mat('wheel',(.020,.021,.024),.32,.7); dark=mat('wheelDark',(.004,.004,.004),.6)
    R=.356; w=.125
    prof=[(.245,-w+.02),(.262,-w),(.31,-w-.004),(.335,-w+.006),(.350,-w+.024),(.355,-w+.05)]
    for z in (-.045,0.0,.045): prof+=[(R,z-.016),(R-.007,z-.012),(R-.007,z-.004),(R,z)]
    prof+=[(.355,w-.05),(.350,w-.024),(.335,w-.006),(.31,w+.004),(.262,w),(.245,w-.02)]
    parts=[lathe('t',prof,tyre,seg)]
    parts.append(lathe('r',[(.246,-w+.02),(.250,-w+.004),(.244,-w-.002),(.232,-w+.004),(.228,-w+.03),(.0,-w+.045)],rim,seg))
    parts.append(lathe('d',[(.226,-w+.028),(.0,-w+.040)],dark,seg))
    # seven swept blades and a hub
    bm=bmesh.new(); n=7
    for k in range(n):
        a0=2*math.pi*k/n; rows=[]
        for i in range(13):
            t=i/12; r=.040+.190*t; sw=.34*t*t; hw=.10+.235*t**.8-.10*max(0,t-.82)/.18; row=[]
            for j in range(7):
                q=j/6*2-1; a=a0+sw+hw*q*(1.0 if q<0 else .92); row.append(bm.verts.new((r*math.cos(a),-w+.008+.024*(1-t)**2*0+.012*(q*.5+.5)+.010*q*q,r*math.sin(a))))
            rows.append(row)
        for i in range(12):
            for j in range(6): bm.faces.new((rows[i][j],rows[i+1][j],rows[i+1][j+1],rows[i][j+1]))
    me=bpy.data.meshes.new('b'); bm.to_mesh(me); bm.free(); me.shade_smooth(); b=obj('b',me,rim)
    s=b.modifiers.new('s','SOLIDIFY'); s.thickness=.006; s.offset=0; parts.append(apply(b))
    parts.append(lathe('h',[(.0,-w+.000),(.030,-w+.001),(.043,-w+.006),(.048,-w+.02)],rim,32))
    return join(parts,'wheel')
def join(os_,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os_: o.select_set(True)
    bpy.context.view_layer.objects.active=os_[0]; bpy.ops.object.join(); o=bpy.context.view_layer.objects.active; o.name=name; return o
def build_car():
    d=np.load(os.path.join(H,'car_body.npz')); me=bpy.data.meshes.new('body'); me.from_pydata(d['v'].tolist(),[],d['f'].tolist())
    uv=me.uv_layers.new(name='UVMap'); li=np.empty(len(me.loops),'i4'); me.loops.foreach_get('vertex_index',li); uv.data.foreach_set('uv',d['uv'][li].ravel())
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=2e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); me.shade_smooth()
    p=mat('carPaint',(1,1,1),.3,.7,1,.03); img(p,'car_col.png','Base Color')
    o=img(p,'car_orm.png',None,True); sp=p.node_tree.nodes.new('ShaderNodeSeparateColor'); p.node_tree.links.new(o.outputs['Color'],sp.inputs[0]); p.node_tree.links.new(sp.outputs['Green'],bsdf(p).inputs['Roughness']); p.node_tree.links.new(sp.outputs['Blue'],bsdf(p).inputs['Metallic'])
    p.node_tree.links.new(sp.outputs['Red'],bsdf(p).inputs['Coat Weight'])
    img(p,'car_emi.png','Emission Color'); bsdf(p).inputs['Emission Strength'].default_value=6
    body=obj('carBody',me,p); well=mat('wheelDark',(.004,.004,.004),.6)
    for cx in (.895,3.79):
        for s in (1,-1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=72,radius=.392,depth=.46,location=(cx,s*.80,.36),rotation=(math.pi/2,0,0)); c=bpy.context.object; c.data.materials.append(well)
            m=body.modifiers.new('b','BOOLEAN'); m.object=c; m.operation='DIFFERENCE'; m.solver='EXACT'
            try: m.material_mode='TRANSFER'
            except Exception as e: print(e)
            apply(body); bpy.data.objects.remove(c)
    parts=[body]
    for cx in (.895,3.79):
        for s in (1,-1):
            w=wheel(); w.location=(cx,s*.795,.356); w.rotation_euler=(0,.3*cx*s,math.pi if s>0 else 0)
            parts.append(w)
    # mirrors
    glossk=mat('mirrorCap',(.050,.052,.058),.3,.75,1,.03); blk=mat('trim',(.012,.012,.013),.5)
    for s in (1,-1):
        bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=28,v_segments=18,radius=1)
        for v in bm.verts:
            x,y,z=v.co; n=(abs(x)**3+abs(y)**3+abs(z)**3)**(1/3); x,y,z=x/n,y/n,z/n
            v.co=(x*.062*(1-.25*y*s)+.03*y*s,y*.122,z*.072*(1-.16*y*s)+.012*y*s)
        me=bpy.data.meshes.new('mir'); bm.to_mesh(me); bm.free(); me.shade_smooth(); m=obj('mir',me,glossk); m.location=(1.80,s*1.005,1.085)
        a=lathe('st',[(.0,-.07),(.020,-.07),(.016,.07),(0,.07)],blk,14); a.location=(1.80,s*.915,1.030); a.scale=(1.9,1,.8)
        parts+=[m,a]
    bpy.context.view_layer.update()
    car=join(parts,'car'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    return car
