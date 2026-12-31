import json,struct,numpy as np,sys
def load(p):
    d=open(p,'rb').read();n=struct.unpack('<I',d[12:16])[0];j=json.loads(d[20:20+n]);b=d[28+n:]
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}[a['componentType']];k={'VEC3':3,'VEC4':4,'VEC2':2,'SCALAR':1,'MAT4':16}[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0);return np.frombuffer(b,t,a['count']*k,o).reshape(-1,k)
    return j,acc
j,acc=load(sys.argv[1]);sk=j['skins'][0];names=[j['nodes'][n]['name'] for n in sk['joints']];ib=acc(sk['inverseBindMatrices']).reshape(-1,4,4)
pos={n:np.linalg.inv(m.T)[:3,3] for n,m in zip(names,ib)}
print('hand',pos['hand_l'],'elbow',pos['lowerarm_l'],'sh',pos['upperarm_l'],'mid',pos['middle_01_l'],pos['middle_03_l'],'pelvis',pos['pelvis'])
for m in j['meshes']:
    p=m['primitives'][0];P=acc(p['attributes']['POSITION']);J=acc(p['attributes']['JOINTS_0']);W=acc(p['attributes']['WEIGHTS_0'])
    a=np.array([n.startswith(('lowerarm','hand')) and n.endswith('_l') for n in names]);w=(a[J]*W).sum(1)
    if (w>.5).any(): q=P[w>.5];print(m['name'],q.min(0),q.max(0))
