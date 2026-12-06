"""Everything that stands in the room, after the reference photos. Blender axes: x right, y towards the garage door, z up; metres."""
import bpy, bmesh, math, random, os, numpy as np
from mathutils import Vector, Matrix, noise
from car_bl import mat, bsdf, img, obj, lathe, apply, join, H

# ---------------------------------------------------------------- materials
def steel(): return mat('steel',(.60,.61,.62),.30,1)
def galv():  return mat('galv',(.50,.52,.54),.42,1)
def chrome(): return mat('chrome',(.86,.87,.88),.06,1)
def leather():
    """Semi-vintage black leather: a fine pebble grain, soft creases where it has been sat on,
    faint crazing, and slightly lifted, glossier wear on the high spots."""
    if bpy.data.materials.get('leather'): return bpy.data.materials['leather']
    m=mat('leather',(.010,.0095,.009),.38,0,coat=.15,coatr=.30,spec=.45); nt=m.node_tree; N=nt.nodes; L=nt.links; b=bsdf(m)
    def node(t,**kw):
        n=N.new(t)
        for k,v in kw.items():
            if k in n.inputs: n.inputs[k].default_value=v
            else: setattr(n,k,v)
        return n
    def math_(op,a,bv=None,clamp=False):
        n=node('ShaderNodeMath',operation=op,use_clamp=clamp)
        for i,v in enumerate((a,bv)):
            if v is None: continue
            if isinstance(v,(int,float)): n.inputs[i].default_value=v
            else: L.new(v,n.inputs[i])
        return n.outputs[0]
    co=node('ShaderNodeTexCoord').outputs['Object']
    # pebble grain
    vo=node('ShaderNodeTexVoronoi',feature='DISTANCE_TO_EDGE'); vo.inputs['Scale'].default_value=420; vo.inputs['Randomness'].default_value=.9; L.new(co,vo.inputs['Vector'])
    grain=math_('POWER',math_('MINIMUM',math_('MULTIPLY',vo.outputs['Distance'],9),1),.35)
    # creases: ridges of a stretched noise, two sizes
    def ridges(scale,stretch,detail,sharp):
        mp=node('ShaderNodeMapping'); mp.inputs['Scale'].default_value=stretch; L.new(co,mp.inputs['Vector'])
        nz=node('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=scale; nz.inputs['Detail'].default_value=detail; nz.inputs['Roughness'].default_value=.55; nz.inputs['Distortion'].default_value=.12
        L.new(mp.outputs[0],nz.inputs['Vector'])
        r=math_('ABSOLUTE',math_('SUBTRACT',nz.outputs['Fac'],.5))
        return math_('POWER',math_('MINIMUM',math_('MULTIPLY',r,2*sharp),1),.45)   # 0 in the fold, 1 off it
    big=ridges(2.4,(1,2.4,1),1.5,2.6)
    small=ridges(11,(3,1,1.8),.5,3.5)
    craze=ridges(55,(1,1,1),1,10)
    h=math_('ADD',math_('MULTIPLY',big,1.0),math_('ADD',math_('MULTIPLY',small,.22),math_('ADD',math_('MULTIPLY',craze,.05),math_('MULTIPLY',grain,.06))))
    bp=node('ShaderNodeBump'); bp.inputs['Strength'].default_value=.30; bp.inputs['Distance'].default_value=.004; L.new(h,bp.inputs['Height'])
    L.new(bp.outputs[0],b.inputs['Normal']); L.new(bp.outputs[0],b.inputs['Coat Normal'])
    # folds hold dust and go matte; worn high spots go a touch lighter and glossier
    fold=math_('SUBTRACT',1,math_('MULTIPLY',big,math_('ADD',math_('MULTIPLY',small,.6),.4)),True)
    wear=node('ShaderNodeTexNoise'); wear.inputs['Scale'].default_value=3; wear.inputs['Detail'].default_value=6; L.new(co,wear.inputs['Vector'])
    pt=node('ShaderNodeNewGeometry').outputs['Pointiness']
    edge=math_('MULTIPLY',math_('SUBTRACT',pt,.52,True),6,True)
    rub=math_('MINIMUM',math_('ADD',math_('MULTIPLY',math_('SUBTRACT',wear.outputs['Fac'],.45,True),2.2),math_('MULTIPLY',edge,.8)),1)
    cr=node('ShaderNodeMix',data_type='RGBA'); cr.inputs[6].default_value=(.010,.0095,.009,1); cr.inputs[7].default_value=(.030,.026,.023,1); L.new(rub,cr.inputs[0])
    cd=node('ShaderNodeMix',data_type='RGBA'); cd.inputs[7].default_value=(.006,.0058,.0056,1); L.new(cr.outputs[2],cd.inputs[6]); L.new(math_('MULTIPLY',fold,.8),cd.inputs[0])
    L.new(cd.outputs[2],b.inputs['Base Color'])
    rg=math_('ADD',.44,math_('SUBTRACT',math_('MULTIPLY',fold,.22),math_('MULTIPLY',rub,.10)))
    L.new(rg,b.inputs['Roughness'])
    L.new(math_('SUBTRACT',.18,math_('MULTIPLY',fold,.14)),b.inputs['Coat Weight'])
    return m
def strap(): return mat('strap',(.011,.011,.011),.45,0)
def black(): return mat('blackMetal',(.012,.012,.013),.42,.2)

# ---------------------------------------------------------------- shapes
def box(name,size,at,m,bevel=.002,seg=2,rot=(0,0,0)):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=size,verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm,geom=bm.edges,offset=bevel,segments=seg,profile=.5,affect='EDGES')
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.shade_smooth()
    o=obj(name,me,m); o.location=at; o.rotation_euler=rot
    w=o.modifiers.new('w','WEIGHTED_NORMAL'); w.keep_sharp=True
    return apply(o)
