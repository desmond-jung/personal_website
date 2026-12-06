"""The parked car's body: cross-sections lofted from nose to tail, and the maps that go on it. Metres; x back, y out, z up."""
import numpy as np, sys
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d, map_coordinates, gaussian_filter
from PIL import Image
#      top x    z    bottom x z     W    zW    shoulder y,z   rail y,z
T = np.array([
 [ .040, .520,  .040, .520, .800, .500, .800, .500, .50, .500],
 [ .000, .625,  .034, .405, .820, .500, .818, .585, .54, .589],
 [ .000, .722,  .050, .300, .850, .510, .842, .680, .58, .693],
 [ .034, .790,  .092, .222, .874, .530, .864, .750, .61, .767],
 [0.190, 0.850, 0.225, 0.190, 0.907, 0.560, 0.882, 0.815, 0.650, 0.833],
 [0.500, 0.940, 0.550, 0.185, 0.937, 0.610, 0.897, 0.885, 0.680, 0.911],
 [0.900, 1.008, 0.920, 0.182, 0.957, 0.645, 0.897, 0.938, 0.690, 0.984],
 [1.300, 1.075, 1.300, 0.180, 0.957, 0.660, 0.890, 0.955, 0.715, 1.052],
 [1.700, 1.305, 1.700, 0.180, 0.955, 0.670, 0.884, 0.975, 0.745, 1.207],
 [2.100, 1.505, 2.100, 0.180, 0.955, 0.680, 0.880, 0.990, 0.690, 1.433],
 [2.450, 1.592, 2.450, 0.180, 0.955, 0.690, 0.876, 1.005, 0.645, 1.528],
 [2.800, 1.622, 2.800, 0.180, 0.957, 0.700, 0.876, 1.020, 0.625, 1.556],
 [3.200, 1.600, 3.200, 0.180, 0.960, 0.710, 0.880, 1.040, 0.612, 1.535],
 [3.600, 1.545, 3.600, 0.182, 0.960, 0.730, 0.884, 1.065, 0.600, 1.478],
 [4.000, 1.445, 4.000, 0.190, 0.955, 0.750, 0.874, 1.085, 0.590, 1.384],
 [4.300, 1.330, 4.300, 0.230, 0.935, 0.770, 0.845, 1.088, 0.580, 1.281],
 [4.530, 1.200, 4.560, 0.290, 0.905, 0.780, 0.800, 1.070, 0.570, 1.179],
 [4.630,1.120, 4.700, .350, .888, .750, .790,1.000, .560,1.105],
 [4.655, .900, 4.765, .420, .872, .700, .810, .860, .550, .898],
 [4.725, .720, 4.788, .480, .862, .640, .840, .705, .550, .718],
 [4.780, .600, 4.792, .530, .845, .575, .830, .592, .540, .599],
 [4.792, .560, 4.792, .560, .830, .560, .820, .560, .500, .560]])
d = np.maximum(np.hypot(np.diff(T[:,0]),np.diff(T[:,1])), np.hypot(np.diff(T[:,2]),np.diff(T[:,3])))
k = np.r_[0,np.cumsum(np.maximum(d,.035))]; k/=k[-1]
F = PchipInterpolator(k,T); C = CubicSpline(k,T)
def table(s):
    a=F(s); a=np.array(a)
    raw=a.copy()
    for c in range(10): a[:,c]=gaussian_filter1d(a[:,c],len(s)*.0075,mode='nearest')
    k=np.clip((s-.03)/.06,0,1)[:,None]; k=k*k*(3-2*k)
    return raw*(1-k)+a*k
