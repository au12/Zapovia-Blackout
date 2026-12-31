import sys;sys.path.insert(0,'/home/claude/zb/cast3')
from garment import *
D='/home/claude/zb/cast3/'
def load(n):
    bpy.ops.wm.open_mainfile(filepath=D+n+'_a.blend');o=bpy.data.objects;rig=next(x for x in o if x.type=='ARMATURE');return o['base_'+n],rig,{x.name.split('.')[-1]:x for x in o if x.type=='MESH'}
if 'g' in sys.argv[1]:
    b,rig,o=load('gennady');suit=o['male_worksuit01'];hip=rig.data.bones['pelvis'].head_local.z;ch=rig.data.bones['spine_03'].head_local.z
    j=garment('jacket',b,rig,[b,suit],hip-.01,skirt=.09,flare=.03,rings=3,off=.024,front=lambda z:.05+max(0,ch+.12-z)*.10,collar=[(.02,.004),(.018,.006),(-.012,.022),(-.03,.012)],grow=.05,neckcut=.0)
    cloth_mat(j,'jacket',(.12,.065,.035));bind(j,b,rig);bpy.ops.wm.save_as_mainfile(filepath=D+'gennady_b.blend',compress=True);shot(D+'x1.png',az=20);shot(D+'x2.png',at=(0,0,1.25),d=1.7,az=-40);shot(D+'x3.png',az=160)
if 'o' in sys.argv[1]:
    b,rig,o=load('officer');hip=rig.data.bones['pelvis'].head_local.z
    j=garment('greatcoat',b,rig,[b,o['toigo_wool_pants']],hip+.04,skirt=.62,flare=.17,rings=14,off=.026,collar=[(.028,.004),(.022,.006),(-.012,.024),(-.035,.012)],grow=.03,neckcut=.0)
    cloth_mat(j,'greatcoat',(.09,.1,.09));bind(j,b,rig,soft=10);bpy.ops.wm.save_as_mainfile(filepath=D+'officer_b.blend',compress=True);shot(D+'x4.png',az=20);shot(D+'x5.png',at=(0,0,1.4),d=1.7,az=-40);shot(D+'x6.png',az=160)
