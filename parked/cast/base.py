import sys;sys.path.insert(0,'/home/claude/zb/art/py')
import mp,os,glob,math,bpy,bmesh,time
from mathutils import Matrix,Vector,Quaternion
mp.boot()
H=mp.svc('HumanService','humanservice');T=mp.svc('TargetService','targetservice')
P='/home/claude/zb/art/packs/';TG='/home/claude/makehumancommunity/mpfb2/src/mpfb/data/targets/'
def f(n):
    r=glob.glob(P+'**/'+n,recursive=True); assert r,n; return r[0]
def M(g,a,m,w,h,p=.5,c=.5): return dict(gender=g,age=a,muscle=m,weight=w,proportions=p,height=h,cupsize=c,firmness=.2,race=dict(asian=0,caucasian=1,african=0))
LR=lambda d:{**{k:v for k,v in d.items() if k[0:2]!='*-'},**{s+k[1:]:v for k,v in d.items() if k[0:2]=='*-' for s in 'lr'}}
CAST={
'gennady':(M(1,.86,.42,.72,.5),LR({'nose-scale-horiz-incr':.75,'nose-volume-incr':1.0,'nose-point-width-incr':.8,'nose-hump-incr':.4,'*-eye-bag-incr':.9,'*-cheek-volume-incr':.5,'*-ear-scale-incr':.7,'*-ear-wing-incr':.6,'stomach-pregnant-incr':.38,'chin-width-incr':.3,'mouth-laugh-lines-in':.6,'*-cheek-bones-incr':.5,'forehead-scale-vert-incr':.4,'neck-double-incr':.35}),'jartur69_old_slavic_male_with_genitals_and_beard.mhmat',['male_worksuit01','shoes01','short02']),
'valya':(M(0,.97,.4,.95,.3,.3,.8),LR({'nose-volume-incr':.8,'nose-point-down':.4,'head-fat-incr':.8,'neck-double-incr':.8,'*-cheek-volume-incr':.9,'*-eye-bag-incr':.8,'mouth-angles-down':.6,'chin-prominent-incr':.4,'head-round':.4}),'old_caucasian_female.mhmat',['toigo_dress_with_tiered_skirt','toigo_ankle_boots_female']),
'olga':(M(0,.72,.4,.88,.5,.4,.8),LR({'head-round':.7,'*-cheek-volume-incr':.6,'mouth-lowerlip-volume-incr':.6,'mouth-upperlip-volume-incr':.4,'nose-point-up':.5,'neck-double-incr':.5,'eyebrows-angle-up':.5,'chin-jaw-drop-incr':.2,'*-eye-bag-incr':.5}),'middleage_caucasian_female.mhmat',['mindfront_kimono','toigo_ballet_flats','bob01']),
'tikhon':(M(1,.66,.3,.52,.62),LR({'nose-hump-incr':.9,'nose-scale-vert-incr':.5,'nose-point-down':.5,'*-cheek-volume-decr':.7,'*-cheek-bones-incr':.7,'head-scale-vert-incr':.5,'chin-prominent-decr':.4,'*-ear-wing-incr':.9,'*-ear-scale-incr':.5,'*-eye-bag-incr':.6,'stomach-pregnant-incr':.45,'mouth-scale-horiz-incr':.3,'neck-scale-horiz-decr':.3}),'jartur69_middleage_slavic_male_with_genitals_and_beard.mhmat',['toigo_basic_tucked_t-shirt','toigo_wool_pants','toigo_mj_cloth_shoes','short04']),
'officer':(M(1,.88,.6,1.,.72),LR({'head-square':.6,'head-fat-incr':1.0,'chin-width-incr':.7,'chin-prominent-incr':.3,'chin-jaw-drop-incr':.4,'nose-compression-compress':.4,'nose-scale-horiz-incr':.9,'nose-volume-incr':.6,'neck-double-incr':1.0,'measure-neck-circ-incr':.8,'mouth-angles-down':.7,'mouth-laugh-lines-in':.7,'mouth-upperlip-volume-decr':.5,'*-eye-scale-decr':.3,'*-eye-bag-incr':1.0,'*-eye-eyefold-down':.7,'eyebrows-trans-down':.5,'*-cheek-volume-incr':1.0,'*-cheek-trans-down':.7,'stomach-pregnant-incr':.5}),'old_caucasian_male.mhmat',['toigo_wool_pants','culturalibre_male_boots','short01']),
}
EX=['mouth-open','mouth-corner-puller','mouth-depression','mouth-pursing','mouth-retraction','mouth-compression','mouth-elevation','eye-left-closure','eye-right-closure','eye-left-slit','eye-right-slit','eye-left-opened-up','eye-right-opened-up','eyebrows-left-down','eyebrows-right-down','eyebrows-left-inner-up','eyebrows-right-inner-up','eyebrows-left-up','eyebrows-right-up','nose-compression','nose-left-elevation','nose-right-elevation']
def human(name,ex=True):
    m,det,skin,wear=CAST[name]
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    b=H.create_human(macro_detail_dict=m);b.name='base_'+name
    for k,v in det.items():
        p=glob.glob(TG+'**/'+k+'.target.gz',recursive=True)
        if p: T.load_target(b,p[0],weight=v)
        else: print('NO TARGET',k)
    T.bake_targets(b)
    H.set_character_skin(f(skin),b,skin_type='GAMEENGINE')
    rig=H.add_builtin_rig(b,'game_engine')
    A=[('high-poly','Eyes'),('eyebrow001' if name!='olga' else 'eyebrow006','Eyebrows'),('eyelashes01','Eyelashes'),('teeth_base','Teeth'),('tongue01','Tongue')]+[(w,'Hair' if w[:3] in('sho','bob') and not w.startswith('shoes') else 'Clothes') for w in wear]
    for n,t in A: H.add_mhclo_asset(f(n+'.mhclo'),b,asset_type=t,subdiv_levels=0,material_type='GAMEENGINE')
    if ex:
        for e in EX: T.load_target(b,TG+'expression/units/caucasian/'+e+'.target.gz',weight=0,name=e)
    objs=[o for o in bpy.data.objects if o.type=='MESH'];bones={x.name for x in rig.data.bones}
    for o in objs:
        kill=set()
        for md in list(o.modifiers):
            if md.type=='MASK':
                gi=o.vertex_groups.get(md.vertex_group)
                if gi and (o is not b or 'elper' in md.name+md.vertex_group or 'joint' in md.vertex_group.lower()):
                    for v in o.data.vertices:
                        inn=any(g.group==gi.index and g.weight>.01 for g in v.groups)
                        if inn==md.invert_vertex_group: kill.add(v.index)
                elif gi and o is b: print('kept mask',md.vertex_group,md.invert_vertex_group); 
                o.modifiers.remove(md)
            elif md.type=='SUBSURF': o.modifiers.remove(md)
        bm=bmesh.new();bm.from_mesh(o.data);bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm,geom=[bm.verts[i] for i in kill],context='VERTS');bm.to_mesh(o.data);bm.free()
        for g in list(o.vertex_groups):
            if g.name not in bones:o.vertex_groups.remove(g)
        for p in o.data.polygons:p.use_smooth=True
    return b,rig,objs
