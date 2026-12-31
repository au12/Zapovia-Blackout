import sys;sys.path.insert(0,'/home/claude/zb/scene/people')
from garment import *
import numpy as np,random
D='/home/claude/zb/scene/people/';OUT='/home/claude/zb/scene/people/out/';os.makedirs(OUT,exist_ok=True)
CAST['gennady'][0]['age']=.97;V=Vector
def new(name,verts,faces,uvs=None,mat='x',col=None):
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(v) for v in verts],[],faces);o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o)
    if uvs is not None:
        l=me.uv_layers.new(name='UVMap');
        for p in me.polygons:
            for li in p.loop_indices:l.data[li].uv=uvs[me.loops[li].vertex_index]
    for p in me.polygons:p.use_smooth=True
    bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=bm.faces) if not name.startswith('cards') else None;bm.to_mesh(me);bm.free();setmat(o,mat);return o
def setmat(o,m):
    k=bpy.data.materials.get(m) or bpy.data.materials.new(m);o.data.materials.clear();o.data.materials.append(k)
    for p in o.data.polygons:p.material_index=0
def folds(o,rig,amp=1.,legs=False):
    "wrinkles where cloth really makes them: elbows, the pull between the armpits, slack above the waist, stacked trouser legs"
    from mathutils import noise
    B=rig.data.bones;me=o.data;n=len(me.vertices);NO=np.empty(n*3);me.vertices.foreach_get('normal',NO);NO=NO.reshape(n,3);CO=np.empty(n*3);me.vertices.foreach_get('co',CO);CO=CO.reshape(n,3)
    el=B['lowerarm_l'].head_local;sh=B['upperarm_l'].head_local;hz=B['pelvis'].head_local.z;kn=B['calf_l'].head_local;an=B['foot_l'].head_local;gi=o.vertex_groups['armw'].index if 'armw' in o.vertex_groups else -1
    ridge=lambda x:(1-abs(math.sin(x)))**1.6
    for i in range(n):
        x,y,z=CO[i];s_=1 if x>0 else -1;ax=abs(x);p=V((x,y,z));w=noise.noise(p*7)*1.3+noise.noise(p*17)*.5;d=0
        aw=next((g.weight for g in me.vertices[i].groups if g.group==gi),0) if gi>=0 else 0
        if legs:
            if z<hz-.12:
                a=math.atan2(y-(kn.y),ax-kn.x);k=math.exp(-((z-kn.z)/.10)**2);d+=.010*k*ridge(z*52+a*1.1+w*1.6)*(.5+.5*math.cos(a-1.9)) if True else 0
                k=math.exp(-max(0,z-an.z-.03)/.10);d+=.013*k*ridge(z*60+math.sin(a+s_)*1.4+w*1.8)
                k=math.exp(-((z-(hz-.17))/.07)**2);d+=.007*k*ridge(z*45-ax*30+w*2)
            d+=.003*w
        elif aw>.5:
            a=math.atan2(y-el.y,ax-el.x);k=math.exp(-((z-el.z)/.085)**2);d+=.013*k*ridge(z*50+math.sin(a)*1.5+w*1.5);k=math.exp(-max(0,z-(B['hand_l'].head_local.z+.02))/.07);d+=.011*k*ridge(z*70+math.sin(a+1)*.9+w*1.7);k=math.exp(-((z-(sh.z-.07))/.06)**2);d+=.007*k*ridge(z*40+a*1.3+w*2);d+=.003*w
        else:
            if y>-.02: # the back: folds run from each armpit down and across
                r=math.hypot(ax-(sh.x-.01),z-(sh.z-.11));t=math.atan2(sh.z-.11-z,(sh.x-.01)-ax);d+=.011*math.exp(-r/.17)*ridge(t*5.2+w*1.1)*min(1,r/.03)
            k=math.exp(-((z-(hz+.13))/.075)**2);d+=.013*k*ridge(z*44+w*2.3+x*4);k=1 if z<hz+.02 else 0;d+=.006*k*ridge(math.atan2(x,-y)*8+w*2);d+=.0035*w
        if not legs and aw<.5 and y>0 and ax<.14 and B['spine_03'].head_local.z-.06<z<B['spine_03'].head_local.z+.09:d*=.3
        CO[i]+=NO[i]*d*amp
    me.vertices.foreach_set('co',CO.ravel());me.update()
