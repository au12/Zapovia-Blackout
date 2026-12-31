import sys;sys.path.insert(0,'/home/claude/zb/cast3')
from base import *
t=time.time()
for n in sys.argv[1:]:
    b,rig,objs=human(n);pose(rig,objs);bpy.context.view_layer.update()
    print(n,time.time()-t,[(o.name,len(o.data.vertices)) for o in objs],flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'/home/claude/zb/cast3/{n}_a.blend',compress=True)
    hd=rig.data.bones['head'].head_local
    shot(f'/home/claude/zb/cast3/{n}_full.png');shot(f'/home/claude/zb/cast3/{n}_face.png',at=(0,-.02,hd.z+.1),d=.95,az=30,w=420,h=520,spp=16)
    print('done',n,time.time()-t,flush=True)
