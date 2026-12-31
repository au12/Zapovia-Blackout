import os, sys, time, gc, json, types
os.environ['OMP_NUM_THREADS']='2'; os.environ['HF_HUB_OFFLINE']='1'
open('/proc/self/oom_score_adj','w').write('1000')
import ctypes; trim=lambda: (gc.collect(), ctypes.CDLL('libc.so.6').malloc_trim(0))
import torch, soundfile as sf, numpy as np
torch.set_num_threads(2)
from qwen_tts import Qwen3TTSModel
from texts import jobs
t0=time.time(); say=lambda *a: print(f'{time.time()-t0:6.0f}s',*a,flush=True)
tts=Qwen3TTSModel.from_pretrained('./qwen',dtype=torch.bfloat16,attn_implementation='sdpa',low_cpu_mem_usage=True)
say('loaded')
try: from torch.ao.nn.quantized.dynamic import Linear as QL
except Exception as e: say('no torch.ao',e); raise
class W(torch.nn.Module):
    def __init__(s,l):
        super().__init__(); s.weight=torch.empty(0)
        s.p=torch.ops.quantized.linear_prepack(torch.quantize_per_channel(l.weight.data.float(),*qp(l.weight.data.float()),0,torch.qint8),l.bias.data.float() if l.bias is not None else None)
    def forward(s,x): return torch.ops.quantized.linear_dynamic(x.float(),s.p,True)
class E(torch.nn.Module):
    def __init__(s,e): super().__init__(); s.half=e.weight.data; s.weight=torch.empty(0)
    def forward(s,x): return s.half[x].float()
def qp(w):
    sc=(w.abs().amax(1)/127).clamp(min=1e-8).double(); return sc,torch.zeros(len(sc),dtype=torch.long)
def swap(m):
    for n,c in list(m.named_children()):
        if isinstance(c,torch.nn.Linear) and c.weight.numel()>200000: setattr(m,n,W(c)); c.weight=None; del c; trim()
        elif isinstance(c,torch.nn.Embedding) and c.weight.numel()>5e7: setattr(m,n,E(c))
        else: swap(c)
swap(tts.model.talker); gc.collect()
for m in tts.model.talker.modules():
    for n,p in list(m._parameters.items()):
        if p is not None and p.dtype==torch.bfloat16: m._parameters[n]=torch.nn.Parameter(p.data.float(),requires_grad=False)
    for n,b in list(m._buffers.items()):
        if b is not None and b.dtype==torch.bfloat16: m._buffers[n]=b.float()
tk=tts.model.speech_tokenizer
tk.model.encoder=None; tk.model.float()
trim(); say('quantized', open('/proc/self/status').read().split('VmRSS:')[1].split('\n')[0].strip())
os.makedirs('raw',exist_ok=True)
J=[j for j in jobs()]; pat=sys.argv[1:] 
if pat: J=[j for j in J if any(p in j['id'] for p in pat)]
J=[j for j in J if not os.path.exists(f"raw/{j['id']}.wav")]
B=int(os.environ.get('B','2'))
groups={}
for j in J: groups.setdefault((j['who'],j['mood'],j['words']>3),[]).append(j)
for g in groups.values():
    for i in range(0,len(g),B):
        b=g[i:i+B]; t=time.time(); torch.manual_seed(int(os.environ.get('SEED','11')))
        cap=30+14*max(j['words'] for j in b)
        w,sr=tts.generate_voice_design(text=[j['text'] for j in b],instruct=[j['how'] for j in b],language=['Russian']*len(b),max_new_tokens=cap)
        trim()
        for j,x in zip(b,w): sf.write(f"raw/{j['id']}.wav",np.asarray(x,dtype=np.float32),sr)
        say([j['id'] for j in b],'audio',[round(len(x)/sr,1) for x in w],'took',round(time.time()-t))
