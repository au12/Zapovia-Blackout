from base import *
from mathutils.bvhtree import BVHTree
ARM=['upperarm','lowerarm','hand','clavicle']+[f'{x}_0{i}' for x in('thumb','index','middle','ring','pinky') for i in(1,2,3)]
def weights(o):
    """per vertex {bone: w}"""
    n=[g.name for g in o.vertex_groups];r=[]
    for v in o.data.vertices:
        d={n[g.group]:g.weight for g in v.groups if g.weight>0};s=sum(d.values()) or 1;r.append({k:x/s for k,x in d.items()})
    return r
def W(d,*b): return sum(x for k,x in d.items() if k in b or k[:-2] in b)
def tree(objs):
    V=[];F=[]
    for o in objs:
        k=len(V);V+=[v.co.copy() for v in o.data.vertices];F+=[tuple(k+i for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(V,F)
def push(bm,bvh,gap,only=None):
    for v in bm.verts:
        if only and not only(v): continue
        p,n,_,d=bvh.find_nearest(v.co,.2)
        if p is None: continue
        s=(v.co-p).dot(n)
        if s<gap: v.co=p+n*gap if d<gap*2 or s<0 else v.co+n*(gap-s)
def garment(name,base,rig,under,hem,skirt=0,flare=.0,rings=4,off=.022,sleeve=None,front=None,collar=None,grow=.05,frames=36,sub=1,pinfront=False,stiff=8,mat=None,armless=False,smooth=6,neckcut=None):
    ws=weights(base);b=rig.data.bones;bvh=tree(under)
    bm=bmesh.new();bm.from_mesh(base.data);bm.verts.ensure_lookup_table()
    for l in list(bm.verts.layers.shape.values()): bm.verts.layers.shape.remove(l)
    L=bm.verts.layers.float.new('arm');Hd=bm.verts.layers.float.new('hd')
    Old=bm.verts.layers.int.new('old')
    for v in bm.verts: v[Old]=1;v[L]=W(ws[v.index],*[x for x in ARM if x!='clavicle']);v[Hd]=W(ws[v.index],'head')
    wrist=b['hand_l'].head_local.z+.022 if sleeve is None else sleeve;neckz=b['neck_01'].head_local.z
    kill=[v for v in bm.verts if W(ws[v.index],'head')>.4 or W(ws[v.index],*ARM[4:])>.05 or (v[L]>.5 and (v.co.z<wrist-.03 or (armless and v[L]>.5))) or (v[L]<.5 and v.co.z<hem-.06) or W(ws[v.index],'foot','calf')>.3]
    bmesh.ops.delete(bm,geom=kill,context='VERTS')
    def heal(): # a cut makes vertices that know nothing
        nw=[v for v in bm.verts if not v[Old]]
        for v in nw:
            l=[e.other_vert(v) for e in v.link_edges];l=[u for u in l if u[Old]]
            if l:v[L]=sum(u[L] for u in l)/len(l);v[Hd]=sum(u[Hd] for u in l)/len(l)
        for v in nw:v[Old]=1
    def cut(z,sel,up=True):
        fs=[x for x in bm.faces if sel(x)];g=set(fs)
        for x in fs: g.update(x.edges);g.update(x.verts)
        bmesh.ops.bisect_plane(bm,geom=list(g),dist=1e-5,plane_co=(0,0,z),plane_no=(0,0,-1 if up else 1),clear_outer=False);heal()
        fs=[x for x in bm.faces if sel(x) and (x.calc_center_median().z<z if up else x.calc_center_median().z>z)];bmesh.ops.delete(bm,geom=fs,context='FACES')
    isarm=lambda x:sum(v[L] for v in x.verts)/len(x.verts)>.5
    cut(hem,lambda x:not isarm(x))
    if not armless: cut(wrist,isarm)
    if neckcut: # tilted neckline: higher behind
        nz=neckz+neckcut;fs=[x for x in bm.faces if x.calc_center_median().z>nz-.02 and not isarm(x)];g=set(fs)
        for x in fs:g.update(x.edges);g.update(x.verts)
        nn=Vector((0,-.45,1)).normalized();co=Vector((0,b['neck_01'].head_local.y,nz));bmesh.ops.bisect_plane(bm,geom=list(g),dist=1e-5,plane_co=co,plane_no=nn);heal()
        bmesh.ops.delete(bm,geom=[x for x in bm.faces if not isarm(x) and (x.calc_center_median()-co).dot(nn)>0 and x.calc_center_median().z>nz-.12],context='FACES')
    loose=[v for v in bm.verts if not v.link_faces];bmesh.ops.delete(bm,geom=loose,context='VERTS')
    # biggest island only
    seen=set();best=[]
    for v in bm.verts:
        if v in seen: continue
        st=[v];isl=[];seen.add(v)
        while st:
            a=st.pop();isl.append(a)
            for e in a.link_edges:
                o=e.other_vert(a)
                if o not in seen:seen.add(o);st.append(o)
        if len(isl)>len(best):best=isl
    keep=set(best);bmesh.ops.delete(bm,geom=[v for v in bm.verts if v not in keep],context='VERTS')
    bm.normal_update()
    if front:
        fs=[x for x in bm.faces if x.calc_center_median().y<b['spine_03'].head_local.y and abs(x.calc_center_median().x)<front(x.calc_center_median().z) and not isarm(x)];bmesh.ops.delete(bm,geom=fs,context='FACES')
        bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
        for v in bm.verts:
            if v.is_boundary and v.co.y<b['spine_03'].head_local.y-.02 and abs(v.co.x)<front(v.co.z)+.06 and v.co.z>hem+.002 and v[L]<.4: v.co.x=math.copysign(front(v.co.z),v.co.x)
    bm.normal_update()
    for v in bm.verts: v.co+=v.normal*off
    push(bm,bvh,off*.8)
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm,verts=[v for v in bm.verts if not v.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True);push(bm,bvh,off*.7)
    E=bm.verts.layers.float.new('pin')
    bound=[e for e in bm.edges if e.is_boundary]
    hemE=[e for e in bound if all(abs(v.co.z-hem)<.05 and v[L]<.6 for v in e.verts) and abs(e.verts[0].co.z-e.verts[1].co.z)<.04]
    top=[e for e in bound if all(v.co.z>neckz-.09 and abs(v.co.x)<.13 and v[L]<.3 for v in e.verts) and not(front and abs(abs(e.verts[0].co.x)-front(e.verts[0].co.z))<.004 and abs(abs(e.verts[1].co.x)-front(e.verts[1].co.z))<.004 and all(v.co.y<b['neck_01'].head_local.y for v in e.verts))]
    for v in bm.verts:
        if v.is_boundary and v[L]>.5: v[E]=1
    for e in top:
        for v in e.verts: v[E]=1
    for v in bm.verts: # shoulders carry it
        w=0
        if v.co.z>neckz-.1 and v.normal.z>.55: w=.6
        v[E]=max(v[E],w)
    if collar:
        ed=top;cen=Vector((0,b['neck_01'].head_local.y+.01,neckz))
        for dz,dr in collar:
            r=bmesh.ops.extrude_edge_only(bm,edges=ed);nv=[x for x in r['geom'] if isinstance(x,bmesh.types.BMVert)];ed=[x for x in r['geom'] if isinstance(x,bmesh.types.BMEdge) and x.is_boundary and all(v in nv for v in x.verts)]
            for v in nv:
                o=Vector((v.co.x-cen.x,v.co.y-cen.y,0)).normalized();v.co+=o*dr+Vector((0,0,dz));v[E]=1
    ed=hemE
    for k in range(rings if skirt else 0):
        r=bmesh.ops.extrude_edge_only(bm,edges=ed);nv=[x for x in r['geom'] if isinstance(x,bmesh.types.BMVert)];s=set(nv);ed=[x for x in r['geom'] if isinstance(x,bmesh.types.BMEdge) and all(v in s for v in x.verts)]
        for v in nv:
            o=Vector((v.co.x,v.co.y+.0,0)).normalized();v.co+=o*(flare/rings)+Vector((0,0,-skirt/rings))
            if front and abs(v.co.x)<.12 and v.co.y<0: pass
        push(bm,bvh,off*.7,lambda v:v in s)
    pit=[Vector((s*(b['upperarm_l'].head_local.x-.035),b['upperarm_l'].head_local.y+dy,b['upperarm_l'].head_local.z-.10-dz)) for s in(1,-1) for dy in(.05,-.05) for dz in(0,.06)]
    if not armless:
        near=[v for v in bm.verts if not v.is_boundary and min((v.co-p).length for p in pit)<.085]
        for _ in range(26):bmesh.ops.smooth_vert(bm,verts=near,factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
    if skirt: # no step where the skirt was added
        near=[v for v in bm.verts if abs(v.co.z-hem)<.10 and v[L]<.4 and not v.is_boundary]
        for _ in range(9):bmesh.ops.smooth_vert(bm,verts=near,factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=False)
        push(bm,bvh,off*.55,lambda v:v[L]<.4)
    for v in bm.verts: # cuffs close on the wrist
        if v[L]>.5:
            k=max(0,1-(v.co.z-wrist)/.10)
            if k>0:
                h=b['hand_l' if v.co.x>0 else 'hand_r'].head_local;v.co.x+=(h.x-v.co.x)*.22*k;v.co.y+=(h.y-v.co.y)*.22*k
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    me=bpy.data.meshes.new(name);pins=None
    bm.to_mesh(me);o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o)
    # outward normals
    c=sum(((p.center-Vector((0,0,p.center.z))).dot(p.normal) for p in me.polygons if abs(p.center.x)<.2))
    if c<0: me.flip_normals()
    g=o.vertex_groups.new(name='pin');bm.verts.ensure_lookup_table()
    g2=o.vertex_groups.new(name='armw')
    for i,v in enumerate(bm.verts):
        if v[E]>0:g.add([i],v[E],'REPLACE')
        if v[L]>.01:g2.add([i],v[L],'REPLACE')
    bm.free()
    for p in me.polygons:p.use_smooth=True
    bpy.context.view_layer.objects.active=o
    m=o.modifiers.new('s','SUBSURF');m.levels=sub;bpy.ops.object.modifier_apply(modifier='s')
    nb={};bmx=bmesh.new();bmx.from_mesh(o.data)
    for e in bmx.edges:
        if e.is_boundary:c=(e.verts[0].co+e.verts[1].co)/2;k=(round(c.x,1),round(c.z,1));nb[k]=nb.get(k,0)+1
    print('open edges',name,sorted(nb.items()));bmx.free()
    if frames: sim(o,under,grow,frames,stiff)
    o['z']=hem;return o
def sim(o,under,grow,frames,stiff,iters=8,g=.0005,gap=.006):
    """quasi-static cloth: every edge wants to be a little longer than it is, gravity pulls, the body holds. Folds follow."""
    import numpy as np
    t=time.time();me=o.data;n=len(me.vertices);X=np.empty(n*3,np.float64);me.vertices.foreach_get('co',X);X=X.reshape(n,3);X0=X.copy();E=np.array([e.vertices[:] for e in me.edges])
    gi=o.vertex_groups['pin'].index if 'pin' in o.vertex_groups else -1;pin=np.zeros(n)
    for v in me.vertices:
        for q in v.groups:
            if q.group==gi:pin[v.index]=q.weight
    ef={}
    for p in me.polygons:
        for a,b in p.edge_keys: ef.setdefault((a,b),[]).append(p)
    B=[]
    for p in me.polygons: # across quads, and over each edge
        v=p.vertices
        if len(v)==4:B+=[(v[0],v[2]),(v[1],v[3])]
    nd=len(B)
    for (a,b),ps in ef.items():
        if len(ps)==2:
            A=[v for v in ps[0].vertices if v not in(a,b)];C=[v for v in ps[1].vertices if v not in(a,b)];B.append((A[0],C[0]))
            if len(A)>1 and len(C)>1:B.append((A[1],C[1]))
    B=np.array(B);D=B[:nd];B=B[nd:];rng=np.random.default_rng(len(X))
    def L(I):return np.linalg.norm(X0[I[:,0]]-X0[I[:,1]],axis=1)
    LE=L(E)*(1+grow);LD=L(D)*(1+grow);LB=L(B)*(1+grow*.6);bv=tree(under);inv=1-pin
    C=[(E,LE,1.),(D,LD,.35),(B,LB,.02*stiff)];cnt=sum(np.bincount(I.ravel(),minlength=n)*k for I,_,k in C);cnt=np.maximum(cnt,1e-6)
    V=np.zeros_like(X);X+=rng.normal(size=X.shape)*.0012*inv[:,None];P=X.copy();Nn=np.zeros_like(X)
    for k in range(frames*3):
        old=X.copy();V*=.93;V[:,2]-=g;X=X+V*inv[:,None]
        if k%3==0:
            for i in np.nonzero(inv>.01)[0]:
                q=bv.find_nearest(X[i],.12)
                if q[0] is None: P[i]=(0,0,-99);continue
                P[i]=q[0];Nn[i]=q[1]
        for _ in range(iters):
            dx=np.zeros_like(X)
            for I,l,w in C:
                d=X[I[:,0]]-X[I[:,1]];r=np.linalg.norm(d,axis=1)+1e-9;m=((r-l)/r*.5*w)[:,None]*d
                for c in range(3): dx[:,c]+=np.bincount(I[:,1],m[:,c],n)-np.bincount(I[:,0],m[:,c],n)
            X+=dx/cnt[:,None]*1.7*inv[:,None]
            s=((X-P)*Nn).sum(1);hit=(s<gap)&(P[:,2]>-50)&(np.linalg.norm(X-P,axis=1)<.13);X[hit]+=Nn[hit]*(gap-s[hit])[:,None]*np.where(inv[hit]>0,1,0)[:,None]
        X=X0*pin[:,None]+X*inv[:,None];V=np.clip(X-old,-.012,.012);hv=np.zeros(n,bool);hv[hit]=1;V[hv]*=.5
    aw=np.zeros(n)
    if 'armw' in o.vertex_groups:
        ga=o.vertex_groups['armw'].index;aw=np.array([sum(q.weight for q in v.groups if q.group==ga) for v in me.vertices])
    X[:,2]=np.maximum(X[:,2],X0[:,2]-np.where(aw>.4,.008,.022)) # it may sag, it may not stretch
    me.vertices.foreach_set('co',X.ravel());me.update();print('sim',o.name,n,round(time.time()-t,1),flush=True)
def bind(o,base,rig,soft=4,thick=.0035,extra=None,trunk=False):
    """weights from the body, smoothed; then thickness"""
    import numpy as np
    armw=None
    if 'armw' in o.vertex_groups:
        gi=o.vertex_groups['armw'].index;armw=np.array([sum(q.weight for q in v.groups if q.group==gi) for v in o.data.vertices])
        E0=np.array([e.vertices[:] for e in o.data.edges])
        for _ in range(8):
            S=armw.copy();c=np.ones(len(S));np.add.at(S,E0[:,0],armw[E0[:,1]]);np.add.at(S,E0[:,1],armw[E0[:,0]]);np.add.at(c,E0[:,0],1);np.add.at(c,E0[:,1],1);armw=S/c
    if trunk:armw=np.zeros(len(o.data.vertices))
    for g in list(o.vertex_groups):o.vertex_groups.remove(g)
    ws=weights(base);me=base.data;vs=[v.co for v in me.vertices];bv=BVHTree.FromPolygons(vs,[tuple(p.vertices) for p in me.polygons])
    names=[g.name for g in base.vertex_groups];ix={n:i for i,n in enumerate(names)};A=np.zeros((len(o.data.vertices),len(names)))
    from mathutils.interpolate import poly_3d_calc
    for v in o.data.vertices:
        p,n,fi,d=bv.find_nearest(v.co);pv=me.polygons[fi].vertices
        for k,w in zip(pv,poly_3d_calc([vs[i] for i in pv],p)):
            for b,x in ws[k].items():A[v.index,ix[b]]+=w*x
    if armw is not None: # cloth of the trunk never hangs on a hand beside it, a sleeve never on the hip
        for n,j in ix.items():
            if n[:-2] in ARM and n[:-2]!='clavicle': A[:,j]*=np.clip((armw-.1)/.5,0,1) if n[:-2]=='upperarm' else np.clip((armw-.45)/.35,0,1)
            if n.startswith(('hand','thumb','index','middle','ring','pinky')): A[:,j]=0
            if n.startswith(('thigh','calf','pelvis','spine_01','spine_02')): A[:,j]*=np.clip((.8-armw)/.3,0,1)
        s_=A.sum(1);bad=s_<.05
        for i in np.nonzero(bad)[0]:
            z=o.data.vertices[i].co;sd='_l' if z.x>0 else '_r';A[i]=0;A[i,ix[('lowerarm'+sd) if armw[i]>.5 else ('pelvis' if z.z<rig.data.bones['spine_01'].head_local.z else 'spine_02')]]=1
        A/=A.sum(1,keepdims=True)
    if extra: extra(o,A,ix)
    E=np.array([e.vertices[:] for e in o.data.edges]);
    for _ in range(soft):
        S=A.copy();c=np.ones(len(A));np.add.at(S,E[:,0],A[E[:,1]]);np.add.at(S,E[:,1],A[E[:,0]]);np.add.at(c,E[:,0],1);np.add.at(c,E[:,1],1);A=S/c[:,None]
    A[A<.02]=0
    for n,j in ix.items():
        nz=np.nonzero(A[:,j])[0]
        if len(nz)==0: continue
        g=o.vertex_groups.new(name=n)
        for i in nz:g.add([int(i)],float(A[i,j]),'REPLACE')
    if thick:
        m=o.modifiers.new('t','SOLIDIFY');m.thickness=thick;m.offset=-1;m.use_rim=True;m.use_rim_only=False;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier='t')
    for p in o.data.polygons:p.use_smooth=True
    a=o.modifiers.new('Armature','ARMATURE');a.object=rig;o.parent=rig
def cloth_mat(o,name,col,rough=.9):
    m=bpy.data.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes.get('Principled BSDF') or m.node_tree.nodes.new('ShaderNodeBsdfPrincipled');b.inputs['Base Color'].default_value=(*col,1);b.inputs['Roughness'].default_value=rough;o.data.materials.clear();o.data.materials.append(m)
