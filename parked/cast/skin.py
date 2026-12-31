import numpy as np,sys,glob,os
from PIL import Image
from scipy import ndimage as nd
from tex import noise,normal,O
P='/home/claude/zb/art/packs/';D='/home/claude/zb/cast3/';N=2048
SRC={'gennady':'jartur69_old_slavic_male*/Jartur*.png','tikhon':'jartur69_middleage_slavic*/Jartur*.png','officer':'old_caucasian_male/old*.png','valya':'old_caucasian_female/old*.png','olga':'middleage_caucasian_female/middle*.png'}
#        red  old  stubble(rgb,amount) tint                sat
CFG={'gennady':(.8,1.,((.62,.6,.58),.55),(1.0,.93,.88),1.05),'tikhon':(.45,.55,((.16,.14,.14),.75),(.97,.93,.86),.92),'officer':(1.1,.85,((.42,.38,.35),.6),(1.02,.92,.88),1.08),'valya':(.6,1.,None,(1.0,.94,.9),.95),'olga':(.5,.4,None,(1.02,.95,.93),1.0)}
def raster(uv,at):
    m=np.zeros((N,N,at.shape[2]),np.float32);hit=np.zeros((N,N),bool)
    q=uv.copy();q[...,0]*=N;q[...,1]=(1-q[...,1])*N
    for t,a in zip(q,at):
        x0,y0=np.floor(t.min(0)).astype(int)-1;x1,y1=np.ceil(t.max(0)).astype(int)+1;x0=max(x0,0);y0=max(y0,0);x1=min(x1,N-1);y1=min(y1,N-1)
        if x1<=x0 or y1<=y0:continue
        Y,X=np.mgrid[y0:y1+1,x0:x1+1];X=X+.5;Y=Y+.5;(ax,ay),(bx,by),(cx,cy)=t;d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
        if abs(d)<1e-9:continue
        u=((by-cy)*(X-cx)+(cx-bx)*(Y-cy))/d;v=((cy-ay)*(X-cx)+(ax-cx)*(Y-cy))/d;w=1-u-v;i=(u>-.06)&(v>-.06)&(w>-.06);s=(slice(y0,y1+1),slice(x0,x1+1));m[s][i]=(u[i,None]*a[0]+v[i,None]*a[1]+w[i,None]*a[2]);hit[s]|=i
    return m,hit