def belt(j,z,w,gap,mat,rig,tilt=0,n=72):
    bv=tree([j]);pts=[]
    for i in range(n):
        a=2*math.pi*i/n;d=V((math.sin(a),-math.cos(a),0));r=bv.ray_cast(V((0,0,z+tilt*math.cos(a))),d,.235);pts.append(r[3] if r[0] is not None else None)
    m=sorted(p for p in pts if p)[len([p for p in pts if p])//2];pts=[p or m for p in pts];pts=[max(pts[(i+k)%n] for k in(-1,0,1)) for i in range(n)];pts=[sum(pts[(i+k)%n] for k in(-2,-1,0,1,2))/5+gap for i in range(n)];vs=[];fs=[];uv=[]
    for o_,h in((-.005,-w),(0,-w+.001),(.0015,-w*.6),(.0015,w*.6),(0,w-.001),(-.005,w)):
        for i in range(n+1):a=2*math.pi*i/n;r=pts[i%n]+o_;vs.append(V((math.sin(a)*r,-math.cos(a)*r,z+tilt*math.cos(a)+h)));uv.append((i/n,h*4))
    for k in range(5):
        for i in range(n):fs.append((k*(n+1)+i,k*(n+1)+i+1,(k+1)*(n+1)+i+1,(k+1)*(n+1)+i))
    at=lambda deg:(lambda a,r:(V((math.sin(a)*r,-math.cos(a)*r,z+tilt*math.cos(a))),V((math.sin(a),-math.cos(a),0)),a))(math.radians(deg),pts[int(round(deg/360*n))%n])
    return new('belt',vs,fs,uv,mat),at
class Face:
    def __init__(s,b,rig):
        s.b=b;s.rig=rig;ws=weights(b);s.vs=[v.co.copy() for v in b.data.vertices];s.hv=[i for i,d in enumerate(ws) if W(d,'head')>.6];s.bv=tree([b])
        h=[s.vs[i] for i in s.hv];s.nose=min(h,key=lambda v:v.y);s.top=max(v.z for v in h);sk=[v for v in h if v.z>s.nose.z+.055 and abs(v.x)<.12];s.x=max(abs(v.x) for v in sk);y=[v.y for v in sk];s.cy=(min(y)+max(y))/2;s.dy=(max(y)-min(y))/2;s.chin=min((v for v in h if v.y<s.cy-.03),key=lambda v:v.z);s.c=V((0,s.cy,s.nose.z+.045))
    def front(s,x,z): r=s.bv.ray_cast(V((x,-1,z)),V((0,1,0)));return r[0],r[1]
    def shell(s,d): # from the middle of the skull outward
        d=V(d).normalized();r=s.bv.ray_cast(s.c+d*.4,-d);return r[0],r[1]
def cards(name,roots,mat,seg=5):
    """roots: (point, normal, direction, length, width, droop, kind)"""
    vs=[];fs=[];uv=[];nn=[]
    for p,n,d,L,w,dr,k in roots:
        d=(d-n*d.dot(n)*.55).normalized();side=d.cross(n).normalized();q=p-d*.002;a=len(vs)
        for i in range(seg+1):
            t=i/seg;ww=w*(1-.35*t);bow=n*(.18*w*4*t*(1-t));up=n*(.0012+min(.0045,.09*L)*math.sin(math.pi*min(1,t*.85)));vs+=[q-side*ww/2+up,q+side*ww/2+up];uv+=[(k*.25+.02,1-t),(k*.25+.23,1-t)];nn+=[(n*1.1-side*.45+d*.15).normalized(),(n*1.1+side*.45+d*.15).normalized()]
            d=(d+V((0,0,-dr/seg))).normalized();q=q+d*L/seg
        for i in range(seg):fs.append((a+2*i,a+2*i+1,a+2*i+3,a+2*i+2))
    o=new(name,vs,fs,uv,mat);o.data.normals_split_custom_set_from_vertices(nn);return o
def hugged(name,roots,mat,F,seg=8,off=.0022):
    "roots: (point, direction, length, width, kind, lift): each strand is led along the skull, and hangs free below its edge"
    vs=[];fs=[];uv=[];nn=[]
    for p,d,L,w,k,lift in roots:
        a=len(vs);q=p.copy();n=(p-F.c).normalized();d=V(d).normalized();rad=(p-F.c).length
        for i in range(seg+1):
            t=i/seg;e=(q-F.c).normalized();h,hn=F.shell(e)
            if h is not None and ((h-F.c).length>rad+.010 or (h-F.c).length>.17):h=F.c+e*rad;hn=e # an ear or a shoulder is in the way
            if h is not None and q.z>F.nose.z-.045:
                rad=(h-F.c).length
                n=hn if hn.dot(e)>0 else -hn;q=h+n*(off+lift*math.sin(math.pi*min(1,t*1.05))+.0004*(len(vs)%7))
            d=(d-n*d.dot(n)).normalized() if q.z>F.nose.z-.045 else (d+V((0,0,-.35))).normalized();side=d.cross(n).normalized();ww=w*(1-.55*t*t)
            vs+=[q-side*ww/2-n*.0007,q+side*ww/2-n*.0007];uv+=[(k*.25+.02,1-t),(k*.25+.23,1-t)];nn+=[(n*1.1-side*.4).normalized(),(n*1.1+side*.4).normalized()];q=q+d*L/seg
        for i in range(seg):fs.append((a+2*i,a+2*i+1,a+2*i+3,a+2*i+2))
    o=new(name,vs,fs,uv,mat);o.data.normals_split_custom_set_from_vertices(nn);return o
def combed(n,cond,dirf,L,w,mat,lift=.001,kinds=(0,0,1),seg=8,sort=None):
    r=[];k=0
    while len(r)<n and k<n*60:
        k+=1;d=V((rnd.gauss(0,1),rnd.gauss(0,1),rnd.gauss(0,1))).normalized()
        if not cond(d):continue
        p,nn=F.shell(d)
        if p is None or p.z<F.nose.z-.05:continue
        r.append((p,dirf(d,p),L*rnd.uniform(.75,1.15),w*rnd.uniform(.75,1.25),rnd.choice(kinds),lift))
    o=hugged('cards_h',r,mat,F,seg);put(mat,rigid(o,'head',rig))
def keep_big(bm):
    seen=set();best=[]
    for v in bm.verts:
        if v in seen:continue
        st=[v];isl=[];seen.add(v)
        while st:
            a=st.pop();isl.append(a)
            for e in a.link_edges:
                o=e.other_vert(a)
                if o not in seen:seen.add(o);st.append(o)
        if len(isl)>len(best):best=isl
    keep=set(best);bmesh.ops.delete(bm,geom=[v for v in bm.verts if v not in keep],context='VERTS')
def tuck(b,cover,by,reach=.035):
    "skin under loose cloth steps back a little, in every face shape too"
    bv=tree(cover);ww=weights(b);keys=b.data.shape_keys.key_blocks if b.data.shape_keys else [];n=0
    for v in b.data.vertices:
        if W(ww[v.index],'hand')>.5 or W(ww[v.index],*ARM)<.1:continue
        r=bv.ray_cast(v.co-v.normal*.01,v.normal,reach)
        if r[0] is None:continue
        d=v.normal*-by;v.co+=d;n+=1
        for k in keys:k.data[v.index].co+=d
    print('tucked',n)
def rigid(o,bone,rig):
    for g in list(o.vertex_groups):o.vertex_groups.remove(g)
    g=o.vertex_groups.new(name=bone);g.add(list(range(len(o.data.vertices))),1,'REPLACE');a=o.modifiers.new('Armature','ARMATURE');a.object=rig;return o
def neckcollar(under,b,rig,mat,gap=30,stand=.030,fall=.050,point=.022,off=.030,n=64):
    "a folded collar of one piece: stands around the neck, turns over, a little longer at its points"
    bv=tree(under);z0=nk-.012;cy=B['neck_01'].head_local.y+.006;vs=[];fs=[];uv=[];rad=[]
    A=[math.radians(gap+(360-2*gap)*i/n) for i in range(n+1)]
    for a in A:
        d=V((math.sin(a),-math.cos(a),0));z=z0-.020*math.cos(a)-.004;best=0
        for dz in(-.012,0,.02,.04):
            r=bv.ray_cast(V((0,cy,z+dz)),d,.16)
            if r[0]:best=max(best,min(r[3],.088))
        rad.append(best or .065)
    for _ in range(6):rad=[(rad[max(i-1,0)]+2*rad[i]+rad[min(i+1,n)])/4 for i in range(n+1)]
    for i,a in enumerate(A):
        d=V((math.sin(a),-math.cos(a),0));z=z0-.020*math.cos(a)-.004;e=min(i,n-i)/n;tip=max(0,1-e/.12);r=rad[i]
        P=[(r+.016,-.030),(r+.010,-.012),(r+.007,.006),(r+.006,stand*.8),(r+.009,stand),(r+.014,stand+.001),(r+.020,stand-.006),(r+.028,stand-fall*.45),(r+.037+.006*tip,stand-fall-point*tip*.6),(r+.040+.008*tip,stand-fall-point*tip),(r+.036+.007*tip,stand-fall-point*tip+.001),(r+.024,stand-fall*.5),(r+.014,stand-.010)]
        for k,(x,h) in enumerate(P):vs.append(V((0,cy,z+h+.0025*math.sin(a*5+k)))+d*(x+.0015*math.sin(a*9)));uv.append((a*.1,k*.012))
    m=len(P)
    for i in range(n):
        for k in range(m-1):q=i*m+k;fs.append((q,q+m,q+m+1,q+1))
    fs+=[tuple(range(4,m)),tuple(range(n*m+4,n*m+m))[::-1]];o=new('collar',vs,fs,uv,mat);bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free();bind(o,b,rig,2,0);return o
def skirtlike(o,A,ix):
    for l in('thigh_l','thigh_r'):A[:,ix['pelvis']]+=A[:,ix[l]]*.45;A[:,ix[l]]*=.55
def soft_(o):bind(o,b,rig,1,0);return o
def ringat(z,gap,n=56):
    "radius of the head by angle at this height, a little generous"
    r=[]
    for i in range(n):
        a=2*math.pi*i/n;d=V((math.sin(a),-math.cos(a),0));q=F.bv.ray_cast(V((0,F.cy,z))+d*.3,-d);r.append((q[0]-V((0,F.cy,z))).length if q[0] else F.x)
    m=sorted(r)[n//2];r=[min(x,m*1.35) for x in r];r=[max(r[(i+k)%n] for k in(-1,0,1)) for i in range(n)];return [sum(r[(i+k)%n] for k in(-2,-1,0,1,2))/5+gap for i in range(n)]
def lathe(prof,sx,sy,c,n=56,mat='x',cap=False,wob=None,rr=None):
    vs=[];uv=[];fs=[]
    for j,(r,z) in enumerate(prof):
        for i in range(n+1):
            a=2*math.pi*i/n;k=wob(a,j) if wob else (1,0);vs.append(V((c.x+math.sin(a)*(rr[i%n]+r)*k[0],c.y-math.cos(a)*(rr[i%n]+r)*k[0],c.z+z+k[1])) if rr else V((c.x+math.sin(a)*(sx+r)*k[0],c.y-math.cos(a)*(sy+r)*k[0],c.z+z+k[1])));uv.append((i/n*.6,z*1.5+j*.01))
    for j in range(len(prof)-1):
        for i in range(n):fs.append((j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i))
    return new('l',vs,fs,uv,mat)
def prim(kind,loc,scale,mat,rot=(0,0,0),seg=16,bev=0):
    bm=bmesh.new()
    if kind=='box':bmesh.ops.create_cube(bm,size=1)
    elif kind=='ball':bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=max(6,seg//2),radius=.5)
    else:bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=.5,radius2=.5,depth=1)
    from mathutils import Euler
    for v in bm.verts:v.co=V((v.co.x*scale[0],v.co.y*scale[1],v.co.z*scale[2]))
    if bev:bmesh.ops.bevel(bm,geom=list(bm.edges),offset=bev,segments=2,affect='EDGES')
    M=Matrix.Translation(V(loc))@Euler(rot).to_matrix().to_4x4();bm.transform(M);me=bpy.data.meshes.new('p');bm.to_mesh(me);bm.free();o=bpy.data.objects.new('p',me);bpy.context.scene.collection.objects.link(o);cube(o)
    for p in me.polygons:p.use_smooth=kind!='box' or bev>0
    setmat(o,mat);return o
def tube(pts,rad,mat,flat=1,ring=12,sub=6):
    from mathutils.geometry import interpolate_bezier as ib
    P=[];n=len(pts)
    for i in range(n-1):
        a,b=pts[i],pts[i+1];t0=(b-pts[i-1])/6 if i else (b-a)/3;t1=(pts[i+2]-a)/6 if i+2<n else (b-a)/3;P+=ib(a,a+t0,b-t1,b,sub+1)[:-1]
    P.append(pts[-1]);vs=[];fs=[];uv=[];up=V((0,-1,0));L=0
    for i,p in enumerate(P):
        d=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized();s=d.cross(up).normalized();u=s.cross(d);f=i/(len(P)-1)*(len(rad)-1);k=min(int(f),len(rad)-2);r=rad[k]+(rad[k+1]-rad[k])*(f-k);L+=(p-P[max(i-1,0)]).length
        for j in range(ring):
            a=2*math.pi*j/ring;vs.append(p+s*math.cos(a)*r+u*math.sin(a)*r*flat);uv.append((j/ring*2*math.pi*r,L))
    for i in range(len(P)-1):
        for j in range(ring):fs.append((i*ring+j,i*ring+(j+1)%ring,(i+1)*ring+(j+1)%ring,(i+1)*ring+j))
    fs+=[tuple(range(ring))[::-1],tuple(range(len(vs)-ring,len(vs)))];return new('t',vs,fs,uv,mat)
def cube(o,k=1.):
    me=o.data;l=me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n=p.normal;ax=max(range(3),key=lambda i:abs(n[i]))
        for li in p.loop_indices:
            c=me.vertices[me.loops[li].vertex_index].co;l.data[li].uv=((c.y,c.z) if ax==0 else (c.x,c.z) if ax==1 else (c.x,c.y));l.data[li].uv*=k
def cyl(o,k=1.,R=.16,RA=.06):
    """cloth around the body or an arm: unrolled, so the weave runs straight"""
    me=o.data;l=me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        c=p.center;arm=abs(c.x)>.2 and c.z<1.42;cx=math.copysign(.27,c.x) if arm else 0;r=RA if arm else R;a0=math.atan2(c.x-cx,-(c.y))
        for li in p.loop_indices:
            q=me.vertices[me.loops[li].vertex_index].co;a=math.atan2(q.x-cx,-q.y);a+=2*math.pi*round((a0-a)/(2*math.pi));l.data[li].uv=(a*r*k,q.z*k)
def ao(objs,rays=11,far=.2):
    """light that never gets into folds, plus grime: in the vertex colors"""
    bv=tree([o for o in objs if not o.name.startswith(('hair','cards','lash','brow'))]);rng=random.Random(3);ds=[]
    while len(ds)<rays:
        d=V((rng.gauss(0,1),rng.gauss(0,1),rng.gauss(0,1)));
        if d.length>.1:ds.append(d.normalized())
    from mathutils import noise
    memo={};q8=lambda c:(round(c.x*150),round(c.y*150),round(c.z*150))
    for o in objs:
        me=o.data;n_=len(me.vertices);CO=np.empty(n_*3);NO=np.empty(n_*3);me.vertices.foreach_get('co',CO);me.vertices.foreach_get('normal',NO);out=np.ones((n_,4),np.float32);kind=me.materials[0].name if me.materials else '';soft=kind.startswith(('hair','cards','lash','brow','eyes'))
        for i_ in range(n_):
            vc=V(CO[i_*3:i_*3+3]);vn=V(NO[i_*3:i_*3+3]);h=0;t=0;key=None
            if not soft:key=q8(vc)+(round(vn.x*1.5),round(vn.y*1.5),round(vn.z*1.5));h,t=memo.get(key,(0,0))
            if not soft and t==0:
                p=vc+vn*.004
                for d in ds:
                    c=d.dot(vn);q=d if c>0 else -d;c=abs(c);t+=c;r=bv.ray_cast(p,q,far)
                    if r[0] is not None:h+=c*(1-r[3]/far*.6)
                memo[key]=(h,t)
            k=1-.85*h/max(t,1e-6);g=1
            if not soft and kind not in('skin','teeth','tongue','eyes'):
                n=noise.noise(vc*9)*.5+noise.noise(vc*31)*.25;g=1+.16*n;hem=max(0,1-vc.z/.5)*.25;g*=1-hem*(.6+n)
            out[i_]=(k*g,k*g*(.99 if g<1 else 1),k*g*(.97 if g<1 else 1),1)
        a=me.color_attributes.new('Col','FLOAT_COLOR','POINT');a.data.foreach_set('color',out.ravel());print('ao',o.name,n_,flush=True)
def hide_skin(b,cover,only=None,sure=None,never=None):
    bv=tree(cover);off=[]
    ww=weights(b)
    for v in b.data.vertices:
        r=bv.ray_cast(v.co-v.normal*.012,v.normal,.07);off.append(r[0] is not None and W(ww[v.index],'hand','thumb_01','thumb_02','thumb_03','index_01','index_02','index_03','middle_01','middle_02','middle_03','ring_01','ring_02','ring_03','pinky_01','pinky_02','pinky_03')<.25 and not(never and never(ww[v.index],v.co)) and (only is None or only(ww[v.index],v.co)))
    bm=bmesh.new();bm.from_mesh(b.data);bm.verts.ensure_lookup_table();sr=[bool(sure and sure(ww[v.index],v.co)) for v in b.data.vertices];off=[s_ or (o and all(off[e.other_vert(bm.verts[i]).index] for e in bm.verts[i].link_edges)) for i,(o,s_) in enumerate(zip(off,sr))]
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if all(off[v.index] for v in f.verts)],context='FACES');bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS');bm.to_mesh(b.data);bm.free();print('skin left',len(b.data.polygons))
def follow(objs,b,F,lower=()):
    """face shapes for what sits on the face: they move as the skin under them does"""
    keys=[k for k in b.data.shape_keys.key_blocks][1:];base=np.array([v.co[:] for v in b.data.shape_keys.key_blocks[0].data]);deltas=[(k.name,np.array([v.co[:] for v in k.data])-base) for k in keys]
    from mathutils.interpolate import poly_3d_calc
    chinv=min(range(len(base)),key=lambda i:(V(base[i])-F.chin).length)
    for o in objs:
        me=o.data;ix=[];low=o in lower;mid=sorted(v.co.z for v in me.vertices)[len(me.vertices)//2] if low else 0
        bv=F.bv
        for v in me.vertices:
            if low:ix.append(([chinv],[1.]) if (v.co.z<mid or 'tongue' in o.name) else ([],[]));continue
            root=v.co
            if o.name.startswith('cards'):root=me.vertices[v.index//12*12].co
            p,n,f,d=bv.find_nearest(root);pv=list(b.data.polygons[f].vertices) if f<len(b.data.polygons) else [];ix.append((pv,poly_3d_calc([V(base[i]) for i in pv],p)))
        o.shape_key_add(name='Basis')
        for n,dl in deltas:
            if low and 'mouth' not in n:continue
            m=np.array([sum((dl[i]*w for i,w in zip(*q)),np.zeros(3)) for q in ix]) if len(ix) else None
            if np.abs(m).max()<2e-4:continue
            k=o.shape_key_add(name=n)
            for i,x in enumerate(m):k.data[i].co=me.vertices[i].co+V(x)
def dump(b,name):
    me=b.data;me.calc_loop_triangles();uv=me.uv_layers[0].data;t=[(l,me.loops[l].vertex_index) for q in me.loop_triangles for l in q.loops]
    np.savez(D+f'skin_{name}.npz',uv=np.array([uv[l].uv[:] for l,_ in t]).reshape(-1,3,2),pos=np.array([me.vertices[v].co[:] for _,v in t]).reshape(-1,3,3),lm=np.array([F.nose[:],F.chin[:],F.c[:],(F.x,F.dy,F.top)]))
def finish(name,rig,groups):
    objs=[]
    for mat,l in groups.items():
        l=[o for o in l if o]
        if not l:continue
        if len(l)>1:
            bpy.ops.object.select_all(action='DESELECT')
            for o in l:o.select_set(True)
            bpy.context.view_layer.objects.active=l[0];bpy.ops.object.join()
        o=l[0];setmat(o,mat);o.name=mat;objs.append(o)
    t=time.time();ao(objs);print('ao',round(time.time()-t,1));n=0
    for o in objs:
        o.data.calc_loop_triangles();n+=len(o.data.loop_triangles);print(o.name,len(o.data.loop_triangles),end='; ');o.parent=rig
        if not any(m.type=='ARMATURE' for m in o.modifiers):a=o.modifiers.new('Armature','ARMATURE');a.object=rig
    print('\n==',name,n)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs+[rig]:o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT+name+'.glb',use_selection=True,export_image_format='NONE',export_animations=False,export_morph_normal=False,export_try_sparse_sk=True,export_try_omit_sparse_sk=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
    print(name,os.path.getsize(OUT+name+'.glb')//1024,'KB',flush=True)

ORDER=['gennady','valya','olga','tikhon','officer'];nx_=D+'next';name=open(nx_).read().strip() if os.path.exists(nx_) else sys.argv[1];os.path.exists(nx_) and os.remove(nx_);print('building',name,flush=True);t0=time.time();rnd=random.Random(5)
b,rig,objs=human(name);pose(rig,objs);bpy.context.view_layer.update();O={o.name.split('.')[-1]:o for o in objs};B=rig.data.bones;F=Face(b,rig)
hip=B['pelvis'].head_local.z;ch=B['spine_03'].head_local.z;nk=B['neck_01'].head_local.z;ws=weights(b);G={};cov=[];facial=[]
def put(m,*l):G.setdefault(m,[]).extend(l)
def fr(z,x=0,ex=()):
    r=tree([o for o in ex]).ray_cast(V((x,-1,z)),V((0,1,0)));return r[0].y if r[0] else F.cy
def lip(k): return F.nose.z-.02+k
jit=lambda s:rnd.uniform(-s,s)
def stache(L,W,droop,mat,n,spread=.05,thick=1.):
    r=[]
    for i in range(n):
        x=rnd.uniform(-1,1);x=math.copysign(abs(x)**.8,x)*spread;p,nn=F.front(x,lip(rnd.uniform(-.011*thick,.004)) -abs(x)*.14)
        if p is None:continue
        d=V((x*22+jit(.25),-.25,-.75+abs(x)*4));r.append((p-nn*0,nn,d.normalized(),L*(.62+abs(x)/spread*.75)*rnd.uniform(.8,1.1),W*rnd.uniform(.7,1.2),droop*(.5+abs(x)/spread),rnd.choice([0,0,1,1,2])))
        if rnd.random()<.6:r.append((p+nn*.004,nn,(d+nn*.35).normalized(),L*(.6+abs(x)/spread*.7),W,droop*1.2,rnd.choice([1,2])))
    o=cards('cards_st',r,mat);facial.append(o);put(mat,rigid(o,'head',rig))
def brows(L,n,mat,bush=1.):
    e=[v.co.copy() for v in O[next(k for k in O if k.startswith('eyebrow'))].data.vertices];r=[]
    for i in range(n):
        q=rnd.choice(e);p,nn=F.front(q.x,q.z+jit(.003))
        if p is None:continue
        s=1 if q.x>0 else -1;r.append((p,nn,V((s*(1+jit(.4)),-.35*bush,.55-abs(q.x)*14+jit(.5))).normalized(),L*rnd.uniform(.7,1.3),.0021,.4*bush,rnd.choice([0,1,1,2])))
    o=cards('cards_br',r,mat,5)
    # 'follow' finds the root by blocks of 12: pad with the same count
    facial.append(o);put(mat,rigid(o,'head',rig))
def scalp(n,cond,dirf,L,w,droop,mat,lift=.0,kinds=(0,0,1)):
    r=[];k=0
    while len(r)<n and k<n*40:
        k+=1;d=V((rnd.gauss(0,1),rnd.gauss(0,1),rnd.gauss(0,1))).normalized()
        if not cond(d):continue
        p,nn=F.shell(d)
        if p is None or p.z<F.nose.z-.05:continue
        r.append((p+nn*lift,nn,dirf(d,p),L*rnd.uniform(.7,1.15),w*rnd.uniform(.7,1.2),droop,rnd.choice(kinds)))
    o=cards('cards_h',r,mat);put(mat,rigid(o,'head',rig))
put('eyes',O['high-poly']);put('lashes',O['eyelashes01']);put('teeth',O['teeth_base']);put('tongue',O['tongue01'])

if name=='gennady':
    suit=O['male_worksuit01'];put('suit',suit);put('shoes',O['shoes01']);bpy.data.objects.remove(O['short02'])
    j=garment('jacket',b,rig,[b,suit],hip-.01,skirt=.09,flare=.03,rings=3,off=.022,front=lambda z:.05+max(0,ch+.12-z)*.10,grow=.085,stiff=5,frames=26,neckcut=.0);zb=hip+.045
    for v in j.data.vertices: # the tool belt gathers it
        if abs(v.co.x)<.235 and abs(v.co.z-zb)<.08:k=math.exp(-((v.co.z-zb)/.03)**2)*.06;v.co.x*=1-k;v.co.y*=1-k
    folds(j,rig);bind(j,b,rig);cyl(j);put('jacket',j,neckcollar([b],b,rig,'jacket',34))
    bpy.context.view_layer.objects.active=suit;m=suit.modifiers.new('u','SUBSURF');m.levels=1;bpy.ops.object.modifier_move_to_index(modifier='u',index=0);bpy.ops.object.modifier_apply(modifier='u')
    folds(suit,rig,1.,True)
    be,at_=belt(j,zb,.024,.003,'leather',rig,.012);put('leather',rigid(be,'pelvis',rig));q,nn,a_=at_(2);put('steel',rigid(prim('box',q+nn*.004,(.058,.008,.052),'steel',(0,0,a_),bev=.003),'pelvis',rig));put('leather',rigid(prim('box',q+nn*.0075,(.036,.005,.03),'leather',(0,0,a_),bev=.002),'pelvis',rig))
    q,nn,a_=at_(118);c_=q+nn*.022+V((0,0,-.055)) # pouch on the right behind the hip, with the tools the player sees all day
    put('leather',rigid(prim('box',c_,(.105,.044,.13),'leather',(0,0,a_),bev=.010),'pelvis',rig),rigid(prim('box',c_+nn*.018+V((0,0,-.025)),(.085,.026,.075),'leather',(0,0,a_),bev=.008),'pelvis',rig))
    t_=V((math.cos(a_),math.sin(a_),0))
    for dx,col in((-.034,'red'),(-.018,'red')):put(col,rigid(tube([c_+t_*dx+V((0,0,.04)),c_+t_*(dx*1.35)+V((0,0,.085)),c_+t_*(dx*1.1)+V((0,0,.125))],[.0075,.0085,.006],col,.7,10),'pelvis',rig))
    put('steel',rigid(prim('cyl',c_+t_*.012+V((0,0,.07)),(.006,.006,.06),'steel'),'pelvis',rig));put('gold',rigid(prim('cyl',c_+t_*.012+V((0,0,.112)),(.021,.021,.055),'gold',(0,0,0),8,.004),'pelvis',rig));put('bone',rigid(prim('box',c_+t_*.036+V((0,0,.085)),(.016,.012,.07),'bone',(0,.12,a_),bev=.003),'pelvis',rig))
    q,nn,a_=at_(222);c_=q+nn*.016+V((0,0,-.062));t_=V((math.cos(a_),math.sin(a_),0)) # a coil of wire on the other side
    for k in range(4):put('wire',rigid(tube([c_+nn*(.004*k)+t_*(math.cos(u)*(.052-.002*k))+V((0,0,math.sin(u)*(.056-.0015*k)+.002*k)) for u in [i*math.pi/8 for i in range(17)]],[.0042,.0042],'wire',1,7,2),'pelvis',rig))
    put('leather',rigid(prim('box',c_+V((0,0,.054))+nn*.006,(.022,.030,.034),'leather',(0,0,a_),bev=.004),'pelvis',rig))
    # stencil on his back
    bv=tree([j]);vs=[];fs=[];uv=[];nx,nz=30,12;zt=ch+.075;w_=.128
    for i in range(nz+1):
        for k in range(nx+1):
            x=(1-2*k/nx)*w_;zz=zt-.112*i/nz;r=bv.ray_cast(V((x,1,zz)),V((0,-1,0)));vs.append(r[0]+r[1].normalized()*.0022 if r[0] else V((x,.1,zz)));uv.append((k/nx,1-i/nz))
    for i in range(nz):
        for k in range(nx):a_=i*(nx+1)+k;fs.append((a_,a_+nx+1,a_+nx+2,a_+1))
    pr=new('print',vs,fs,uv,'print');bind(pr,b,rig,4,0);put('print',pr);hide_skin(suit,[j],lambda w,p:W(w,'upperarm','clavicle')>.15 or p.y>F.cy+.0,lambda w,p:W(w,'upperarm','lowerarm')>.2 or (p.y>F.cy-.01 and p.z>hip+.09));cov=[suit,j]
    stache(.034,.009,1.1,'cards:gray',210,.047,1.25);brows(.017,150,'cards:gray',1.5)
    side=lambda d:(d.z<.62 and d.y>-.35 and d.z>-.75 and not(abs(d.x)>.8 and d.z<-.12 and d.y<.25)) # bald on top
    scalp(560,side,lambda d,p:V((d.x*.7+jit(.35),.35+d.y*.5,-.75+jit(.3))),.05,.017,.5,'cards:gray',.001)
    if 0:scalp(26,lambda d:d.z>.8 and d.y>-.5,lambda d,p:V((.8,.3+jit(.5),.25+jit(.3))),.055,.012,.3,'cards:gray',.001,(3,3,2))
    # ears are hairy too
    # headlamp
    z=F.c.z+.052;put('red',rigid(lathe([(.002,-.013),(.006,-.012),(.0065,0),(.006,.012),(.002,.013)],0,0,V((0,F.cy,z)),mat='red',rr=ringat(z,.0005)),'head',rig));y=F.cy-F.dy-.012
    put('black',rigid(prim('box',(0,y,z),(.062,.02,.044),'black',bev=.004),'head',rig),rigid(prim('cyl',(0,y-.018,z),(.05,.05,.026),'black',(math.pi/2,0,0),28),'head',rig));put('lens',rigid(prim('cyl',(0,y-.0315,z),(.041,.041,.002),'lens',(math.pi/2,0,0),28),'head',rig));put('steel',rigid(tube([V((math.cos(a)*.0225,y-.032,z+math.sin(a)*.0225)) for a in [i*math.pi/8 for i in range(17)]],[.0022,.0022],'steel',1,8,2),'head',rig))
    # tie over the shirt, tucked behind the bib
    pts=[];z0=nk-.035
    for dz in(0,.05,.1,.16,.22):pts.append(V((dz*.03,fr(z0-dz,0,[suit,b])-.008,z0-dz)))
    t=tube(pts,[.012,.018,.023,.028,.03],'tie',.22,14);kn=prim('ball',(0,pts[0].y-.003,z0+.004),(.034,.026,.03),'tie');[bind(o,b,rig,1,0) for o in(t,kn)];put('tie',t,kn)
    m=(.125,fr(ch+.03,.125,[j,suit])-.006,ch+.03);put('red',rigid(prim('box',(m[0],m[1],m[2]+.02),(.03,.005,.036),'red',bev=.001),'spine_03',rig));put('gold',rigid(prim('box',(m[0],m[1]-.001,m[2]+.02),(.007,.006,.037),'gold'),'spine_03',rig),rigid(prim('cyl',(m[0],m[1]-.001,m[2]-.018),(.037,.037,.005),'gold',(math.pi/2,0,0),10),'spine_03',rig),rigid(prim('cyl',(m[0],m[1]-.004,m[2]-.018),(.022,.022,.004),'gold',(math.pi/2,0,0),5),'spine_03',rig))
    bt=[prim('cyl',(sx*(.055+max(0,ch+.12-zz)*.10+.012),fr(zz,sx*(.055+max(0,ch+.12-zz)*.10+.014),[j])-.002,zz),(.019,.019,.005),'bone',(math.pi/2,0,0),16) for sx,zz in((-1,ch+.08),(-1,ch-.02),(-1,ch-.12),(-1,ch-.22))];[bind(o,b,rig,1,0) for o in bt];put('bone',*bt)
if name=='officer':
    p=O['toigo_wool_pants'];boots=O['culturalibre_male_boots'];top=max(v.co.z for v in boots.data.vertices)
    j=garment('greatcoat',b,rig,[b,p],hip+.04,skirt=.66,flare=.16,rings=14,off=.026,grow=.045,frames=24,neckcut=-.006)
    bt=[];z=hip+.055 # belt pulls it in
    for v in j.data.vertices:
        if abs(v.co.x)<.24 and abs(v.co.z-z)<.07:
            k=math.exp(-((v.co.z-z)/.028)**2)*.07;v.co.x*=1-k;v.co.y*=1-k
    j.data.update();folds(j,rig,.8);bind(j,b,rig,soft=14);cyl(j,1,.18);put('greatcoat',j,neckcollar([b],b,rig,'greatcoat',9,.034,.062,.03));bm=bmesh.new();bm.from_mesh(p.data);bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.co.z<top-.06],context='VERTS');bm.to_mesh(p.data);bm.free();put('trousers',p);put('boots',boots);cov=[j,p,boots]
    bv=tree([j]);
    def ring(z,w,gap,mat,tilt=0,n=64):
        pts=[]
        for i in range(n+1):
            a=2*math.pi*i/n;d=V((math.sin(a),-math.cos(a),0));r=bv.ray_cast(V((0,0,z+tilt*math.sin(a))),d);best=.12
            if r[0] is not None and r[3]<.24:best=r[3]
            pts.append(best)
        pts=[max(pts[(i+k)%n] for k in(-2,-1,0,1,2)) for i in range(n)];pts=[sum(pts[(i+k)%n] for k in(-2,-1,0,1,2))/5+gap for i in range(n)]
        vs=[];fs=[];uv=[]
        for o_,h in((-.004,-w),(0,-w),(.002,0),(0,w),(-.004,w)):
            for i in range(n+1):a=2*math.pi*i/n;r=pts[i%n]+o_;vs.append(V((math.sin(a)*r,-math.cos(a)*r,z+tilt*math.sin(a)+h)));uv.append((i/n,h*4))
        for k in range(4):
            for i in range(n):fs.append((k*(n+1)+i,k*(n+1)+i+1,(k+1)*(n+1)+i+1,(k+1)*(n+1)+i))
        return new('r',vs,fs,uv,mat)
    be=ring(z,.026,.004,'leather');rigid(be,'spine_01',rig);put('leather',be);fy=fr(z,0,[be]);put('gold',rigid(prim('box',(0,fy-.004,z),(.062,.007,.056),'gold',bev=.004),'spine_01',rig));put('leather',rigid(prim('box',(0,fy-.0075,z),(.04,.005,.034),'leather',bev=.002),'spine_01',rig))
    # strap over the shoulder
    pts=[]
    for i in range(9):
        u=i/8;x=-.13+.24*u;zz=z+.02+(nk-.075-z)*u;pts.append(V((x,fr(zz,x,[j])-.004,zz)))
    st=tube(pts,[.016,.016],'leather',.2,10,3);bind(st,b,rig,1,0);put('leather',st)
    bt=[prim('ball',(sx*.055,fr(zz,sx*.055,[j])-.002,zz),(.024,.012,.024),'gold') for sx in(-1,1) for zz in(ch+.09,ch,ch-.09,hip-.03,hip-.13)];[bind(o,b,rig,1,0) for o in bt];put('gold',*bt)
    for s,k in((1,'l'),(-1,'r')):
        a=B['upperarm_'+k].head_local;bv2=tree([j])
        def board(x0,x1,hw,lift,mat):
            vs=[];fs=[];uv=[];n1,n2=12,4
            for q in range(n1+1):
                for r_ in range(n2+1):
                    x=s*(x0+(x1-x0)*q/n1);y=a.y+.004+(r_/n2*2-1)*hw*(1 if q>1 else .75+.12*q);h=bv2.ray_cast(V((x,y,a.z+.13)),V((0,0,-1)));z=h[0].z if h[0] else a.z+.03;vs.append((x,y,z));uv.append((x,y))
            Z=np.array([v[2] for v in vs]).reshape(n1+1,n2+1);Z=np.repeat(Z.max(1,keepdims=True),n2+1,1)
            for _ in range(4):Z[1:-1]=(Z[:-2]+2*Z[1:-1]+Z[2:])/4
            for q in range(n1):
                for r_ in range(n2):e=q*(n2+1)+r_;fs.append((e,e+1,e+n2+2,e+n2+1))
            o=new('board',[V((x,y,z+lift)) for (x,y,_),z in zip(vs,Z.ravel())],fs,uv,mat);m=o.modifiers.new('t','SOLIDIFY');m.thickness=.005;m.offset=0;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier='t');bind(o,b,rig,1,0,None,True);put(mat,o)
        board(.100,abs(a.x)-.004,.026,.005,'red');board(.103,abs(a.x)-.008,.005,.0085,'gold')
        zc=nk-.012;yy=fr(zc,s*.045,[j]);pass
    # cap, tipped a little forward: band, wide saucer crown, peak, badge (a bolt in a cogwheel)
    c=V((0,F.cy+.002,F.c.z+.05));sag=lambda a,j_:(1,(.012*math.cos(a) if j_>4 else 0)+.004*math.sin(3*a)*(j_>6))
    put('red',rigid(lathe([(.006,-.02),(.009,-.018),(.0095,0),(.009,.018),(.006,.02)],0,0,c,mat='red',rr=ringat(c.z,.001)),'head',rig));put('capcloth',rigid(lathe([(.007,.018),(.012,.024),(.03,.045),(.047,.062),(.05,.07),(.044,.077),(.02,.082),(-.03,.082),(-.09,.079)],0,0,c,mat='capcloth',wob=sag,rr=ringat(c.z,.001)),'head',rig))
    vs=[];fs=[];n=28
    for r_,h in((0,0),(.016,-.004),(.034,-.012),(.048,-.022),(.05,-.0245),(.047,-.0255),(.03,-.015),(0,-.004)):
        for i in range(n+1):a=(i/n-.5)*2.5;k=math.cos(a*.62)**.8;vs.append(V((math.sin(a)*(F.x+.008+r_*k*.35),c.y-math.cos(a)*(F.dy+.008)-r_*k,c.z-.016+h*k*1.25)))
    for q in range(7):
        for i in range(n):fs.append((q*(n+1)+i,q*(n+1)+i+1,(q+1)*(n+1)+i+1,(q+1)*(n+1)+i))
    put('patent',rigid(new('pk',vs,fs,[(0,0)]*len(vs),'patent'),'head',rig));fy=c.y-F.dy-.03
    put('gold',rigid(prim('cyl',(0,fy,c.z+.04),(.034,.034,.006),'gold',(math.pi/2-.45,0,0),12),'head',rig),rigid(prim('box',(.002,fy-.004,c.z+.044),(.007,.006,.024),'gold',(-.45,.5,0)),'head',rig),rigid(tube([V((x,c.y-F.dy*math.sqrt(max(0,1-(x/F.x)**2))-.012,c.z-.012)) for x in(-.06,-.03,0,.03,.06)],[.003,.003],'gold',1,8,3),'head',rig))
    put('hair:dark',O['short01']);brows(.014,140,'cards:dark',1.4);stache(.019,.007,.7,'cards:dark',190,.040,1.2)
