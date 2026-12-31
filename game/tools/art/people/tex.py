# Fabric tiles and strand cards, all drawn from numbers. Also paints skins from UV maps dumped by build.py (skin_<name>.npz)
import numpy as np,sys,os
from PIL import Image
from scipy import ndimage as nd
O='/home/claude/zapovia-blackout/game/public/models/hi/';os.makedirs(O,exist_ok=True);rng=np.random.default_rng(7)
def noise(n,cell,seed=0):
    """tiling smooth noise, 0..1"""
    r=np.random.default_rng(seed);k=max(1,n//cell);g=r.random((k,k));z=nd.zoom(np.pad(g,2,mode='wrap'),n/k,order=3)[int(2*n/k):int(2*n/k)+n,int(2*n/k):int(2*n/k)+n];z=z-z.min();return z/z.max()
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s;l=np.sqrt(dx*dx+dy*dy+1);return np.stack([-dx/l,dy/l,1/l],-1)*.5+.5
def save(a,n,q=88): Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).save(O+n+'.webp',quality=q,method=6);print(n,os.path.getsize(O+n+'.webp')//1024,'KB')
def fabric():
    N=512;y,x=np.mgrid[0:N,0:N]/N;t=2*np.pi
    tw=.5+.5*np.sin(t*(x*64+y*64));tw=tw*(.7+.3*np.sin(t*y*64*1)**2)+.35*noise(N,4,1)+.3*noise(N,64,2)
    wool=.5*noise(N,3,3)+.5*noise(N,8,4)+.35*noise(N,30,5)+.12*(.5+.5*np.sin(t*(x*40+y*40)))
    k=24;kx=(x*k)%1;ky=(y*k*1.3//1*0+y*32)%1;v=np.abs(kx-.5)*2;knit=np.clip(1-np.abs(((ky+v*.55)%1)-.5)*2.2,0,1)*np.sin(np.pi*kx*2%np.pi)**.5+.15*noise(N,4,6)
    te=np.zeros((N,N));pts=rng.random((5200,2))*N;rr=np.random.default_rng(3).random(5200)
    for (a,b),q in zip(pts,rr): te[int(a),int(b)]=max(te[int(a),int(b)],.5+q)
    te=nd.grey_dilation(te,footprint=np.hypot(*np.mgrid[-3:4,-3:4])<3.2,mode='wrap');te=nd.gaussian_filter(te,1.3,mode='wrap')
    co=.5+.5*np.sin(t*x*42);co=co**.6+.25*noise(N,4,8)*(co>.4)
    for n,h,s in(('twill',tw,1.6),('wool',wool,3.2),('knit',knit,2.4),('terry',te,3.),('cord',co,2.2)):
        h=(h-h.min())/(h.max()-h.min());a=normal(h,s*2);save(np.dstack([a[...,0],a[...,1],h]),n) # blue = height, used for cavity and wear
def pores():
    N=512;h=1-np.zeros((N,N));p=rng.random((7000,2))*N
    d=np.zeros((N,N))
    for a,b in p:d[int(a),int(b)]=.4+.6*rng.random()
    d=nd.gaussian_filter(d,1.1,mode='wrap')*7;r1=noise(N,14,11);r2=noise(N,9,12);lines=np.abs(r1-.5)<.035;lines2=np.abs(r2-.5)<.03
    h=1-d-.35*nd.gaussian_filter((lines|lines2).astype(float),1.,mode='wrap')+.25*noise(N,5,13);a=normal(h,1.7);h=(h-h.min())/(h.max()-h.min());save(np.dstack([a[...,0],a[...,1],h]),'pores')
def strands():
    W,H=512,512;C=4;a=np.zeros((H,W));l=np.zeros((H,W));yy=np.arange(H)
    for c in range(C):
        n=[26,18,12,7][c]
        for i in range(n):
            x0=c*128+16+rng.random()*96;am=rng.normal()*9;ph=rng.random()*6;L=H*(.62+.38*rng.random());w0=2.6+1.6*rng.random();b=.55+.45*rng.random();spread=rng.normal()*14
            xc=x0+am*np.sin(yy/H*3+ph)*yy/H+spread*(yy/H)**2;w=w0*np.clip((L-yy)/(H*.28),0,1)**.7
            for dx in range(-5,6):
                xi=np.clip(np.round(xc+dx).astype(int),c*128+2,c*128+125);cov=np.clip(w-np.abs(dx)+.5,0,1);m=cov>a[yy,xi];a[yy,xi]=np.where(m,cov,a[yy,xi]);l[yy,xi]=np.where(m,b*(1-.25*np.abs(dx)/4)*(.6+.4*yy/H),l[yy,xi])
    # color bleeds under the alpha, so mips do not go dark
    m=l>0;i=nd.distance_transform_edt(~m,return_distances=False,return_indices=True);l=l[i[0],i[1]]
    im=np.dstack([l,l,l,a]);Image.fromarray((im*255).astype(np.uint8)).save(O+'strands.webp',quality=86,method=6);print('strands')
def floral():
    N=1024;im=np.zeros((N,N,3))+np.array([.93,.9,.82]);r=np.random.default_rng(5);yy,xx=np.mgrid[0:N,0:N]
    def dab(cx,cy,rx,ry,an,col,ed=1.4):
        dx=(xx-cx+N/2)%N-N/2;dy=(yy-cy+N/2)%N-N/2;c,s=np.cos(an),np.sin(an);u=(dx*c+dy*s)/rx;v=(-dx*s+dy*c)/ry;d=np.sqrt(u*u+v*v);k=np.clip((1-d)*min(rx,ry)/ed,0,1)[...,None];im[:]=im*(1-k)+np.array(col)*(1-.25*np.clip(d,0,1)[...,None])*k
    for i in range(30):
        x,y=r.random(2)*N;z=26+r.random()*34;b=r.random()*6
        for k in range(3):a=b+k*2.1;dab(x+np.cos(a)*z,y+np.sin(a)*z,z*.62,z*.2,a,[(.25,.4,.22),(.36,.48,.25)][k%2])
        col=[(.72,.16,.18),(.85,.62,.2),(.35,.42,.66)][i%3]
        for k in range(6):a=b+k*1.047;dab(x+np.cos(a)*z*.42,y+np.sin(a)*z*.42,z*.36,z*.27,a,col)
        dab(x,y,z*.2,z*.2,0,(.35,.18,.08))
    im*=(.94+.06*noise(N,6,3))[...,None];save(im,'floral',84)
    # the scarf: a dark red ground with a border-less rose pattern
    m=im.copy();bg=np.abs(m-np.array([.93,.9,.82])).sum(-1)<.22;m[bg]=np.array([.5,.07,.09])*(.9+.1*noise(N,6,4))[bg][:,None];save(m,'scarf',84)
def printed():
    from PIL import ImageDraw,ImageFont;import glob
    f=[x for x in glob.glob('/usr/share/fonts/**/*.ttf',recursive=True) if 'Bold' in x and 'Sans' in x and 'Oblique' not in x and 'Italic' not in x][0];print(f)
    i=Image.new('L',(1024,448),0);d=ImageDraw.Draw(i)
    for s,y,h in(('HOUSING DEPT.',30,175),('ELECTRICAL  No. 12',245,150)):
        z=ImageFont.truetype(f,h);b=d.textbbox((0,0),s,font=z);l=Image.new('L',(b[2]-b[0],b[3]-b[1]),0);ImageDraw.Draw(l).text((-b[0],-b[1]),s,font=z,fill=255);i.paste(l.resize((960,h)),(32,y))
    a=np.asarray(i,np.float32)/255;n1=noise(1024,9,50)[:448];n2=noise(1024,60,51)[:448]
    for x in range(0,1024,74):a[:,x:x+7]*=.15 # stencil bridges
    a*=np.clip((n1*.6+n2*.7-.38)*5,0,1);im=np.dstack([np.ones_like(a)*.86,np.ones_like(a)*.82,np.ones_like(a)*.7,a]);Image.fromarray((im*255).astype(np.uint8)).save(O+'print.webp',quality=90)
if __name__=='__main__':
    for f in sys.argv[1:] or['fabric','pores','strands','floral']:globals()[f]()