def go(n):
    z=np.load(D+f'skin_{n}.npz');pos,hit=raster(z['uv'],z['pos']);nose,chin,c,(fx,dy,top)=z['lm'];red,old,stub,tint,sat=CFG[n]
    im=np.asarray(Image.open(glob.glob(P+'*/skins/'+SRC[n])[0]).convert('RGB').resize((N,N)),np.float32)/255
    head=hit&(pos[...,2]>chin[2]-.05);avg=np.median(im[head],0) if head.any() else np.array([.8,.6,.5]);im[~nd.binary_dilation(hit,iterations=6)]=avg # what clothes cover is plain color
    x,y,zz=pos[...,0],pos[...,1],pos[...,2];shave=0
    if n in('gennady','tikhon'): # shave the painted hair off crown, neck and most of the beard: strands take its place
        fz0=zz-nose[2];fs=head&(np.abs(x)<.035)&(fz0>.065)&(fz0<.10)&(y<c[1]-dy*.6);sk=np.median(im[fs],0) if fs.sum()>50 else avg
        crown=np.clip((zz-(nose[2]+.012))/.03,0,1)*np.clip((y-(c[1]-dy*.72))/.02,0,1);nape=np.clip((y-(c[1]+.0))/.02,0,1);beard=np.clip((nose[2]-.004-zz)/.02,0,1)*np.clip((c[1]+.02-y)/.02,0,1);lips=np.exp(-((x**2/2.2+(zz-(nose[2]-.036))**2*2.2)/.016**2))*(y<c[1]-dy*.55)
        k=np.clip(np.maximum(np.maximum(crown,nape)*.88,beard*.62*(1-np.clip(lips*1.5,0,1))),0,1)*head;shave=k;low=nd.gaussian_filter(im,(9,9,0));im=im*(1-k[...,None])+(sk*(.93+.25*(low.mean(-1,keepdims=True)-.5))+(im-low)*.22)*k[...,None]
    lum=im.mean(-1);x,y,zz=pos[...,0],pos[...,1],pos[...,2];ax=np.abs(x)
    G=lambda px,py,pz,r:np.exp(-(((ax-px)**2+(y-py)**2+(zz-pz)**2)/(r*r)))*hit
    n1,n2,n3=noise(N,64,21),noise(N,18,22),noise(N,6,23)
    m=np.clip(1.0*G(0,nose[1]+.008,nose[2],.02)+.75*G(.042,nose[1]+.035,nose[2]+.002,.022)+.7*(ax>fx+.002)*head+.25*G(0,chin[1],chin[2]+.01,.02),0,1)*(.55+.6*n1)*red
    # broken veins, thin branching lines on nose and cheeks
    v=(np.exp(-((n2-.5)/.012)**2)*(n1>.45)+np.exp(-((noise(N,26,30)-.5)/.012)**2)*(n1<.6));v=nd.gaussian_filter(v,.6)*np.clip(G(0,nose[1]+.012,nose[2],.02)+G(.042,nose[1]+.035,nose[2],.02),0,1)*red*old
    im=im*np.array(tint);g=im.mean(-1,keepdims=True);im=g+(im-g)*sat
    im*=1-m[...,None]*np.array([.03,.34,.33]);im*=1-np.clip(v,0,1)[...,None]*np.array([.08,.38,.34])
    bags=G(.031,nose[1]+.03,nose[2]+.026,.0125)*(.5+.5*old);im*=1-bags[...,None]*np.array([.2,.27,.18])
    spots=((noise(N,30,40)>.77)*(n3>.3)).astype(float);im*=1-nd.gaussian_filter(spots,1.6)[...,None]*np.array([.12,.2,.26])*old*.7
    im*=(1+.07*(n1-.5)+.06*(n2-.5))[...,None] # blotches
    wt=nd.gaussian_filter(hit.astype(np.float32),7);h=(lum-nd.gaussian_filter(lum*hit,7)/np.maximum(wt,.05))*3.2*hit*(1-.7*shave) # painted wrinkles become real ones
    if stub:
        r=np.random.default_rng(4);d=(r.random((N,N))<.085).astype(np.float32);d=np.maximum(d,np.roll(d,1,0)*.8);d=nd.gaussian_filter(d,.45)*1.9;a=np.clip((nose[2]-.012-zz)/.012,0,1)*np.clip((zz-(chin[2]-.03))/.02,0,1)*(y<c[1]+.012)*head*(.5+.6*n1);lips=np.clip(G(0,nose[1]+.018,nose[2]-.038,.018)*1.6,0,1);a*=1-lips
        a=np.clip(a,0,1)*stub[1];im=im*(1-(a*.16)[...,None])+0;k=(np.clip(d,0,1)*a)[...,None];im=im*(1-k)+np.array(stub[0])*k;h+=d*a*.10
    if n in('gennady','tikhon'): # shaved shade where hair used to grow
        s=np.clip((zz-(c[2]+.02))/.02,0,1)*(y>c[1]-dy*.55)*head;im*=1-(s*.05*(n3))[...,None]
    fz=zz-nose[2];warp=(n1-.5)*.010+(n2-.5)*.003
    fore=np.exp(-((fz-.088)/.020)**2)*(y<c[1]-dy*.45)*np.clip(1-ax/.055,0,1)**.4*head;w=np.sin((fz+warp-ax*ax*2.2)*2*np.pi/.0092);h-=fore*old*np.clip(w-.45,0,1)*.42;im*=1-(fore*old*np.clip(w-.55,0,1)*.22)[...,None]
    cr=G(.057,nose[1]+.046,nose[2]+.038,.013);w=np.sin((np.arctan2(zz-(nose[2]+.036),ax-.036)+(n2-.5)*.5)*17);h-=cr*old*np.clip(w-.3,0,1)*.4;im*=1-(cr*old*np.clip(w-.4,0,1)*.15)[...,None]
    h+=(n3-.5)*.05;ed=nd.binary_erosion(hit,iterations=3);h=np.where(ed,h,0);idx=nd.distance_transform_edt(~ed,return_distances=False,return_indices=True);h=h[idx[0],idx[1]];im=im[idx[0],idx[1]];a=normal(nd.gaussian_filter(h,.8),4.6)
    oil=np.clip(.35+.55*(G(0,nose[1]+.012,nose[2]+.01,.028)+.8*fore+.6*G(.04,nose[1]+.035,nose[2]+.01,.02))+.25*(n2-.5)+.1*(lum-.6),0,1)
    for q,nm,ql in((im,'',86),(np.dstack([a[...,0],a[...,1],oil]),'_n',88)):
        f=O+f'skin_{n}{nm}.webp';Image.fromarray((np.clip(q,0,1)*255).astype(np.uint8)).save(f,quality=ql,method=4);print(f[-24:],os.path.getsize(f)//1024,'KB',flush=True)
def packs():
    L={'suit':'male_worksuit01','shoes':'shoes01','hair_dark':'short01','lashes':'eyelashes01','teeth':'teeth_base','tongue':'tongue01','boots':'culturalibre_male_boots','dress':'toigo_dress_with_tiered_skirt','feltboots':'toigo_ankle_boots_female','slip_t':'toigo_mj_cloth_shoes','slip_o':'toigo_ballet_flats','robe':'mindfront_kimono'}
    for k,d in L.items():
        for mh in glob.glob(P+f'*/*/{d}/*.mhmat')[:1]:
            for l in open(mh,errors='ignore'):
                w=l.split()
                if len(w)>1 and w[0] in('diffuseTexture','normalmapTexture'):
                    f=os.path.join(os.path.dirname(mh),' '.join(w[1:]));
                    if not os.path.exists(f):print('missing',f);continue
                    i=Image.open(f);i=i.convert('RGBA' if k in('hair_dark','lashes') else 'RGB');s={'suit':2048,'dress':2048}.get(k,1024)
                    if max(i.size)>s:i=i.resize((s,s))
                    i.save(O+k+('_n' if w[0][0]=='n' else '')+'.webp',quality=86,method=4);print(k,w[0],i.size)
if __name__=='__main__':
    for a in sys.argv[1:]:(packs() if a=='packs' else go(a))