def pose(rig,objs,abd=7):
    """arms down to the physics rig's rest, elbows and hands straight, then make it the rest pose"""
    bpy.context.view_layer.objects.active=rig;bpy.context.view_layer.update()
    pb=rig.pose.bones
    def aim(n,d):
        bpy.context.view_layer.update();b=pb[n];cur=(rig.matrix_world.to_3x3()@(b.tail-b.head)).normalized();q=cur.rotation_difference(Vector(d).normalized())
        m=b.matrix.copy();h=b.head.copy();b.matrix=Matrix.Translation(h)@q.to_matrix().to_4x4()@Matrix.Translation(-h)@m;bpy.context.view_layer.update()
    s=math.sin(math.radians(abd));c=math.cos(math.radians(abd))
    for k,x in(('l',1),('r',-1)):
        aim('upperarm_'+k,(x*s,0.02,-c));aim('lowerarm_'+k,(x*s*.6,-.05,-c));aim('hand_'+k,(x*.03,-.04,-1))
        aim('thigh_'+k,(x*.035,-.01,-1));aim('calf_'+k,(x*.02,.02,-1))
    for o in objs:
        bpy.context.view_layer.objects.active=o
        keys=o.data.shape_keys
        md=next((m for m in o.modifiers if m.type=='ARMATURE'),None)
        if md is None: md=o.modifiers.new('a','ARMATURE');md.object=rig
        dg=bpy.context.evaluated_depsgraph_get
        def ev():
            bpy.context.view_layer.update();e=o.evaluated_get(dg());me=e.to_mesh();r=[v.co.copy() for v in me.vertices];e.to_mesh_clear();return r
        if keys:
            names=[k.name for k in keys.key_blocks];res=[ev()]
            for k in names[1:]:
                keys.key_blocks[k].value=1;res.append(ev());keys.key_blocks[k].value=0
            for k,r in zip(names,res):
                kb=keys.key_blocks[k]
                for i,c0 in enumerate(r): kb.data[i].co=c0
            for i,c0 in enumerate(res[0]): o.data.vertices[i].co=c0
        else:
            r=ev()
            for i,c0 in enumerate(r): o.data.vertices[i].co=c0
        o.modifiers.remove(md);o.data.update()
    bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='POSE');bpy.ops.pose.armature_apply(selected=False);bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        md=o.modifiers.new('Armature','ARMATURE');md.object=rig
def shot(path,at=(0,0,1),d=3.2,az=25,w=420,h=640,lens=50,spp=12,el=5):
    sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=spp;sc.cycles.use_denoising=False;sc.cycles.max_bounces=2;sc.render.resolution_x=w;sc.render.resolution_y=h
    if not sc.world: sc.world=bpy.data.worlds.new('w')
    sc.world.use_nodes=True;bg=sc.world.node_tree.nodes.get('Background') or sc.world.node_tree.nodes.new('ShaderNodeBackground');bg.inputs[0].default_value=(.35,.37,.4,1);bg.inputs[1].default_value=.7
    if not sc.camera:
        c=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(c);sc.camera=c
        for n,e,rot in(('k',3,(.9,.1,.7)),('r',1.6,(1.1,0,-2.4))):
            l=bpy.data.lights.new(n,'SUN');l.energy=e;l.angle=.1;lo=bpy.data.objects.new(n,l);lo.rotation_euler=rot;sc.collection.objects.link(lo)
    c=sc.camera;c.data.lens=lens;a=math.radians(az);e=math.radians(el);p=Vector(at)+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*d
    c.location=p;c.rotation_euler=(Vector(at)-p).to_track_quat('-Z','Y').to_euler();sc.render.filepath=path;bpy.ops.render.render(write_still=True)
