import { play } from '../bot'; import { shift } from './shift';
const seed=Number(process.argv[2]??1); let last='';
const r = await play((b)=>shift(b,process.argv[3]==='p'),{seed,seconds:500,until:(g)=>g.ctx.state.phase==='won'||g.ctx.state.phase==='lost',every:(g,b)=>{ if(b.note!==last){last=b.note;console.log(g.ctx.state.time.toFixed(1),last,g.ctx.hero.pelvis().map((v:number)=>v.toFixed(2)).join(','),'stage',g.ctx.state.stage,'heat',g.ctx.npc.heat(), 'main',(g.ctx.circuit as any).switchState('main'));}}});
console.log({fault:r.fault,phase:r.g.ctx.state.phase,t:r.g.ctx.state.time.toFixed(1),note:r.bot.note,ms:r.msPerStep.toFixed(2),falls:r.g.bus.log.filter(l=>l.k==='hero:fall').length});
console.log(r.g.bus.log.filter(l=>!/bark|mood|subtitle/.test(l.k)).slice(-25).map(l=>l.t.toFixed(1)+' '+l.k+' '+JSON.stringify(l.e)).join('\n')); process.exit(0);
