import { chromium } from '/home/claude/zapovia-blackout/game/node_modules/playwright-core/index.mjs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:960,height:540}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{const t=m.text(); if(/shader error|undeclared|not compiled|VALIDATE_STATUS/i.test(t)) errs.push(t.slice(0,400))});
await p.goto(process.argv[2]); await p.waitForFunction(()=>window.__game?.ctx?.state.phase==='title',null,{timeout:200000}); await p.waitForTimeout(15000);
await p.evaluate(()=>{const g=window.__game;g.actions.start();for(let i=0;i<60;i++)g.step();for(const x of g.ctx.npc.list())x.visible=true;g.frame(0.016)});
await p.waitForTimeout(6000); await p.screenshot({path:process.argv[3],timeout:120000}); await b.close(); if(errs.length){console.log('HIGH ERRORS',errs.slice(0,3)); process.exit(4)} console.log('high ok');