SEG=(40,40,60,70,80,110)                       # points along: underside, sill, flank, shoulder, side glass, roof
def sections(ns):
    s=np.linspace(0,1,ns); t=table(s); out=[]
    for e in (0,-1):
        m=(t[e,1]+t[e,3])/2
        for c in (1,3,5,7,9): t[e,c]=m
    for xt,zt,xb,zb,W,zW,yb,zs,yr,zr in t:
        P=[]
        a=np.linspace(0,1,SEG[0],False); P.append(np.c_[a*.80*W, zb+0*a])
        a=np.linspace(0,np.pi/2,SEG[1]+1)[:-1]; P.append(np.c_[.80*W+.185*W*np.sin(a)**.9, zb+(zW-zb)*.52*(1-np.cos(a))**1.25])
        y1,z1=.985*W,zb+(zW-zb)*.52
        a=np.linspace(0,1,SEG[2],False); P.append(np.c_[y1+(W-y1)*np.sin(a*np.pi/2), z1+(zW-z1)*a])
        a=np.linspace(0,1,SEG[3],False); P.append(np.c_[W-(W-yb)*a**2.1, zW+(zs-zW)*a])
        a=np.linspace(0,1,SEG[4],False); b=.022*min(1,max(0,(zr-zs)/.3)); P.append(np.c_[yb+(yr-yb)*a+b*np.sin(a*np.pi), zs+(zr-zs)*a])
        a=np.linspace(0,1,SEG[5]); P.append(np.c_[yr*(1-a), zr+(zt-zr)*(1-(1-a)**2.2)])
        P=np.vstack(P)
        # even spacing is kept; corners are rounded by smoothing, mirrored at the middle of the roof and floor
        E=np.vstack([np.c_[-P[1:30,0],P[1:30,1]][::-1],P,np.c_[-P[-30:-1,0],P[-30:-1,1]][::-1]])
        E=gaussian_filter1d(E,5.5,axis=0)[29:29+len(P)]; E[0,0]=E[-1,0]=0
        h=np.clip((E[:,1]-zb)/max(zt-zb,1e-4),0,1); x=xb+(xt-xb)*h
        out.append(np.c_[x,E])
    G=np.array(out)
    x,y=G[...,0],G[...,1]
    G[...,0]=x+.33*(y/.9)**3.6*np.exp(-(np.maximum(x,0)/.62)**2)-.24*(y/.9)**2.6*np.exp(-((4.79-x)/.5)**2)
    return G
G=sections(900)                                 # [s, v, xyz]
NS,NV=300,G.shape[1]
# fewer points, placed where it bends
keep=np.unique(np.r_[0:40:8,40:80:4,80:140:8,140:210:6,210:290:8,290:400:10,399])
si=np.unique(np.r_[np.linspace(0,899,NS).astype(int)])
M=G[si][:,keep]
# maps: u along s, v round the half section from the sill up
VW0=0; TW,TH=3072,1536
ss=np.linspace(0,899,TW); vv=np.linspace(VW0,399,TH)
I=np.array(np.meshgrid(vv,ss,indexing='ij')); P=np.stack([map_coordinates(G[...,c].T,I,order=1) for c in range(3)],-1)
x,y,z=P[...,0],P[...,1],P[...,2]; VV=I[0]
from matplotlib.path import Path
def poly(pts,a,b): return Path(np.array(pts)).contains_points(np.c_[a.ravel(),b.ravel()]).reshape(a.shape)
def dline(pts,a,b):
    r=np.full(a.shape,9.)
    for (x0,y0),(x1,y1) in zip(pts[:-1],pts[1:]):
        dx,dy=x1-x0,y1-y0; t=np.clip(((a-x0)*dx+(b-y0)*dy)/(dx*dx+dy*dy+1e-12),0,1); r=np.minimum(r,np.hypot(a-x0-t*dx,b-y0-t*dy))
    return r
def smooth(pts,n=80):
    p=np.array(pts,float); t=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; return list(map(tuple,PchipInterpolator(t,p)(np.linspace(0,t[-1],n))))
side=(VV<292)&(x>.25)&(x<4.6); topz=VV>=286
PAINT=np.array([.044,.045,.055]); col=np.tile(PAINT,(TH,TW,1)); rough=np.full((TH,TW),.30); metal=np.full((TH,TW),.75); emi=np.zeros((TH,TW,3))
def put(m,c,r,mt=0.):
    m=m.astype(float) if m.dtype==bool else m
    global col,rough,metal
    col=col*(1-m[...,None])+np.array(c)*m[...,None]; rough=rough*(1-m)+r*m; metal=metal*(1-m)+mt*m
