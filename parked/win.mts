import { Bot, broken } from '../../zapovia-blackout/game/tests/bot';
import { shift } from '../../zapovia-blackout/game/tests/world/shift';
import { createGame } from '../../zapovia-blackout/game/src/core/game';
const bot=new Bot({jitter:0,aim:0},1), g=await createGame({headless:true,seed:+(process.argv[2]||1),input:bot}), c=g.ctx as any; bot.ctx=c;
let t=0; g.bus.on('switch' as any,(e:any)=>console.log(t.toFixed(1),'switch',JSON.stringify(e)));
for(const n of ['result','police','blackout','phase','lights','power','trip']) g.bus.on(n as any,(e:any)=>console.log(t.toFixed(1),n,JSON.stringify(e).slice(0,200)));
bot.letGo(); bot.run(shift(bot)); g.actions.restart(); let last='',z='';
for(let i=0;i<400*60&&c.state.phase!=='tribunal';i++){t=i/60; g.step(); const e=broken(g); if(e){console.log('BROKEN',e);break}
 const s=['main','f11','f12','f13'].map(x=>{try{return x+':'+c.circuit.switchState(x)}catch{return x+'?'}}).join(' ');
 if(s!==z){z=s;console.log(t.toFixed(1),'SW',s)} if(bot.note!==last){last=bot.note;console.log(t.toFixed(1),'note',last,'pel',c.hero.pelvis().map((v:number)=>v.toFixed(2)).join(','))}}
console.log('END',t.toFixed(1),c.state.phase,JSON.stringify(c.state).slice(0,600)); process.exit(0);
