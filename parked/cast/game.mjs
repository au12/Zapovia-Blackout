// game.mjs <out.jpg> <js> ... pictures of the built game (canvas only), read back in the same task as the drawing
import fs from 'node:fs'; import { chromium } from '/home/claude/zapovia-blackout/game/node_modules/playwright-core/index.mjs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:860,height:620}}); p.setDefaultTimeout(150000); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(/shader error|undeclared|not compiled|VALIDATE_STATUS|cast:/i.test(m.text()))errs.push(m.text().slice(0,300))});
await p.goto('http://127.0.0.1:5247/?fast&quality=high'); await p.waitForFunction(()=>window.__game?.ctx?.state.phase==='title');
for(let i=2;i<process.argv.length;i+=2){const t=Date.now(),u=await p.evaluate((js)=>{const g=window.__game,c=g.ctx;window.__f??=g.frame.bind(g);g.frame=()=>{};if(c.state.phase!=='play')g.actions.start();
 const I=g.modules.find(m=>m.name==='input');if(I)I.fixed=()=>{};const at=(x,z,h=Math.PI)=>c.hero.body.reset([x,0,z],h),go=(o,k)=>{for(let i=0;i<k;i++){Object.assign(c.input,{legL:false,legR:false,handL:false,handR:false},o);g.step()}},cam=(pos,to,fov=40)=>{globalThis.__cam={pos,to,fov}};globalThis.__cam=undefined;
 new Function('g','c','at','go','cam',js)(g,c,at,go,cam);for(let i=0;i<3;i++)window.__f(i<2?0.5:0.03);return c.render.renderer.domElement.toDataURL('image/jpeg',.9)},process.argv[i+1]);
 fs.writeFileSync(process.argv[i],Buffer.from(u.split(',')[1],'base64'));console.log(process.argv[i].split('/').pop(),Date.now()-t,'ms');}
console.log('game errors',JSON.stringify(await p.evaluate(()=>window.__game.errors.map(e=>e.where+': '+e.text.slice(0,200)))),'shader or cast errors',JSON.stringify(errs.slice(0,3)));await b.close();
