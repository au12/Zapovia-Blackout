import { play } from '../bot'; import { shift } from './shift';
let n=0; const f=(p:any)=>p?p.map((v:number)=>v.toFixed(2)).join(','):'-';
await play((b)=>shift(b),{seed:3,seconds:40,every:(g,b)=>{ if(n++%45===0&&g.ctx.state.time>4){const w=g.ctx.world as any,h=g.ctx.hero as any,t=w.body('bottle');console.log(g.ctx.state.time.toFixed(1),b.note,'bottle',t?f(g.ctx.sim.pos(t)):'gone','hand',f(h.hand('R')),'hd',h.heading.toFixed(2),'pel',f(h.pelvis()),'tgt',h.target('R')?.id,h.target('R')?.ready,'held',h.held('R'),'near',g.ctx.npc.list().filter((x:any)=>Math.hypot(x.pos[0]-h.pelvis()[0],x.pos[2]-h.pelvis()[2])<1).map((x:any)=>x.id).join());}}});
process.exit(0);
