"""Bake → what the page loads: each picture as WebP, and for phones at half the size, no more than 1024 pixels across."""
import sys,os,shutil
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
src,dst=sys.argv[1:3]; os.makedirs(dst+'/light',exist_ok=True); T=[0,0]
GRADE={'back':(.5,.97,1.12),'left':(.5,.97,1.12),'rest':(.5,.97,1.12),'soft':(.38,1.18,1.0)}      # grey plaster and black leather, in spite of the lamp: saturation, gamma, gain
import numpy as np; from scipy.ndimage import distance_transform_edt      # the car's outline is drawn out past its edge
a=np.array(Image.open(src+'/car_raw.png')); m=a[...,3]<250; i=distance_transform_edt(m,return_distances=False,return_indices=True); Image.fromarray(a[...,:3][i[0],i[1]]).save(src+'/car.png')
for g in ('sky','drive','out','car','back','left','rest','floor','soft','furn','small'):
    m=Image.open(f'{src}/{g}.png').convert('RGB')
    if g in GRADE:
        sat,gam,gain=GRADE[g]; a=np.asarray(m,'f4')/255; y=(a@np.array((.2126,.7152,.0722),'f4'))[...,None]; m=Image.fromarray((np.clip((y+(a-y)*sat),0,1)**gam*gain*255).clip(0,255).astype('u1'))
    for k,(d,s) in enumerate(((dst,1),(dst+'/light',.5))):
        s=s if s==1 else min(s,1024/max(m.size)); n=m if s==1 else m.resize((int(m.width*s),int(m.height*s)),Image.LANCZOS); f=f'{d}/{g}.webp'; n.save(f,quality=84 if s==1 else 82,method=6); T[k]+=os.path.getsize(f)
    print(g,m.size,os.path.getsize(f'{dst}/{g}.webp')//1024,'KB')
shutil.copy(src+'/room.glb',dst+'/room.glb'); print('total KB',T[0]//1024,'light',T[1]//1024,'model',os.path.getsize(dst+'/room.glb')//1024)
