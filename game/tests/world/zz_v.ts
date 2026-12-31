import { play } from '../bot'; import { shift } from './shift';
const h:string[]=[]; let n=0;
const r=await play((b)=>shift(b),{seed:2,seconds:200,every:(g)=>{const v=g.ctx.npc.list()[0] as any; if(n++%6===0){h.push([g.ctx.state.time.toFixed(1),v.id,v.body,v.action,v.pos.map((x:number)=>x.toFixed(2)),'door',g.ctx.world.doorOpen('f11').toFixed(2)].join(' ')); if(h.length>45)h.shift();}}});
console.log(h.join('\n'),r.fault); process.exit(0);
