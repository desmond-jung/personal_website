"""Draws the cards on the lanyards and the rug."""
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from scipy.ndimage import gaussian_filter
# ID cards, plainly made up: no portraits and nobody's logo
F='C:/Windows/Fonts/'; f=lambda n,s:ImageFont.truetype(F+n,s)
cards=[('ANDURIL','Production App.','Engineer','01',(22,23,25),(236,237,235)),('ORACLE','Analytics Software','Developer','02',(150,42,32),(250,246,240)),
       ('NETGEAR','Data Analyst','Intern','03',(52,66,120),(240,243,250)),('INTRAX','Software Developer','Intern','04',(30,104,104),(240,248,246)),('FOOTPRINT','Operations','Manager','05',(176,122,44),(252,247,236))]
for i,(c,a,b,n,bg,fg) in enumerate(cards):
    W,H=432,608; m=Image.new('RGB',(W,H),(238,237,232)); d=ImageDraw.Draw(m); d.rectangle((0,0,W,250),fill=bg); d.rounded_rectangle((W/2-44,22,W/2+44,42),10,fill=(90,90,92))
    s=74
    while d.textlength(c,f('bahnschrift.ttf',s))>W-56: s-=2
    d.text((28,232-s),c,font=f('bahnschrift.ttf',s),fill=fg); d.text((28,66),n,font=f('bahnschrift.ttf',40),fill=fg)
    d.text((28,280),a,font=f('bahnschrift.ttf',40),fill=(28,28,30)); d.text((28,326),b,font=f('bahnschrift.ttf',40),fill=(28,28,30)); d.text((28,400),'Desmond Jung',font=f('bahnschrift.ttf',32),fill=(110,110,112))
    r=np.random.RandomState(i); x=28
    while x<W-34: w=int(r.choice([3,5,8])); d.rectangle((x,484,x+w,570),fill=(28,28,30)); x+=w+int(r.choice([4,6,9]))
    m.save(f'card{i}.png')
# the rug: an old pattern worn down to the weave
W,H=1400,2000; yy,xx=np.mgrid[0:H,0:W]; r=np.random.RandomState(3); N=lambda s:(lambda a:(a-a.mean())/a.std())(gaussian_filter(r.randn(H,W),s,mode='wrap'))
u,v=xx/W,yy/H; e=np.minimum(np.minimum(u,1-u)*W,np.minimum(v,1-v)*H)
p=np.zeros((H,W))
def rose(cx,cy,R,k):
    X,Y=xx-cx,yy-cy; q=np.hypot(X,Y)/R; a=np.arctan2(Y,X); return np.clip(1-q,0,1)>0, np.sin(q*9+1.3*np.cos(k*a))*np.cos(k*a+q*4)*(q<1)
per=200
for (ox,oy,k) in ((0,0,8),(100,100,6)): 
    X=(xx+ox)%per-per/2; Y=(yy+oy)%per-per/2; q=np.hypot(X,Y)/(per*.52); a=np.arctan2(Y,X); p+=np.sin(q*10+1.2*np.cos(k*a))*np.cos(k/2*a)**2*(q<1)
bord=(e>60)&(e<190); p=np.where(bord,np.sin(xx/13.)*np.sin(yy/13.)*1.2+np.sin((xx+yy)/31.),p); p=np.where((np.abs(e-60)<7)|(np.abs(e-190)<7)|(np.abs(e-205)<3),1.6,p)
p=gaussian_filter(p,1.6); wear=np.clip(.5+.30*N(60)+.22*N(14)+.16*N(3),0,1)
t=np.clip(.5+.38*np.tanh(p*1.6)*(1-wear*.75)+.05*N(1),0,1)*.75+.25*wear
A,B=np.array([.050,.054,.062]),np.array([.33,.315,.285]); c=A+(B-A)*(t**1.25)[...,None]; c*=(1+.10*np.sin(yy*2*np.pi/4)*1.0)[...,None]*(1+.05*N(.8))[...,None]
c=np.where(c<.0031308,12.92*c,1.055*np.clip(c,1e-6,1)**(1/2.4)-.055); Image.fromarray((np.clip(c,0,1)*255).astype('uint8')).save('rug.png')
