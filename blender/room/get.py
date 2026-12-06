"""Downloads the two photographed surfaces and the evening sky from Poly Haven (all CC0)."""
import json,urllib.request,os,sys
H={'User-Agent':'Mozilla/5.0'}
def j(a): return json.load(urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/files/'+a,headers=H)))
def dl(u,f):
    if not os.path.exists(f): open(f,'wb').write(urllib.request.urlopen(urllib.request.Request(u,headers=H)).read())
    print(f,os.path.getsize(f)//1024,'KB')
os.makedirs('tex',exist_ok=True); d=j('twilight_sunset'); dl(d['hdri']['4k']['hdr']['url'],'tex/sky.hdr')
for a in ['brushed_concrete','concrete_floor_worn_001']:
    try:
        d=j(a)
        for k in ('Diffuse','nor_gl','Rough','Displacement'):
            if k in d: dl(d[k]['2k']['jpg']['url'],f'tex/{a}_{k}.jpg')
    except Exception as e: print(a,e)