if name=='tikhon':
    sh=O['toigo_basic_tucked_t-shirt'];bpy.context.view_layer.objects.active=sh;m=sh.modifiers.new('u','SUBSURF');m.levels=2;bpy.ops.object.modifier_move_to_index(modifier='u',index=0);bpy.ops.object.modifier_apply(modifier='u')
    ws2=weights(sh);bm=bmesh.new();bm.from_mesh(sh.data);bm.verts.ensure_lookup_table();al=B['upperarm_l'].head_local;xs=.098 # middle of the strap
    def out(v):
        z=al.z+.045-v.co.z;x=abs(v.co.x);front=v.co.y<F.cy+.03 # z: how far under the shoulder
        if W(ws2[v.index],*[k for k in ARM if k!='clavicle'])>.5 or x>.30:return True
        hole=xs+.021+max(0,z-.05)**1.6*1.5;scoop=xs-.021-(max(0,z-(.02 if front else -.01))/(.125 if front else .075))**2.2*xs
        return (z<.165 and x>hole) or (scoop>0 and x<scoop)
    kill=[v for v in bm.verts if out(v)];bmesh.ops.delete(bm,geom=kill,context='VERTS');keep_big(bm)
    for _ in range(5):bmesh.ops.smooth_vert(bm,verts=[v for v in bm.verts if v.is_boundary and v.co.z>ch-.12],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    bm.to_mesh(sh.data);bm.free();under=tree([b])
    for v in sh.data.vertices: # it lies on the skin, never in it
        p,n,_,d=under.find_nearest(v.co)
        if p is not None and (v.co-p).dot(n)<.004:v.co=p+n*.004
    sh.data.update()
    m=sh.modifiers.new('t','SOLIDIFY');m.thickness=.003;m.offset=1;bpy.ops.object.modifier_move_to_index(modifier='t',index=0);bpy.ops.object.modifier_apply(modifier='t');cyl(sh);put('vest',sh)
    p=O['toigo_wool_pants'];bpy.context.view_layer.objects.active=p;m=p.modifiers.new('u','SUBSURF');m.levels=1;bpy.ops.object.modifier_move_to_index(modifier='u',index=0);bpy.ops.object.modifier_apply(modifier='u')
    from mathutils import noise
    for v in p.data.vertices: # loose, bagged at the knees
        kz=B['calf_l'].head_local.z;w=.012+.02*math.exp(-((v.co.z-kz)/.09)**2)*max(0,-v.normal.y)+.006*noise.noise(V((v.co.x*8,v.co.y*8,v.co.z*30)));v.co+=v.normal*w
    p.data.update();cyl(p,1,.09);put('tracksuit',p);bv=tree([p]);str_=[]
    for s in(1,-1):
        for dx in(-.011,.011):
            pts=[]
            for i in range(18):
                zz=hip-.03-(hip-.14)*i/17;r=bv.ray_cast(V((s*.6,B['thigh_l'].head_local.y+dx+.004,zz)),V((-s,0,0)))
                if r[0]:pts.append(r[0]+V((s*.0015,0,0)))
            str_.append(tube(pts,[.0055,.0055],'white',.25,6,2))
    [bind(o,p,rig,1,0) for o in str_];put('white',*str_);put('slippers',O['toigo_mj_cloth_shoes']);bpy.data.objects.remove(O['short04']);cov=[sh,p,O['toigo_mj_cloth_shoes']]
    side=lambda d:(d.z<.55 and d.y>-.3 and d.z>-.75 and not(abs(d.x)>.8 and d.z<-.12 and d.y<.25))
    ear=lambda d:(V((abs(d.x),d.y,d.z))-V((.93,.10,-.26))).length>.40;side0=side;side=lambda d:side0(d) and ear(d)
    rnd2=lambda d,p:V((d.x*.15+jit(.12),.75,-.55+jit(.1)))
    combed(1050,side,rnd2,.042,.0085,'cards:dark',.0006)
    combed(300,lambda d:.44<d.x<.74 and d.z>.40 and -.62<d.y<.42,lambda d,p:V((-1,.16+jit(.05),0)),.165,.0075,'cards:dark',.0025,(0,1,1),14) # the comb-over
    brows(.012,260,'cards:dark',1.);stache(.015,.0034,.5,'cards:dark',240,.036,.7)
if name=='valya':
    dr=O['toigo_dress_with_tiered_skirt'] if 'toigo_dress_with_tiered_skirt' in O else next(o for k,o in O.items() if 'dress' in k);put('dress',dr);bt=next(o for k,o in O.items() if 'boots' in k);put('feltboots',bt)
    j=garment('cardigan',b,rig,[b,dr],hip-.05,skirt=.10,flare=.02,rings=3,off=.02,front=lambda z:.045+max(0,ch+.1-z)*.05,grow=.08,stiff=4,frames=24,neckcut=.0);folds(j,rig,.8);bind(j,b,rig,8);cyl(j);put('cardigan',j);hide_skin(dr,[j],lambda w,p:False,lambda w,p:p.y>F.cy+.015 and p.z>hip+.02);cov=[dr,j,bt]
    # apron: the front of the dress, one layer out
    bv=tree([dr,b]);vs=[];fs=[];uv=[];nx,nz=22,30;zt,zb=ch-.03,hip-.42
    for i in range(nz+1):
        zz=zt+(zb-zt)*i/nz;w=.10 if zz>hip+.08 else min(.21,.10+(hip+.08-zz)*1.6)
        for k in range(nx+1):
            x=(k/nx*2-1)*w;r=bv.ray_cast(V((x,-1,zz)),V((0,1,0)));y=r[0].y if r[0] else 0;vs.append(V((x,y-.012-.004*math.sin(x*70+zz*6)*(zz<hip),zz)));uv.append((x*1.6,zz*1.6))
    ys=np.array([v.y for v in vs]).reshape(nz+1,nx+1)
    for _ in range(4):ys[1:]=np.minimum(ys[1:],ys[:-1]*.5+ys[1:]*.5+.002);ys[:,1:-1]=np.minimum(ys[:,1:-1],(ys[:,:-2]+ys[:,2:])/2)
    for v,y in zip(vs,ys.ravel()):v.y=y
    for i in range(nz):
        for k in range(nx):a=i*(nx+1)+k;fs.append((a,a+1,a+nx+2,a+nx+1)[::-1])
    ap=new('apron',vs,fs,uv,'apron');bind(ap,b,rig,34,.002,skirtlike,True);put('apron',ap)
    # headscarf: skull cap of cloth, tails tied under the chin
    n1,n2=54,30;vs=[];fs=[];uv=[];th=lambda a:1.02+.98*(.5-.5*math.cos(a))+.0*a  # opening angle from the crown, wide behind
    for j_ in range(n2+1):
        for i in range(n1):
            a=2*math.pi*i/n1;front_=math.cos(a) # a=0 is the face
            t_=min(1,max(0,(.66-front_)/.5));t2=min(1,max(0,(.16-front_)/1.1));lim=1.03+.98*t_*t_*(3-2*t_)+.42*t2;e=lim*j_/n2;d=V((math.sin(a)*math.sin(e),-math.cos(a)*math.sin(e),math.cos(e)));p,nn=F.shell(d);r=(p-F.c).length if p is not None else .1;vs.append((d,r))
    R_=np.array([r for _,r in vs]).reshape(n2+1,n1);
    for _ in range(5):R_[1:-1]=np.maximum(R_[1:-1],(R_[:-2]+R_[2:]+np.roll(R_,1,1)[1:-1]+np.roll(R_,-1,1)[1:-1])/4)
    P=[]
    for (d,_),(i,r) in zip(vs,enumerate(R_.ravel())):
        j_,i_=divmod(i,n1);a=2*math.pi*i_/n1;fold=.0022*math.sin(a*5+j_*.30)*min(1,j_/12)+.0014*math.sin(a*11-j_*.5+1)*min(1,j_/12);edge=.004*max(0,1-abs(j_-n2+1)/1.5);P.append(F.c+d*(r+.011+fold+edge));uv.append((a/6.28*1.5,j_/n2*.7))
    for j_ in range(n2):
        for i in range(n1):a=j_*n1+i;k=j_*n1+(i+1)%n1;fs.append((a,a+n1,k+n1,k))
    sc=new('scarf',P,fs,uv,'scarf');m=sc.modifiers.new('t','SOLIDIFY');m.thickness=.004;m.offset=1;bpy.context.view_layer.objects.active=sc;bpy.ops.object.modifier_apply(modifier='t');put('scarf',rigid(sc,'head',rig))
    cn=V((0,F.chin.y+.006,F.chin.z-.014))
    for s in(1,-1):
        e=V((s*(F.x+.002),F.cy-.045,F.c.z-.055));put('scarf',rigid(tube([e+V((0,.012,.03)),e+V((-s*.002,-.006,-.035)),V((s*.052,cn.y+.035,cn.z+.022)),V((s*.012,cn.y,cn.z))],[.026,.026,.020,.010],'scarf',.35,16),'head',rig),rigid(tube([cn+V((0,-.008,0)),cn+V((s*.028,-.02,-.02)),cn+V((s*.05,-.012,-.06)),cn+V((s*.058,-.004,-.085))],[.008,.018,.026,.006],'scarf',.22,14),'head',rig))
    put('scarf',rigid(prim('ball',cn+V((0,-.012,0)),(.034,.028,.028),'scarf'),'head',rig))
    scalp(130,lambda d:d.y<-.55 and .42<d.z<.62 and abs(d.x)<.7,lambda d,p:V((d.x*1.6+(.5 if d.x>0 else -.5),-.1,-.1)),.045,.014,.5,'cards:gray',.001);brows(.010,80,'cards:gray')
if name=='olga':
    k=O['mindfront_kimono'];bpy.context.view_layer.objects.active=k;m=k.modifiers.new('u','SUBSURF');m.levels=1;bpy.ops.object.modifier_move_to_index(modifier='u',index=0);bpy.ops.object.modifier_apply(modifier='u')
    from mathutils import noise
    for v in k.data.vertices:v.co+=v.normal*(.004+.004*noise.noise(V((v.co.x*14,v.co.y*14,v.co.z*5))))
    k.data.update();cyl(k,2.1,.17,.125);put('robe',k);sl=next(o for n_,o in O.items() if 'ballet' in n_);put('slippers',sl);bob=O['bob01'];bpy.data.objects.remove(bob);cov=[k,sl]
    line=lambda d:not(d.y<-.35 and d.z<.62-.25*abs(d.x)) and d.z>-.55 and not(abs(d.x)>.78 and d.z<-.05 and d.y<.3)
    line0=line;line=lambda d:line0(d) and (V((abs(d.x),d.y,d.z))-V((.93,.10,-.26))).length>.40
    combed(1150,line,lambda d,p:V((d.x*.25+jit(.12),.8 if d.z>.2 else .3,.25 if d.z>.3 else -.9)),.046,.0095,'cards:red',.0008)
    rows=[(-1.0,0),(-.62,0),(-.22,0),(.2,0),(.62,0),(1.05,0)]+[(t,s) for t in(-.75,-.3,.15,.6,1.) for s in(-.62,.62)]+[(t,s) for t in(.0,.5,.95) for s in(-1.1,1.1)]
    for th_,ph in rows: # y is back: theta runs front to back over the crown
        d=V((math.sin(ph),math.sin(th_)*math.cos(ph),math.cos(th_)*math.cos(ph)));p,nn=F.shell(d);ax=V((math.cos(ph),-math.sin(ph)*math.sin(th_),-math.sin(ph)*math.cos(th_))).normalized();c=p+d*.02
        rot=ax.to_track_quat('Z','Y').to_euler();L=.066 if ph==0 else .054;put('curler',rigid(prim('cyl',c,(.030,.030,L),'curler',rot,18,.002),'head',rig))
        h=lathe([(-.0195,-L*.36),(-.004,-L*.36),(-.0005,-L*.33),(.0,-L*.2),(.0003,0),(.0,L*.2),(-.0005,L*.33),(-.004,L*.36),(-.0195,L*.36)],.0197,.0197,V((0,0,0)),44,wob=lambda a,j:(1+.012*math.sin(a*2+j*.6),0));h.data.transform(rot.to_matrix().to_4x4());h.data.transform(Matrix.Translation(c));h.data.update();put('hair:roll',rigid(h,'head',rig));put('steel',rigid(prim('cyl',c+d*.0195,(.003,.003,L*.8),'steel',rot,6),'head',rig))
    brows(.0075,300,'cards:red',.12);tuck(b,[k],.007)
print('dressed',round(time.time()-t0,1),flush=True)
follow([O['eyelashes01']]+facial,b,F);print('follow',round(time.time()-t0,1),flush=True);follow([O['teeth_base'],O['tongue01']],b,F,[O['teeth_base'],O['tongue01']])
brow=next(k for k in O if k.startswith('eyebrow'));bpy.data.objects.remove(O[brow])
wr=B['hand_l'].head_local.z+.035;sleeved=name in('gennady','officer','valya')
if cov:hide_skin(b,cov,None,(lambda w,p:W(w,'foot','ball')>.3 or (W(w,'upperarm')>.3 or (W(w,'lowerarm')>.5 and p.z>wr)) or (W(w,'clavicle','spine_01','spine_02','spine_03')>.5 and (p.y>F.cy+.05 or abs(p.x)>.12) and p.z<nk-.03)) if sleeved else None,(lambda w,p:W(w,'upperarm','clavicle')>.08) if name=='olga' else (lambda w,p:W(w,*ARM)>.1 or p.z>nk-.2) if name=='tikhon' else None)
dump(b,name)
put('skin',b);finish(name,rig,G)
print('built',round(time.time()-t0,1),flush=True)