GAP=(.004,.004,.004)
def gap(dist,w=.0032,on=True): put(np.clip(1.35-dist/w,0,1)*on,GAP,.8)
# side windows
upper=smooth([(1.60,1.06),(1.80,1.19),(2.10,1.375),(2.45,1.495),(2.80,1.548),(3.20,1.535),(3.60,1.48),(3.95,1.39),(4.20,1.29),(4.33,1.215)])
lower=smooth([(4.33,1.215),(4.24,1.15),(3.95,1.118),(3.2,1.072),(2.4,1.03),(1.62,1.005)])
W=poly(upper+lower,x,z)&side
edge=dline(upper+lower+[upper[0]],x,z)
put((edge<.013)&side&(VV>200),(.006,.006,.007),.25)
put(W,(.008,.009,.010),.03)
for a in ([(2.70,.98),(2.71,1.52)],[(2.79,.98),(2.80,1.52)],[(3.60,1.06),(3.72,1.4)]): gap(dline(a,x,z),.004,W)
put(W&(x>2.70)&(x<2.795),(.010,.010,.011),.12)
# glass above: windscreen, roof, tailgate
base=1.315+.36*(y/.72)**2; head=2.16+.10*(y/.6)**2
railw=np.interp(x,[1.3,1.7,2.1,2.5,3.0,3.6,4.0,4.4],[.80,.765,.655,.585,.565,.55,.535,.52])
Gl=(x>base)&(x<4.50-.10*(y/.5)**2)&(y<railw)&(VV>255)
put(Gl,(.009,.010,.012),.035)
put(Gl&(np.abs(x-head)<.018),(.012,.012,.013),.10)
put(Gl&(np.abs(x-3.50+.05*(y/.5)**2)<.012),(.012,.012,.013),.15)
put((x<base+.05)&(x>base-.025)&(y<railw+.01)&(VV>255)&(x<1.75),(.006,.006,.007),.55)       # cowl
put((x>1.3)&(x<4.3)&(y>railw)&(y<railw+.010)&(VV>250),(.006,.006,.007),.4)
# bonnet, doors, bumpers
bon=.755+.0*x
hood=np.interp(x,[.3,.6,1.0,1.4,1.7],[.70,.735,.755,.775,.79]); gap(np.abs(y-hood),.0032,(VV>215)&(x>.36)&(x<1.66)&(z>.8))
doorF=smooth([(1.555,.33),(1.525,.55),(1.515,.78),(1.55,.93),(1.60,1.01)]); gap(dline(doorF,x,z),.0032,side)
gap(dline(smooth([(2.77,.33),(2.755,.6),(2.735,1.03)]),x,z),.0032,side)
gap(dline(smooth([(3.38,.33),(3.335,.45),(3.36,.62),(3.50,.80),(3.75,.95),(3.93,1.12)]),x,z),.0032,side)
gap(dline(smooth([(.62,.50),(.55,.66),(.50,.80)]),x,z),.0026,side)
gap(dline(smooth([(4.15,.62),(4.45,.70),(4.6,.76)]),x,z),.0026,side)
for a,b in ((2.42,.895),(3.42,.955)):                                        # handles
    h=np.hypot(np.maximum(np.abs(x-a)-.095,0),z-b-.02*(x-a)); put((h<.017)&side,(.005,.005,.005),.3); put((h<.010)&side&(x<a+.06),PAINT*.9,.3,.75)
put(poly([(1.36,.80),(1.49,.80),(1.485,.765),(1.44,.735)],x,z)&side,(.006,.006,.006),.15)     # repeater
# black round the arches and along the sills
for cx in (.895,3.79):
    r=np.hypot(x-cx,z-.36); put((r<.432)&side&(z<.80),(.013,.013,.014),.62)
