import { play } from '../bot'; import { walk, take, drinkTo, look } from './shift';
const f=(p:any)=>p?p.map((v:number)=>v.toFixed(2)).join(','):'-';
await play(function*(b){ yield* walk(b,2.62,-.66,.22); yield* take(b,'R','bottle'); yield* drinkTo(b,'R',1); yield* walk(b,.02,-1.72,.2);
 b.handL=true; for(let i=0;i<150;i++){ const g=b.ctx.world.interactables.get('door-handle')!.gripPoint(); look(b,g); yield; if(i%25===0){const h=b.ctx.hero as any; console.log(i,'aim',f(b.aim),'grip',f(g),'point',f(h.aimPoint()),'hand',f(h.hand('L')),'sh',f(b.ctx.sim.pos(h.body.part('upperarm_l'))),'reachL',f(h.body.cmd.reachL),JSON.stringify(h.target('L')),'head',h.heading.toFixed(2),'pel',f(h.pelvis()), 'cam', f((await0)(b)));}} },{seconds:60});
import { cameraPose } from '../../src/camera'; function await0(b:any){return cameraPose(b.ctx).pos;}
process.exit(0);