def fillet(P,r,n=8):
    P=[Vector(p) for p in P]; out=[P[0]]
    for a,b,c in zip(P[:-2],P[1:-1],P[2:]):
        u,v=(a-b).normalized(),(c-b).normalized(); ang=u.angle(v)
        if ang>3.1: out.append(b); continue
        d=min(r/math.tan(ang/2),(a-b).length*.49,(c-b).length*.49); p,q=b+u*d,b+v*d
        for i in range(n+1):
            t=i/n; out.append(p.lerp(b,t).lerp(b.lerp(q,t),t))
    return out+[P[-1]]
def tube(name,P,r,m,seg=14,closed=False):
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='3D'; s=c.splines.new('POLY'); s.points.add(len(P)-1)
    for p,q in zip(s.points,P): p.co=(*q,1)
    s.use_cyclic_u=closed; c.bevel_depth=r; c.bevel_resolution=max(0,seg//4-1); c.use_fill_caps=not closed
    o=bpy.data.objects.new(name,c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    me.shade_smooth(); me.materials.clear(); return obj(name,me,m)
def move(os_,at=(0,0,0),rz=0,s=1):
    bpy.context.view_layer.update()
    M=Matrix.Translation(at)@Matrix.Rotation(rz,4,'Z')@Matrix.Scale(s,4)
    for o in os_: o.matrix_world=M@o.matrix_world
    bpy.context.view_layer.update(); return os_

# ---------------------------------------------------------------- cushions: filled like the real thing, so the creases are real
def cushion(name,w,d,h,m,res=.016,shrink=.0,pressure=9,frames=45,seed=0,puff=0,stiff=12):
    nx,ny=int(w/res),int(d/res); bm=bmesh.new(); top=[[None]*(ny+1) for _ in range(nx+1)]; bot=[[None]*(ny+1) for _ in range(nx+1)]
    for i in range(nx+1):
        for j in range(ny+1):
            x,y=(i/nx-.5)*w,(j/ny-.5)*d; e=min(i,nx-i,j,ny-j)==0
            z=h*.5*(1 if e else 1); top[i][j]=bm.verts.new((x,y,z)); bot[i][j]=bm.verts.new((x,y,-z))
    for i in range(nx):
        for j in range(ny):
            bm.faces.new((top[i][j],top[i+1][j],top[i+1][j+1],top[i][j+1])); bm.faces.new((bot[i][j],bot[i][j+1],bot[i+1][j+1],bot[i+1][j]))
    nh=max(1,int(h/res))
    ring=[(i,0) for i in range(nx)]+[(nx,j) for j in range(ny)]+[(i,ny) for i in range(nx,0,-1)]+[(0,j) for j in range(ny,0,-1)]
    cols=[[bot[i][j]]+[bm.verts.new((bot[i][j].co.x,bot[i][j].co.y,-h/2+h*k/nh)) for k in range(1,nh)]+[top[i][j]] for i,j in ring]
    for a in range(len(cols)):
        A,B=cols[a],cols[(a+1)%len(cols)]
        for k in range(nh): bm.faces.new((A[k],B[k],B[k+1],A[k+1]))
    random.seed(seed)
    for v in bm.verts: v.co+=Vector((random.uniform(-1,1),random.uniform(-1,1),random.uniform(-1,1)))*res*.06
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o=obj(name,me,m)
    c=o.modifiers.new('c','CLOTH'); s=c.settings; s.quality=8; s.mass=.25; s.tension_stiffness=s.compression_stiffness=40; s.shear_stiffness=20; s.bending_stiffness=stiff
    s.use_pressure=True; s.uniform_pressure_force=pressure; s.shrink_min=shrink; s.effector_weights.gravity=0; s.air_damping=4
    c.point_cache.frame_start=1; c.point_cache.frame_end=frames
    sc=bpy.context.scene; sc.frame_start=1; sc.frame_end=frames
    for f in range(1,frames+1): sc.frame_set(f)
    apply(o); sc.frame_set(1)
    sm=o.modifiers.new('s','LAPLACIANSMOOTH'); sm.iterations=2; sm.lambda_factor=.35; apply(o)
    o.data.shade_smooth(); return o
def dec(o,ratio):
    m=o.modifiers.new('d','DECIMATE'); m.ratio=ratio; return apply(o)

def sofa():
    """Three seats, black leather, square arms, loose back cushions (image 3). Faces +x, its back along x = 0."""
    L,D=2.22,.92; le=leather(); P=[]
    def slab(n,s,at,b=.035,press=1.6):
        o=cushion(n,s[0],s[1],s[2],le,res=.022,pressure=press,shrink=-.012,frames=22,seed=len(P),stiff=18); o.location=at; P.append(dec(o,.45)); return o
    for sy in (-1,1): slab('arm',(D-.02,.15,.50),(D/2,sy*(L/2-.085),.345))                 # arms
    slab('backr',(.17,L-.34,.52),(.10,0,.355))                                             # back
    slab('base',(D-.23,L-.34,.17),(D/2+.088,0,.185))                                        # front panel and frame
    w=(L-.345)
    o=cushion('seat',D-.22,w,.17,le,res=.017,pressure=2.0,shrink=-.018,frames=34,seed=5,stiff=5); o.location=(D/2+.115,0,.375); 
    for v in o.data.vertices: v.co.z*=.66 if v.co.z>0 else .8
    # pulled in along the two seams
    for v in o.data.vertices:
        for k in (-1/6,1/6):
            d=abs(v.co.y-k*w); v.co.z-=.020*math.exp(-(d/.010)**2)+.011*math.exp(-(d/.05)**2)
        sag=math.cos((v.co.y/w*3%1-.5)*math.pi) if True else 0
        v.co.z-=.010*sag*math.exp(-((v.co.x-.02)/.2)**2) if v.co.z>0 else 0
    P.append(dec(o,.5))
    for k in (-1,0,1):
        o=cushion('pillow',.63,.47,.085,le,res=.0125,pressure=3.4,shrink=-.045,frames=45,seed=11+k,stiff=1.6)
        for v in o.data.vertices:                                                           # slumped a little
            t=v.co.y/.5+.5; v.co.z+=.03*math.sin(t*math.pi)-.02*t; v.co.y-=.012*math.exp(-(v.co.x/.2)**2)*(t>.5)
        o.matrix_world=Matrix.Translation((.315,k*.612,.655+.006*k))@Matrix.Rotation(.03*k,4,'X')@Matrix.Rotation(math.radians(-17),4,'Y')@Matrix(((0,0,1,0),(1,0,0,0),(0,1,0,0),(0,0,0,1)))
        P.append(dec(o,.55))
    for x in (.08,D-.08):
        for y in (-L/2+.1,L/2-.1): P.append(box('foot',(.05,.05,.07),(x,y,.035),black(),.003))
    return P

def arc_lamp():
    """Round steel dome on a long arc (image 3). The base is at the origin, the arc goes towards -y."""
    st=mat('lampSteel',(.62,.61,.60),.22,1); P=[]
    P.append(lathe('base',[(0,0),(.150,0),(.155,.004),(.155,.052),(.150,.056),(0,.056)],mat('marble',(.02,.02,.021),.18,0),64,True,'Z'))
    a=[(0,0,.05),(0,0,1.30)]; n=40
    for i in range(1,n+1):
        t=i/n*math.radians(158); a.append((0,-.62*(1-math.cos(t)),1.30+.70*math.sin(t)))
    P.append(tube('pole',a,.0105,st,16)); P.append(tube('sleeve',[(0,0,.05),(0,0,.72)],.0145,st,16))
    e=Vector(a[-1]); z=e.z
    P.append(tube('stem',[e,e-Vector((0,0,.07))],.009,st,12))
    top=z-.06; R=.165; dome=[(.0,top)]
    for i in range(1,25):
        t=i/24*math.radians(112); dome.append((R*math.sin(t),top-R+R*math.cos(t)))
    inner=[(r*.985,h-.002) for r,h in reversed(dome[1:])]+[(0,top-.004)]
    d=lathe('dome',dome,st,72,True,'Z'); i_=lathe('domeIn',inner,mat('lampIn',(.85,.80,.70),.5),64,True,'Z',True); P+=[d,i_]
    P.append(lathe('cap',[(0,top+.030),(.030,top+.028),(.034,top+.012),(.060,top+.004),(.060,top-.008),(0,top-.008)],st,40,True,'Z'))
    for o in (d,i_,P[-1]): o.location=(e.x,e.y,0)
    b=lathe('bulb',[(0,top-.10),(.035,top-.105),(.050,top-.135),(.046,top-.165),(.026,top-.185),(0,top-.19)],mat('bulb',(1,.8,.5),.5,emit=(1,.72,.40),power=60),32,True,'Z'); b.location=(e.x,e.y,0); P.append(b)
    P.append(('light',(e.x,e.y,top-.15)))
    return P

def books(stack,at,rz=0,lie=True):
    """[(w, h, t, colour)…]"""
    P=[]; z=0; x=0; pg=mat('pages',(.62,.58,.50),.9)
    for i,(w,h,t,c) in enumerate(stack):
        cm=mat('cover%02d'%(hash(c)%97),c,.55); r=random.uniform(-.12,.12) if lie else 0
        parts=[box('pg',(w-.006,h-.010,t-.005),(.002,0,0),pg,0),box('c1',(w,h,.0024),(0,0,t/2-.0012),cm,.0006,1),box('c2',(w,h,.0024),(0,0,-t/2+.0012),cm,.0006,1),box('sp',(.003,h,t),(-w/2,0,0),cm,.001,1)]
        if lie: M=Matrix.Translation((0,0,z+t/2))@Matrix.Rotation(r,4,'Z'); z+=t
        else: M=Matrix.Translation((x+t/2,0,h/2))@Matrix(((0,0,1,0),(1,0,0,0),(0,1,0,0),(0,0,0,1)))@Matrix.Rotation(.0,4,'X'); x+=t+.0015
        for o in parts: o.matrix_world=M@o.matrix_world
        P+=parts
    bpy.context.view_layer.update(); return move(P,at,rz)

def table(cx,cy,w,d,top=.80,base=None):
    """A slab of smooth slate-grey concrete on two cast concrete blocks. The slab's look is set again in the page (room.js)."""
    P=[box('slab',(w,d,.066),(cx,cy,top-.033),mat('slate',(.075,.076,.079),.5),.0015,2)]
    for s in (-1,1): P.append(box('leg',(.33,d*.60,top-.066),(cx+s*w*.270,cy,(top-.066)/2),base or galv(),.006,3))
    return P

def cup(r,h,m,handle=False,flare=1.0,seg=40):
    p=[(0,.002),(r*flare*.93,.0),(r*flare,.004),(r,h-.002),(r-.001,h),(r-.0035,h-.002),(r*flare-.005,.006),(0,.006)]
    P=[lathe('cup',p,m,seg,True,'Z')]
    if handle: P.append(tube('h',fillet([(r-.002,0,h*.8),(r+.026,0,h*.8),(r+.026,0,h*.25),(r-.002,0,h*.25)],.014),.0035,m,10))
    return P
def bowl(r,h,m,foot=True):
    p=[(0,.004)]+([(r*.42,0),(r*.45,.006)] if foot else [])
    for i in range(1,13): t=i/12; p.append((r*(.42+.58*math.sin(t*math.pi/2)**.8),.006+h*(1-math.cos(t*math.pi/2))))
    p+= [(a*.96,b+.002) for a,b in reversed(p[-12:])]+[(0,.010)]
    return [lathe('bowl',p,m,48,True,'Z')]

SHELVES=[(1.06,1.80,2.08),(1.06,1.80,1.94),(2.22,2.98,2.08),(1.62,2.98,1.80),(1.06,2.42,1.60),(2.30,2.98,1.40),(1.06,2.98,1.06),(1.62,2.42,.94),(1.06,1.80,.80),(1.62,2.98,.70)]
def shelves(wall):
    """Thin folded steel on rods (image 4), on the wall at y = wall."""
    P=[]; st=steel(); D=.235
    for x0,x1,z in SHELVES:
        P.append(box('shelf',(x1-x0,D,.0035),((x0+x1)/2,wall-D/2-.002,z),st,.0008,1))
        P.append(box('lip',(x1-x0,.0035,.016),((x0+x1)/2,wall-D-.002,z-.0062),st,.0008,1))
        P.append(box('lipb',(x1-x0,.0035,.010),((x0+x1)/2,wall-.004,z+.004),st,.0008,1))
    y=wall-D+.020
    for x,lo,hi in ((1.105,.78,2.08),(1.727,.68,2.08),(2.33,.68,2.08),(2.90,.68,2.08)):
        P.append(tube('rod',[(x,y,lo),(x,y,hi+.02),(x,wall-.03,hi+.19)],.0032,chrome(),10))
        P.append(tube('peg',[(x,wall-.045,hi+.19),(x,wall,hi+.19)],.0135,chrome(),20))
        for a,b,z in SHELVES:
            if a<x<b and lo-.05<z<hi+.05: P.append(tube('nut',[(x,y,z-.012),(x,y,z-.004)],.0065,chrome(),10))
    return P

def lanyards(wall,cards):
    """One for each company, in a row under the shelf at z = 1.60."""
    P=[]; y=wall-.235+.045; z0=1.585; n=len(cards)
    for i,(col,f) in enumerate(cards):
        x=1.205+i*.2095; rb=mat('ribbon%d'%i,col,.62); random.seed(i*7+1); tw=random.uniform(-.22,.22); P.append(tube('hook',fillet([(x,y+.02,z0+.01),(x,y+.02,z0-.016),(x,y-.012,z0-.016),(x,y-.012,z0-.004)],.008),.0022,chrome(),8))
        bm=bmesh.new(); top=Vector((x,y,z0-.014)); clip=Vector((x+.002,y-.004,z0-.250))
        for s in (-1,1):
            rows=[]
            for k in range(19):
                t=k/18; wd=.0078; bow=.026*math.sin(min(1,t*1.12)*math.pi)**.8*(1-.25*t); c=top.lerp(clip,t)+Vector((s*(bow+.004*(1-t)),s*.0035*math.cos(t*3)-.004*t,0)); a=tw*(1-t)*s+s*.55*(1-t)**3; dx=Vector((math.cos(a),math.sin(a),0))*wd
                rows.append((bm.verts.new(c-dx),bm.verts.new(c+dx)))
            for a,b in zip(rows[:-1],rows[1:]): bm.faces.new((a[0],a[1],b[1],b[0]))
        me=bpy.data.meshes.new('rib'); bm.to_mesh(me); bm.free(); me.shade_smooth(); o=obj('rib',me,rb); s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.0012; s.offset=0; P.append(apply(o))
        P.append(box('clip',(.018,.006,.020),clip,chrome(),.002,2)); P.append(tube('ring',[clip-Vector((0,0,.008)),clip-Vector((0,0,.030))],.0028,chrome(),8))
        # the card, in its clear sleeve
        W,Hh=.108,.152; m=mat('card%d'%i,(1,1,1),.35,0,.6,.08); 
        if not any(q.type=='TEX_IMAGE' for q in m.node_tree.nodes): img(m,f,'Base Color')
        bm=bmesh.new(); q=[bm.verts.new((a*W/2,0,b*Hh/2)) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]; fc=bm.faces.new(q); uv=bm.loops.layers.uv.new('UVMap')
        for l,c in zip(fc.loops,((0,0),(1,0),(1,1),(0,1))): l[uv].uv=c
        me=bpy.data.meshes.new('card'); bm.to_mesh(me); bm.free(); c=obj('card',me,m); a=tw*.6
        M=Matrix.Translation(clip-Vector((0,0,.030+Hh/2)))@Matrix.Rotation(a,4,'Z')@Matrix.Rotation(.02*(i%3-1),4,'Y')
        c.matrix_world=M@Matrix.Translation((0,-.0022,0)); b=box('sleeve',(W+.005,.004,Hh+.005),(0,0,0),mat('cardBack',(.06,.06,.065),.35),.0015,2); b.matrix_world=M
        P+=[c,b]
    return P

def decor(wall):
    P=[]; st=chrome(); br=mat('brushed',(.55,.55,.55),.28,1); dk=mat('ceramicDark',(.018,.018,.020),.35); gr=mat('ceramicGrey',(.30,.315,.335),.55)
    Y=wall-.125; Z={i:s[2]+.002 for i,s in enumerate(SHELVES)}
    def put(p,x,i,dy=0,rz=0): P.extend(move(p,(x,Y+dy,Z[i]),rz))
    W,K,G=(.72,.70,.66),(.015,.015,.017),(.22,.23,.25)
    put(books([(.20,.27,.030,W),(.19,.26,.024,K),(.19,.25,.020,(.36,.10,.06))],(0,0,0),1.5),1.32,1); put(cup(.032,.10,st,False,.9),1.60,1); put(cup(.032,.10,st,False,.9),1.685,1,.02)
    put(lathe_set('press',st,dk),2.80,3); put(bowl(.050,.052,st),2.42,3); put(bowl(.050,.052,st),2.53,3,.03); put(bowl(.046,.050,st),2.425,3) 
    P[-1].location.z+=.026; bpy.context.view_layer.update()
    put(books([(.17,.235,.026,K),(.16,.225,.034,W),(.17,.24,.020,G),(.16,.23,.028,(.07,.10,.16)),(.165,.235,.024,K),(.16,.22,.018,(.45,.40,.30))],(0,0,0),0,False),1.68,3,0)
    put(cup(.040,.085,gr,True),2.46,5,0,-.6); put([lathe('plates',[(0,0),(.075,0),(.082,.006),(.080,.010),(.082,.016),(.080,.020),(.082,.026),(0,.024)],gr,48,True,'Z')],2.70,5)
    put(bowl(.075,.06,dk),2.36,6); put(bowl(.068,.058,dk),2.36,6); P[-1].location.z+=.024; P[-1].rotation_euler=(.08,.1,0); bpy.context.view_layer.update()
    put(cup(.036,.085,br),2.60,6); put(cup(.036,.085,br),2.69,6,.03); put(cup(.030,.11,dk),2.80,6,-.01)
    # the tilted-tube lamp
    a=[lathe('foot',[(0,0),(.034,0),(.034,.15),(0,.15)],mat('bronze',(.36,.33,.27),.3,1),40,True,'Z')]
    t=lathe('head',[(0,-.16),(.030,-.16),(.033,-.157),(.033,.157),(.030,.16),(0,.16)],mat('bronze',(.36,.33,.27),.3,1),40,True,'Y'); t.matrix_world=Matrix.Translation((0,0,.165))@Matrix.Rotation(math.pi/2-.0,4,'Z')@Matrix.Rotation(.28,4,'X'); a.append(t); bpy.context.view_layer.update(); put(a,1.36,8)
    put(cup(.042,.075,gr,True),2.10,9,0,.5); put(cup(.042,.075,gr,True),1.96,9,.01,2.5); put(books([(.22,.29,.028,G),(.21,.28,.022,K)],(0,0,0),1.45),2.72,9)
    return P
def lathe_set(_,st,dk):
    P=[lathe('pot',[(0,0),(.050,0),(.052,.003),(.052,.150),(.050,.153),(.054,.156),(.054,.162),(.030,.176),(.010,.180),(.010,.190),(.016,.196),(.016,.206),(0,.212)],st,56,True,'Z')]
    P.append(tube('ph',fillet([(.050,0,.135),(.092,0,.135),(.092,0,.035),(.050,0,.035)],.018),.005,st,12)); return P

def toy(path,length,at,rz,faces,rx=0):
    """One of the site's own models, small."""
    old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(H,path)); new=[o for o in bpy.data.objects if o not in old]; ms=[o for o in new if o.type=='MESH']
    bpy.context.view_layer.update()
    for o in ms: M=o.matrix_world.copy(); o.parent=None; o.matrix_world=M
    for o in new:
        if o.type!='MESH': bpy.data.objects.remove(o)
    for o in ms: o.data=o.data.copy()
    bpy.context.view_layer.update(); o=join(ms,'toy'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-4); bm.to_mesh(o.data); bm.free()
    dec(o,min(1,faces/len(o.data.polygons)))
    c=[Vector(v.co) for v in o.data.vertices]; lo=Vector([min(v[i] for v in c) for i in range(3)]); hi=Vector([max(v[i] for v in c) for i in range(3)]); k=length/(hi.y-lo.y); mid=(lo+hi)/2; mid.z=lo.z
    for v in o.data.vertices: v.co=(v.co-mid)*k
    for m in o.data.materials:
        b=bsdf(m); b.inputs['Coat Weight'].default_value=.6; b.inputs['Coat Roughness'].default_value=.08
    o.rotation_mode='XYZ'; o.location=at; o.rotation_euler=(rx,0,rz); bpy.context.view_layer.update(); return o