put((z<.315)&(x>.2)&(x<4.4),(.013,.013,.014),.62)
gap(np.abs(z-.315),.003,(x>1.2)&(x<3.5))
# the face
f=(x<.78)&(y<.95)
zl=.786+.23*(np.log1p(np.exp((y-.50)/.05))*.05)**1.45; th=PchipInterpolator([0,.40,.56,.72,.83,.885,2],[.017,.018,.040,.052,.034,.0,0])(y)
bar=f&(z>zl-.006)&(z<zl+th)&(y<.885)&(VV>150)
put(bar,(.010,.010,.011),.10)
gap(np.abs(z-(zl+th+.004)),.0034,f&(y<.885)&(VV>150)); gap(np.abs(z-(zl-.010)),.003,f&(y<.885)&(VV>150))
lit=np.exp(-((z-(zl+th*.62))/.0042)**4)*f*(y<.872)*(VV>150); emi+=lit[...,None]*np.array([1,.97,.92])
zh=.600+.10*(y-.6); lamp=f&(y>.585)&(y<.872)&(z>zh-.020*np.clip((y-.585)/.12,0,1))&(z<zh+.034-.006*np.clip((y-.585)/.287,0,1))      # headlamps
put(lamp,(.006,.006,.007),.06)
ztop=zh+.034-.006*np.clip((y-.585)/.287,0,1)
emi+=(.55*np.exp(-((z-(ztop-.007))/.0035)**2)*(y>.60)*(y<.862))[...,None]*lamp[...,None]*np.array([1,.97,.93])
emi+=(.05*np.exp(-(((y-.78)/.05)**2+((z-zh+.004)/.012)**2)))[...,None]*lamp[...,None]*np.array([1,.96,.9])
lip=smooth([(0,.39),(.55,.39),(.68,.38),(.76,.35),(.81,.29)]); inb=np.interp(y,[a for a,_ in lip],[b for _,b in lip])     # intake
put(f&(z<inb)&(z>.235)&(y<.81),(.005,.005,.005),.6)
put(f&(z<.235),(.014,.014,.015),.6)
for zz in (.262,.29,.318,.346,.374): put(f&(np.abs(z-zz)<.004)&(z<inb-.01)&(y<.76),(.018,.018,.019),.45)
vent=f&(y>.895)&(y<.915)&(z>.33)&(z<.55); put(vent,(.006,.006,.006),.5)
# the tail: red bar, plate recess, dark lower bumper
tl=(x>4.2)&(VV>100); zt=.965-.05*(y/.8)**2
put(tl&(np.abs(z-zt)<.034)&(x>4.35),(.012,.006,.006),.15)
emi+=(np.exp(-((z-zt-.004)/.006)**4)*tl*(y<.84)*(x>4.3))[...,None]*np.array([.9,.03,.02])
put(tl&(z<.50)&(x>4.3),(.013,.013,.014),.6)
def srgb(c): c=np.clip(c,0,1); return np.where(c<.0031308,12.92*c,1.055*c**(1/2.4)-.055)
def save(a,f,sz=(2048,1024)): Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')[::-1]).resize(sz,Image.LANCZOS).save(f)
save(srgb(col),'car_col.png'); save(np.stack([np.clip(metal/.75,0,1),rough,metal],-1),'car_orm.png'); save(srgb(emi),'car_emi.png')
# mesh, both halves
n,m=M.shape[:2]; vu=(keep-VW0)/(399-VW0); su=si/899
V=[];UV=[];Fc=[]
for sgn in (1,-1):
    o=len(V)
    for i in range(n):
        for j in range(m): V.append((M[i,j,0],sgn*M[i,j,1],M[i,j,2])); UV.append((su[i],max(0,vu[j])))
    for i in range(n-1):
        for j in range(m-1):
            q=[o+i*m+j,o+i*m+j+1,o+(i+1)*m+j+1,o+(i+1)*m+j]; Fc.append(q if sgn>0 else q[::-1])
np.savez('car_body.npz',v=np.array(V,'f4'),uv=np.array(UV,'f4'),f=np.array(Fc,'i4'))
print(len(V),len(Fc))
